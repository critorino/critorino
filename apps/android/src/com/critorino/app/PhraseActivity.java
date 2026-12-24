package com.critorino.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.text.Editable;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.GridLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.math.RoundingMode;
import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

import javax.crypto.Cipher;

/**
 * The only screen that sees a recovery phrase or a saved key. It hands them to the Rust core and returns public data or an approval.
 */
public final class PhraseActivity extends Activity {
    private interface Work {
        String run(byte[] phrase) throws Exception;
    }

    private LinearLayout page;
    private EditText field;
    private TextView error;
    private byte[] created;
    private byte[] keeping;
    private Typeface plain;
    private Typeface strong;
    private Typeface heading;
    private Typeface code;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        plain = font("figtree", 400);
        strong = font("figtree", 600);
        heading = font("gabarito", 600);
        code = font("jetbrains-mono", 500);
        if (!getResources().getBoolean(R.bool.dev)) getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        setResult(RESULT_CANCELED);
        FrameLayout root = new FrameLayout(this);
        root.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(dp(20), dp(24), dp(20), dp(24));
        scroll.addView(page);
        root.addView(scroll);
        setContentView(root);
        MainActivity.fit(root);
        MainActivity.bars(this);
        try {
            JSONObject request = new JSONObject(String.valueOf(getIntent().getStringExtra("request")));
            String mode = getIntent().getStringExtra("mode");
            if ("approve".equals(mode)) approve(request, false);
            else if ("keys".equals(mode)) saveKeys(request);
            else if ("create".equals(request.getString("action"))) create(request);
            else if ("moneroSeed".equals(request.getString("action"))) moneroSeed(request);
            else connect(request);
        } catch (JSONException | IOException damaged) {
            finish();
        }
    }

    private void approve(JSONObject request, boolean words) throws JSONException, IOException {
        JSONObject network = networks().getJSONObject(request.getBoolean("mainnet") ? "mainnet" : "testnet").getJSONObject(request.getString("network"));
        String asset = request.getString("asset");
        JSONObject coin = network.getJSONObject("assets").getJSONObject(asset);
        JSONObject fee = network.getJSONObject("fee");
        JSONArray from = request.getJSONArray("from");
        JSONObject wallet = request.isNull("feeWallet") ? null : request.getJSONObject("feeWallet");
        boolean fees = "fees".equals(request.getString("purpose"));
        String amount = request.isNull("amount") ? null : request.getString("amount");
        String count = from.length() == 1 ? "1 address" : from.length() + " addresses";

        JSONObject policy = new JSONObject()
            .put("kind", network.getString("kind"))
            .put("mainnet", request.getBoolean("mainnet"))
            .put("chainId", network.optLong("chainId", 0))
            .put("token", coin.isNull("token") ? JSONObject.NULL : coin.getString("token"))
            .put("to", request.getString("to"))
            .put("from", from)
            .put("feeWallet", wallet == null ? JSONObject.NULL : wallet)
            .put("maxTotal", amount == null ? JSONObject.NULL : amount)
            .put("maxFee", request.getString("maxFee"));
        JSONArray people = request.optJSONArray("payouts");
        if (people != null) {
            approveList(request, network, coin, asset, people, policy, words);
            return;
        }

        if (fees) {
            title("Send " + units(wallet == null ? "0" : wallet.getString("maxEach"), fee.getInt("decimals")) + " " + fee.getString("symbol") + " to each of " + count);
            line("Why", "Your own addresses need it to pay network fees.", false);
        } else {
            title("Send " + (amount == null ? "all " : units(amount, coin.getInt("decimals")) + " ") + asset);
            line("On", network.getString("label"), false);
            line("To", request.getString("to"), true);
            line("From", count + " of yours", false);
            if (!"0".equals(request.getString("maxFee"))) line("Network fee", "At most " + units(request.getString("maxFee"), fee.getInt("decimals")) + " " + fee.getString("symbol") + " for each transfer", false);
        }
        String to = request.getString("to");
        String alike = fees ? null : Recipients.lookAlike(this, to);
        if (alike != null) warning("Stop and compare every character. This address starts and ends like one you used before, but it is a different one:\n\n" + alike + "\n\nScammers send small amounts from addresses like this so that you copy the wrong one.");
        else if (!fees && !Recipients.isKnown(this, to)) note("You have not sent to this address before. Check it with the person you are paying: a transfer cannot be reversed.");
        else note("Check the address with the person you are paying. A blockchain transfer cannot be reversed.");

        signing(request, network.getString("kind"), policy.toString(), fees ? 0 : cents(request.optString("usd", "")), alike != null, words, () -> {
            if (!fees) Recipients.add(this, to);
        });
    }

    /** Several people in one approval. Each line is shown in full, because each is signed for exactly what it says. */
    private void approveList(JSONObject request, JSONObject network, JSONObject coin, String asset, JSONArray people, JSONObject policy, boolean words) throws JSONException {
        BigInteger total = BigInteger.ZERO;
        JSONArray lines = new JSONArray();
        List<String> addresses = new ArrayList<>();
        boolean alike = false;
        for (int at = 0; at < people.length(); at += 1) {
            JSONObject person = people.getJSONObject(at);
            total = total.add(new BigInteger(person.getString("amount")));
            lines.put(new JSONObject().put("to", person.getString("to")).put("amount", person.getString("amount")));
            addresses.add(person.getString("to"));
        }
        policy.put("payouts", lines);
        title("Pay " + units(total.toString(), coin.getInt("decimals")) + " " + asset + " to " + people.length() + (people.length() == 1 ? " person" : " people"));
        line("On", network.getString("label"), false);
        if (!"0".equals(request.getString("maxFee"))) line("Network fee", "At most " + units(request.getString("maxFee"), network.getJSONObject("fee").getInt("decimals")) + " " + network.getJSONObject("fee").getString("symbol") + " for each transfer", false);
        for (int at = 0; at < people.length(); at += 1) {
            JSONObject person = people.getJSONObject(at);
            String to = person.getString("to");
            String name = person.optString("name", "");
            line((at + 1) + ". " + units(person.getString("amount"), coin.getInt("decimals")) + " " + asset + (name.isEmpty() ? "" : " · " + name) + (Recipients.isKnown(this, to) ? "" : " · new address"), to, true);
            String other = Recipients.lookAlike(this, to);
            if (other == null) continue;
            alike = true;
            warning("Stop and compare every character. This address starts and ends like one you used before, but it is a different one:\n\n" + other);
        }
        note("Check each address with the person you are paying. Blockchain transfers cannot be reversed.");
        signing(request, network.getString("kind"), policy.toString(), cents(request.optString("usd", "")), alike, words, () -> {
            for (String to : addresses) Recipients.add(this, to);
        });
    }

    /** The end of an approval: the saved key if it is enough, or the 12 words. */
    private void signing(JSONObject request, String kind, String policy, long cents, boolean alike, boolean words, Runnable done) throws JSONException {
        if (request.optBoolean("outside")) {
            secretField("Private key of the address it leaves from");
            button("Approve and send", !alike, view -> {
                if (run(key -> Core.openOutside(key, policy))) done.run();
            });
            button("Cancel", alike, view -> finish());
            return;
        }
        boolean saved = SavedKeys.covers(this, kind, request.getBoolean("mainnet"));
        String refused = !saved || words ? null
            : cents < 0 ? "Its value in dollars is not known right now, so your daily limit cannot be checked. Use the recovery phrase."
            : cents > SavedKeys.left(this) ? "This is about $" + dollars(cents) + ", and $" + dollars(SavedKeys.left(this)) + " of today's limit is left. Use the recovery phrase."
            : null;
        if (saved && !words && refused == null) {
            if (cents > 0) line("Value", "About $" + dollars(cents) + " of the $" + dollars(SavedKeys.left(this)) + " left today", false);
            error = label("", 15, R.color.danger);
            page.addView(error, wide(12));
            if (alike) button("Cancel", true, view -> finish());
            button("Approve with " + SavedKeys.lockName(SavedKeys.savedLock(this)), !alike, view -> openSaved(policy, cents, done));
            button("Use the recovery phrase", false, view -> {
                page.removeAllViews();
                try {
                    approve(request, true);
                } catch (JSONException | IOException damaged) {
                    finish();
                }
            });
        } else {
            if (refused != null) text(refused);
            phraseField();
            if (alike) button("Cancel", true, view -> finish());
            button("Approve and send", !alike, view -> {
                if (run(phrase -> Core.open(phrase, policy))) done.run();
            });
        }
        if (!alike) button("Cancel", false, view -> finish());
    }

    private static long cents(String usd) {
        try {
            return usd.isEmpty() ? -1 : new BigDecimal(usd).movePointRight(2).setScale(0, RoundingMode.UP).longValueExact();
        } catch (ArithmeticException | NumberFormatException unknown) {
            return -1;
        }
    }

    private static String dollars(long cents) {
        return cents % 100 == 0 ? String.format(Locale.US, "%,d", cents / 100) : String.format(Locale.US, "%,.2f", cents / 100.0);
    }

    private interface Unlocked {
        void use(Cipher cipher) throws Exception;
    }

    /** Asks for the fingerprint, face or screen lock, which lets the cipher work once. */
    private void unlock(String title, String subtitle, int lock, Cipher cipher, Unlocked then) {
        BiometricPrompt.Builder prompt = new BiometricPrompt.Builder(this).setTitle(title).setSubtitle(subtitle).setAllowedAuthenticators(lock).setConfirmationRequired(true);
        if (SavedKeys.biometric(lock)) prompt.setNegativeButton("Cancel", getMainExecutor(), (dialog, which) -> {});
        prompt.build().authenticate(new BiometricPrompt.CryptoObject(cipher), new CancellationSignal(), getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                try {
                    then.use(result.getCryptoObject().getCipher());
                } catch (Exception failed) {
                    fail("The saved key could not be used. Use the recovery phrase.");
                }
            }

            @Override
            public void onAuthenticationError(int code, CharSequence why) {
                if (code != BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED && code != BiometricPrompt.BIOMETRIC_ERROR_CANCELED) fail(String.valueOf(why));
            }
        });
    }

    private void fail(String why) {
        error.setText(why);
        error.announceForAccessibility(why);
    }

    private void openSaved(String policy, long cents, Runnable done) {
        Cipher cipher;
        try {
            cipher = SavedKeys.toOpen(this);
        } catch (Exception gone) {
            SavedKeys.forget(this);
            fail("The saved key no longer opens. This happens when a fingerprint or face is added to the phone. It was deleted: use the recovery phrase, then save the key again.");
            return;
        }
        unlock("Approve this transfer", "It cannot be reversed.", SavedKeys.savedLock(this), cipher, unlocked -> {
            byte[] keys = SavedKeys.open(this, unlocked);
            String answer;
            try {
                answer = Core.openSaved(keys, policy);
            } finally {
                Arrays.fill(keys, (byte) 0);
            }
            if (!accept(answer)) return;
            SavedKeys.spend(this, cents);
            done.run();
        });
    }

    private void saveKeys(JSONObject request) throws JSONException {
        int lock = SavedKeys.lock(this);
        String way = SavedKeys.lockName(lock);
        title("Send with your " + way);
        text("This phone keeps a key for the networks you choose, and you approve each transfer with your " + way + " instead of typing 12 words. The words themselves are never saved.");
        JSONArray offered = request.getJSONArray("families");
        List<CheckBox> boxes = new ArrayList<>();
        page.addView(label("Networks", 14, R.color.muted), wide(20));
        for (int at = 0; at < offered.length(); at += 1) {
            CheckBox box = check(offered.getJSONObject(at).getString("label"));
            box.setChecked(true);
            boxes.add(box);
        }
        page.addView(label("Most you can send in a day, in dollars", 14, R.color.muted), wide(16));
        EditText limit = new EditText(this);
        limit.setText("500");
        limit.setInputType(InputType.TYPE_CLASS_NUMBER);
        limit.setTextColor(getColor(R.color.ink));
        limit.setTypeface(plain);
        limit.setBackground(box(R.color.card, R.color.muted));
        limit.setPadding(dp(14), dp(12), dp(14), dp(12));
        limit.setContentDescription("Most you can send in a day, in dollars");
        page.addView(limit, wide(6));
        text("Above it, the app asks for the 12 words.");
        note("Keep only what you use from day to day in this wallet. Whoever can unlock this phone as you can spend up to that limit.");
        phraseField();
        boolean mainnet = request.getBoolean("mainnet");
        button("Save the key", true, view -> {
            fail("");
            try {
                long cents = cents(limit.getText().toString().trim());
                if (cents <= 0) {
                    fail("Enter the most you want to send in a day.");
                    return;
                }
                List<String> kinds = new ArrayList<>();
                JSONArray wanted = new JSONArray();
                for (int at = 0; at < boxes.size(); at += 1) {
                    if (!boxes.get(at).isChecked()) continue;
                    JSONObject family = offered.getJSONObject(at);
                    kinds.add(family.getString("kind"));
                    wanted.put(new JSONObject().put("kind", family.getString("kind")).put("first", family.getString("first")));
                }
                byte[] made = Core.save(phrase(), new JSONObject().put("mainnet", mainnet).put("families", wanted).toString());
                if (made == null || made[0] != 0) {
                    fail(made == null ? "Something went wrong. Nothing was saved." : new String(made, 1, made.length - 1, StandardCharsets.UTF_8));
                    return;
                }
                if (keeping != null) Arrays.fill(keeping, (byte) 0);
                keeping = Arrays.copyOfRange(made, 1, made.length);
                Arrays.fill(made, (byte) 0);
                unlock("Save the key", "You will use this to approve transfers.", lock, SavedKeys.toSave(lock), unlocked -> {
                    SavedKeys.store(this, unlocked, keeping, kinds, mainnet, cents, lock);
                    accept("{\"saved\":true}");
                });
            } catch (Exception failed) {
                fail("This phone could not make a protected key. Nothing was saved.");
            }
        });
        button("Cancel", false, view -> finish());
    }

    private void connect(JSONObject request) throws JSONException {
        title("Your recovery phrase");
        text("Used once to work out the keys that watch your wallet, then wiped. The app keeps only those, so it can see your balances but not move them.");
        phraseField();
        boolean mainnet = request.getBoolean("mainnet");
        int count = request.getInt("solanaCount");
        button("Continue", true, view -> run(phrase -> Core.publicKeys(phrase, mainnet, count)));
        button("Cancel", false, view -> finish());
    }

    private void create(JSONObject request) throws JSONException {
        created = Core.generate();
        if (created == null) {
            finish();
            return;
        }
        title("Write down these 12 words");
        text("On paper, in this order. They are the only way to move your money or rebuild this wallet. Anyone who sees them can take everything. They are not saved anywhere.");
        words(created);
        CheckBox written = check("I wrote the words down and checked them");
        error = label("", 15, R.color.danger);
        page.addView(error, wide(4));
        boolean mainnet = request.getBoolean("mainnet");
        int count = request.getInt("solanaCount");
        Button next = button("Continue", true, view -> run(phrase -> Core.publicKeys(phrase, mainnet, count)));
        next.setEnabled(false);
        next.setAlpha(0.5f);
        written.setOnCheckedChangeListener((box, on) -> {
            next.setEnabled(on);
            next.setAlpha(on ? 1f : 0.5f);
        });
        button("Cancel", false, view -> finish());
    }

    /** The words that open this wallet in a Monero app. They are shown here and go nowhere else. */
    private void moneroSeed(JSONObject request) {
        title("Your 25 Monero words");
        text("They open this wallet in any Monero app, where you can spend what you received. Type the 12 words of this wallet to see them.");
        phraseField();
        button("Show the 25 words", true, view -> {
            fail("");
            byte[] typed = phrase();
            byte[] made = Core.moneroWords(typed, request.optString("spend", ""));
            Arrays.fill(typed, (byte) 0);
            if (made == null || made[0] != 0) {
                fail(made == null ? "That did not work. Try again." : new String(made, 1, made.length - 1, StandardCharsets.UTF_8));
                return;
            }
            page.removeAllViews();
            title("Write down these 25 words");
            text("On paper, in this order. Whoever has them can spend your Monero. Type them only into a Monero wallet you trust, such as Cake Wallet on a phone or Feather on a computer.");
            byte[] shown = Arrays.copyOfRange(made, 1, made.length);
            Arrays.fill(made, (byte) 0);
            words(shown);
            Arrays.fill(shown, (byte) 0);
            button("Done", true, done -> accept("{\"shown\":true}"));
        });
        button("Cancel", false, view -> finish());
    }

    private void words(byte[] list) {
        GridLayout grid = new GridLayout(this);
        grid.setColumnCount(2);
        int number = 1;
        for (String word : new String(list, StandardCharsets.UTF_8).split(" ")) {
            TextView cell = label(number + "  " + word, 17, R.color.ink);
            cell.setTypeface(code);
            cell.setPadding(dp(12), dp(12), dp(12), dp(12));
            cell.setBackground(box(R.color.card, R.color.line));
            GridLayout.LayoutParams params = new GridLayout.LayoutParams(GridLayout.spec(GridLayout.UNDEFINED), GridLayout.spec(GridLayout.UNDEFINED, 1f));
            params.width = 0;
            params.setMargins(dp(3), dp(3), dp(3), dp(3));
            grid.addView(cell, params);
            number += 1;
        }
        page.addView(grid, wide(16));
    }

    private byte[] phrase() {
        if (created != null) return created;
        Editable typed = field.getText();
        char[] letters = new char[typed.length()];
        typed.getChars(0, letters.length, letters, 0);
        ByteBuffer encoded = StandardCharsets.UTF_8.encode(CharBuffer.wrap(letters));
        byte[] bytes = new byte[encoded.remaining()];
        encoded.get(bytes);
        Arrays.fill(encoded.array(), (byte) 0);
        Arrays.fill(letters, ' ');
        typed.replace(0, typed.length(), CharBuffer.wrap(letters));
        typed.clear();
        return bytes;
    }

    private boolean run(Work work) {
        error.setText("");
        byte[] phrase = phrase();
        String answer;
        try {
            answer = work.run(phrase);
        } catch (Exception failed) {
            answer = "{\"error\":\"That did not work. Try again.\"}";
        } finally {
            Arrays.fill(phrase, (byte) 0);
        }
        return accept(answer);
    }

    /** Hands a good answer back to the console and closes. Shows a bad one here. */
    private boolean accept(String answer) {
        String problem = null;
        try {
            problem = new JSONObject(answer).optString("error", null);
        } catch (JSONException damaged) {
            problem = "That did not work. Try again.";
        }
        if (problem != null) {
            fail(problem);
            return false;
        }
        setResult(RESULT_OK, new Intent().putExtra("answer", answer));
        finish();
        return true;
    }

    @Override
    protected void onDestroy() {
        if (created != null) Arrays.fill(created, (byte) 0);
        if (keeping != null) Arrays.fill(keeping, (byte) 0);
        if (field != null) field.getText().clear();
        super.onDestroy();
    }

    private JSONObject networks() throws IOException, JSONException {
        try (InputStream in = getAssets().open("networks.json")) {
            byte[] bytes = new byte[in.available()];
            int read = 0;
            while (read < bytes.length) {
                int step = in.read(bytes, read, bytes.length - read);
                if (step < 0) break;
                read += step;
            }
            return new JSONObject(new String(bytes, StandardCharsets.UTF_8));
        }
    }

    private static String units(String atomic, int decimals) {
        BigDecimal value = new BigDecimal(new BigInteger(atomic), decimals).stripTrailingZeros();
        return (value.scale() < 0 ? value.setScale(0) : value).toPlainString();
    }

    private int dp(int size) {
        return Math.round(size * getResources().getDisplayMetrics().density);
    }

    private LinearLayout.LayoutParams wide(int top) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        params.topMargin = dp(top);
        return params;
    }

    private GradientDrawable box(int fill, int stroke) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(getColor(fill));
        shape.setCornerRadius(dp(12));
        shape.setStroke(dp(1), getColor(stroke));
        return shape;
    }

    /** The same typefaces as the rest of the app. If one cannot be read, Android uses its own. */
    private Typeface font(String name, int weight) {
        return new Typeface.Builder(getAssets(), "fonts/" + name + ".ttf").setFontVariationSettings("'wght' " + weight).setWeight(weight).build();
    }

    private TextView label(String text, int size, int color) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(size);
        view.setTextColor(getColor(color));
        view.setLineSpacing(0, 1.2f);
        view.setTypeface(plain);
        return view;
    }

    private void title(String text) {
        TextView view = label(text, 26, R.color.ink);
        view.setTypeface(heading);
        view.setAccessibilityHeading(true);
        page.addView(view, wide(8));
    }

    private void text(String text) {
        page.addView(label(text, 16, R.color.muted), wide(12));
    }

    private void line(String name, String value, boolean fixed) {
        page.addView(label(name, 14, R.color.muted), wide(16));
        TextView view = label(value, fixed ? 16 : 17, R.color.ink);
        if (fixed) view.setTypeface(code);
        view.setTextIsSelectable(false);
        page.addView(view, wide(2));
    }

    private void note(String text) {
        TextView view = label(text, 15, R.color.ink);
        view.setPadding(dp(14), dp(12), dp(14), dp(12));
        view.setBackground(box(R.color.card, R.color.line));
        page.addView(view, wide(20));
    }

    private void warning(String text) {
        TextView view = label(text, 16, R.color.danger);
        view.setTypeface(strong);
        view.setPadding(dp(14), dp(12), dp(14), dp(12));
        view.setBackground(box(R.color.card, R.color.danger));
        page.addView(view, wide(20));
    }

    private CheckBox check(String text) {
        CheckBox view = new CheckBox(this);
        view.setText(text);
        view.setTextColor(getColor(R.color.ink));
        view.setTypeface(plain);
        view.setMinHeight(dp(48));
        page.addView(view, wide(4));
        return view;
    }

    private void phraseField() {
        secretField("Recovery phrase");
    }

    private void secretField(String name) {
        page.addView(label(name, 14, R.color.muted), wide(20));
        field = new EditText(this);
        field.setMinLines(3);
        field.setGravity(Gravity.TOP | Gravity.START);
        field.setTextColor(getColor(R.color.ink));
        field.setTypeface(plain);
        field.setBackground(box(R.color.card, R.color.muted));
        field.setPadding(dp(14), dp(12), dp(14), dp(12));
        field.setSaveEnabled(false);
        field.setLongClickable(true);
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD);
        field.setImeOptions(EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING | EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        field.setContentDescription(name);
        page.addView(field, wide(6));
        error = label("", 15, R.color.danger);
        page.addView(error, wide(6));
    }

    private Button button(String text, boolean main, View.OnClickListener action) {
        Button view = new Button(this);
        view.setText(text);
        view.setAllCaps(false);
        view.setTextSize(17);
        view.setTypeface(strong);
        view.setMinHeight(dp(52));
        GradientDrawable shape = new GradientDrawable();
        shape.setCornerRadius(dp(26));
        shape.setColor(getColor(main ? R.color.lime : android.R.color.transparent));
        if (!main) shape.setStroke(dp(1), getColor(R.color.line));
        view.setBackground(shape);
        view.setStateListAnimator(null);
        view.setTextColor(main ? 0xFF111510 : getColor(R.color.ink));
        view.setOnClickListener(action);
        page.addView(view, wide(main ? 16 : 10));
        return view;
    }
}
