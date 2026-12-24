package com.critorino.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.hardware.biometrics.BiometricManager;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.security.keystore.StrongBoxUnavailableException;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Spending keys the person chose to keep. They are encrypted with a key made inside the phone's secure hardware, which
 * works only right after their fingerprint, face or screen lock, once for each use.
 */
final class SavedKeys {
    private static final String STORE = "AndroidKeyStore";
    private static final String ALIAS = "spend";
    private static final int STRONG = BiometricManager.Authenticators.BIOMETRIC_STRONG;
    private static final int SCREEN = BiometricManager.Authenticators.DEVICE_CREDENTIAL;

    private SavedKeys() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("saved", Context.MODE_PRIVATE);
    }

    /** What this phone can ask for: a fingerprint or face, else its screen lock, else 0. Android 11 or newer. */
    static int lock(Context context) {
        if (Build.VERSION.SDK_INT < 30) return 0;
        BiometricManager manager = context.getSystemService(BiometricManager.class);
        if (manager.canAuthenticate(STRONG) == BiometricManager.BIOMETRIC_SUCCESS) return STRONG;
        return manager.canAuthenticate(SCREEN) == BiometricManager.BIOMETRIC_SUCCESS ? SCREEN : 0;
    }

    static int savedLock(Context context) {
        return prefs(context).getInt("lock", 0);
    }

    static String lockName(int lock) {
        return lock == STRONG ? "fingerprint or face" : "screen lock";
    }

    static boolean biometric(int lock) {
        return lock == STRONG;
    }

    static List<String> families(Context context) {
        String list = prefs(context).getString("families", "");
        return list.isEmpty() ? List.of() : Arrays.asList(list.split(","));
    }

    static boolean covers(Context context, String kind, boolean mainnet) {
        return families(context).contains(kind) && prefs(context).getBoolean("mainnet", true) == mainnet;
    }

    static boolean mainnet(Context context) {
        return prefs(context).getBoolean("mainnet", true);
    }

    static long limit(Context context) {
        return prefs(context).getLong("limit", 0);
    }

    /** What is left of today's limit, in cents. */
    static long left(Context context) {
        SharedPreferences saved = prefs(context);
        long spent = LocalDate.now().toString().equals(saved.getString("day", "")) ? saved.getLong("spent", 0) : 0;
        return Math.max(0, limit(context) - spent);
    }

    static void spend(Context context, long cents) {
        long spent = limit(context) - left(context) + cents;
        prefs(context).edit().putString("day", LocalDate.now().toString()).putLong("spent", spent).apply();
    }

    static Cipher toSave(int lock) throws Exception {
        SecretKey key;
        try {
            key = make(lock, true);
        } catch (StrongBoxUnavailableException missing) {
            key = make(lock, false);
        }
        Cipher cipher = cipher();
        cipher.init(Cipher.ENCRYPT_MODE, key);
        return cipher;
    }

    /** Fails when a fingerprint was added after saving: the phone then destroys the key by itself. */
    static Cipher toOpen(Context context) throws Exception {
        KeyStore store = KeyStore.getInstance(STORE);
        store.load(null);
        Cipher cipher = cipher();
        cipher.init(Cipher.DECRYPT_MODE, store.getKey(ALIAS, null), new GCMParameterSpec(128, Base64.decode(prefs(context).getString("iv", ""), Base64.NO_WRAP)));
        return cipher;
    }

    static void store(Context context, Cipher unlocked, byte[] keys, List<String> families, boolean mainnet, long limit, int lock) throws Exception {
        unlocked.updateAAD(facts(String.join(",", families), mainnet, limit));
        byte[] sealed = unlocked.doFinal(keys);
        prefs(context).edit().clear()
            .putString("families", String.join(",", families)).putBoolean("mainnet", mainnet).putLong("limit", limit).putInt("lock", lock)
            .putString("iv", Base64.encodeToString(unlocked.getIV(), Base64.NO_WRAP)).putString("data", Base64.encodeToString(sealed, Base64.NO_WRAP)).commit();
    }

    static byte[] open(Context context, Cipher unlocked) throws Exception {
        SharedPreferences saved = prefs(context);
        unlocked.updateAAD(facts(saved.getString("families", ""), saved.getBoolean("mainnet", true), saved.getLong("limit", 0)));
        return unlocked.doFinal(Base64.decode(saved.getString("data", ""), Base64.NO_WRAP));
    }

    static void forget(Context context) {
        prefs(context).edit().clear().commit();
        try {
            KeyStore store = KeyStore.getInstance(STORE);
            store.load(null);
            store.deleteEntry(ALIAS);
        } catch (Exception nothing) {
            // Without its encrypted data the key opens nothing.
        }
    }

    /** Sealed together with the keys, so the limit cannot be raised by editing the app's files. */
    private static byte[] facts(String families, boolean mainnet, long limit) {
        return (families + "|" + mainnet + "|" + limit).getBytes(StandardCharsets.UTF_8);
    }

    private static Cipher cipher() throws Exception {
        return Cipher.getInstance("AES/GCM/NoPadding");
    }

    private static SecretKey make(int lock, boolean strongBox) throws Exception {
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .setUserAuthenticationParameters(0, lock == STRONG ? KeyProperties.AUTH_BIOMETRIC_STRONG : KeyProperties.AUTH_DEVICE_CREDENTIAL)
            .setInvalidatedByBiometricEnrollment(true)
            .setIsStrongBoxBacked(strongBox)
            .build());
        return generator.generateKey();
    }
}
