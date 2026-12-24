package com.critorino.app;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.Key;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.spec.GCMParameterSpec;

/** Text encrypted with a key that never leaves the phone's secure hardware. It opens without asking, so a service can read it. */
final class Sealed {
    private static final String STORE = "AndroidKeyStore";
    private static final String ALIAS = "critorino.watch";
    private static final int IV = 12;

    private Sealed() {}

    private static Key key() throws Exception {
        KeyStore store = KeyStore.getInstance(STORE);
        store.load(null);
        if (store.containsAlias(ALIAS)) return store.getKey(ALIAS, null);
        KeyGenerator maker = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        maker.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return maker.generateKey();
    }

    static String seal(String text) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        byte[] iv = cipher.getIV();
        byte[] sealed = cipher.doFinal(text.getBytes(StandardCharsets.UTF_8));
        byte[] whole = new byte[IV + sealed.length];
        System.arraycopy(iv, 0, whole, 0, IV);
        System.arraycopy(sealed, 0, whole, IV, sealed.length);
        return Base64.encodeToString(whole, Base64.NO_WRAP);
    }

    static String open(String sealed) throws Exception {
        byte[] whole = Base64.decode(sealed, Base64.NO_WRAP);
        if (whole.length <= IV) throw new GeneralSecurityException("Too short.");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, whole, 0, IV));
        return new String(cipher.doFinal(whole, IV, whole.length - IV), StandardCharsets.UTF_8);
    }
}
