package com.critorino.app;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.OutputStream;

public final class MainActivity extends Activity {
    private static final int PHRASE = 1;
    private static final int SAVE = 2;
    private static final int PICK = 3;
    private static final int NOTIFY = 4;

    private WebView web;
    private boolean inFront;
    private boolean lost;
    private String waiting;
    private byte[] saving;
    private ValueCallback<Uri[]> picking;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.ground));
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        root.addView(web);
        setContentView(root);
        fit(root);
        bars(this);
        Pages.configure(web);
        WebView.setWebContentsDebuggingEnabled(getResources().getBoolean(R.bool.dev));
        web.addJavascriptInterface(new Bridge(), "CritorinoNative");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return Pages.serve(MainActivity.this, request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (Pages.ours(request.getUrl())) return false;
                openOutside(request.getUrl());
                return true;
            }

            /** Android closes the pages when memory runs out. Without this it closes the app too, and the watch with it. */
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                lost = true;
                ((ViewGroup) view.getParent()).removeView(view);
                view.destroy();
                if (inFront) recreate();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picking != null) picking.onReceiveValue(null);
                picking = callback;
                startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK);
                return true;
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean dialog, boolean gesture, android.os.Message result) {
                WebView probe = new WebView(MainActivity.this);
                probe.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView opened, WebResourceRequest request) {
                        openOutside(request.getUrl());
                        opened.destroy();
                        return true;
                    }
                });
                ((WebView.WebViewTransport) result.obj).setWebView(probe);
                result.sendToTarget();
                return true;
            }
        });
        web.getSettings().setSupportMultipleWindows(true);
        if (state == null || web.restoreState(state) == null) web.loadUrl(Pages.HOME);
    }

    @SuppressWarnings("deprecation")
    static void bars(Activity activity) {
        boolean dark = (activity.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        View decor = activity.getWindow().getDecorView();
        if (Build.VERSION.SDK_INT < 35) {
            activity.getWindow().setStatusBarColor(activity.getColor(R.color.ground));
            activity.getWindow().setNavigationBarColor(activity.getColor(R.color.ground));
        }
        if (Build.VERSION.SDK_INT >= 30) {
            int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            decor.getWindowInsetsController().setSystemBarsAppearance(dark ? 0 : light, light);
        } else {
            decor.setSystemUiVisibility(dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }
    }

    static void fit(FrameLayout root) {
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            }
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
    }

    private void openOutside(Uri url) {
        String scheme = url.getScheme() == null ? "" : url.getScheme();
        if (!scheme.matches("https|mailto|bitcoin|ethereum|tron|solana|monero")) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, url));
        } catch (Exception missing) {
            Toast.makeText(this, "No app on this phone can open that.", Toast.LENGTH_LONG).show();
        }
    }

    private void answer(String json) {
        String id = waiting;
        waiting = null;
        if (id != null && !lost) web.evaluateJavascript("window.critorinoNative(" + JSONObject.quote(id) + "," + JSONObject.quote(json) + ")", null);
    }

    @Override
    protected void onResume() {
        super.onResume();
        inFront = true;
        if (lost) recreate();
    }

    @Override
    protected void onPause() {
        inFront = false;
        super.onPause();
    }

    @Override
    public void onConfigurationChanged(Configuration changed) {
        super.onConfigurationChanged(changed);
        if (!lost) web.setBackgroundColor(getColor(R.color.ground));
        bars(this);
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (!lost) web.saveState(state);
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == PHRASE) {
            String json = data == null ? null : data.getStringExtra("answer");
            answer(result == RESULT_OK && json != null ? json : "{\"cancelled\":true}");
        } else if (code == PICK && picking != null) {
            picking.onReceiveValue(result == RESULT_OK && data != null && data.getData() != null ? new Uri[] {data.getData()} : null);
            picking = null;
        } else if (code == SAVE) {
            byte[] bytes = saving;
            saving = null;
            if (result != RESULT_OK || data == null || data.getData() == null || bytes == null) return;
            try (OutputStream out = getContentResolver().openOutputStream(data.getData())) {
                out.write(bytes);
                Toast.makeText(this, "Saved.", Toast.LENGTH_SHORT).show();
            } catch (Exception failed) {
                Toast.makeText(this, "That file could not be saved.", Toast.LENGTH_LONG).show();
            }
        }
    }

    /** Before Android 13. Newer ones call what onCreate registers, and Android 16 never comes here. */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        back();
    }

    /** Closes the window that is open, or else goes back a page, or else leaves the app running behind. */
    private void back() {
        web.evaluateJavascript("(() => { const open = [...document.querySelectorAll('dialog[open]')].pop(); open?.close(); return Boolean(open); })()", (closed) -> {
            if ("true".equals(closed)) return;
            if (web.canGoBack()) web.goBack();
            else moveTaskToBack(true);
        });
    }

    @Override
    protected void onDestroy() {
        if (isFinishing()) Core.close();
        if (!lost) web.destroy();
        super.onDestroy();
    }

    private final class Bridge {
        private void phrase(String id, String mode, String request) {
            runOnUiThread(() -> {
                if (waiting != null) {
                    finishActivity(PHRASE);
                    answer("{\"cancelled\":true}");
                }
                waiting = id;
                if (!inFront) {
                    answer("{\"cancelled\":true}");
                    return;
                }
                startActivityForResult(new Intent(MainActivity.this, PhraseActivity.class).putExtra("mode", mode).putExtra("request", request), PHRASE);
            });
        }

        @JavascriptInterface
        public void approve(String id, String request) {
            phrase(id, "approve", request);
        }

        @JavascriptInterface
        public void wallet(String id, String request) {
            phrase(id, "wallet", request);
        }

        @JavascriptInterface
        public void keys(String id, String request) {
            phrase(id, "keys", request);
        }

        /** What is saved on this phone, for the console to show. Never the keys. */
        @JavascriptInterface
        public String savedKeys() {
            Context context = MainActivity.this;
            int lock = SavedKeys.families(context).isEmpty() ? SavedKeys.lock(context) : SavedKeys.savedLock(context);
            try {
                return new JSONObject().put("possible", SavedKeys.lock(context) != 0).put("lock", SavedKeys.lockName(lock)).put("families", new JSONArray(SavedKeys.families(context)))
                    .put("mainnet", SavedKeys.mainnet(context)).put("limit", SavedKeys.limit(context)).put("left", SavedKeys.left(context)).toString();
            } catch (JSONException impossible) {
                return "{}";
            }
        }

        @JavascriptInterface
        public void forgetKeys() {
            SavedKeys.forget(MainActivity.this);
        }

        @JavascriptInterface
        public String sign(String request) {
            return Core.sign(request);
        }

        @JavascriptInterface
        public void close() {
            Core.close();
        }

        @JavascriptInterface
        public void copy(String text) {
            runOnUiThread(() -> getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Critorino", text)));
        }

        @JavascriptInterface
        public void save(String name, String type, String base64) {
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            runOnUiThread(() -> {
                saving = bytes;
                startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type.split(";")[0]).putExtra(Intent.EXTRA_TITLE, name), SAVE);
            });
        }

        @JavascriptInterface
        public void watch(String list) {
            runOnUiThread(() -> {
                WatchService.store(MainActivity.this, list);
                if (list.length() < 5) return;
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, NOTIFY);
                }
                try {
                    startForegroundService(new Intent(MainActivity.this, WatchService.class));
                } catch (IllegalStateException inBackground) {
                    // The person left the app first. The list is kept, and the watch starts when they are back.
                }
            });
        }
    }
}
