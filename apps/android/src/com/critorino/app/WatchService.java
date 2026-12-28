package com.critorino.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONException;

/** Runs the same payment check as the checkout page while a request is open, then stops itself. */
public final class WatchService extends Service {
    private static final String STORE = "watch";
    private static final String RUNNING = "running";
    private static final String PAYMENTS = "payments";
    private static final long PAUSE_MS = 3_000;

    private final Handler main = new Handler(Looper.getMainLooper());
    private WebView web;

    static void store(Context context, String list) {
        String sealed;
        try {
            sealed = Sealed.seal(list);
        } catch (Exception unprotected) {
            // Never written down as it is: it can hold the key that sees every Monero payment.
            sealed = null;
        }
        context.getSharedPreferences(STORE, MODE_PRIVATE).edit().remove("list").putString("sealed", sealed).apply();
    }

    static String stored(Context context) {
        String sealed = context.getSharedPreferences(STORE, MODE_PRIVATE).getString("sealed", null);
        try {
            return sealed == null ? "[]" : Sealed.open(sealed);
        } catch (Exception unreadable) {
            return "[]";
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        NotificationManager notifications = getSystemService(NotificationManager.class);
        notifications.createNotificationChannel(new NotificationChannel(RUNNING, "Watching for payments", NotificationManager.IMPORTANCE_LOW));
        notifications.createNotificationChannel(new NotificationChannel(PAYMENTS, "Payments received", NotificationManager.IMPORTANCE_HIGH));
        Notification running = build(RUNNING, "Watching for payments", "Stops when your open requests are paid or expire.", true);
        if (Build.VERSION.SDK_INT >= 34) startForeground(1, running, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(1, running);
        if (web == null) start();
        return START_STICKY;
    }

    private void start() {
        web = new WebView(this);
        Pages.configure(web);
        web.addJavascriptInterface(new Bridge(), "CritorinoWatch");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return Pages.serve(WatchService.this, request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !Pages.ours(request.getUrl());
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                view.destroy();
                web = null;
                main.postDelayed(() -> { if (web == null) start(); }, PAUSE_MS);
                return true;
            }
        });
        web.loadUrl(Pages.HOME + "watch.html");
    }

    private Notification build(String channel, String title, String text, boolean ongoing) {
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, channel).setSmallIcon(R.drawable.ic_watch).setContentTitle(title).setContentText(text).setContentIntent(open).setOngoing(ongoing).setAutoCancel(!ongoing).build();
    }

    @Override
    public void onDestroy() {
        main.removeCallbacksAndMessages(null);
        if (web != null) web.destroy();
        web = null;
        super.onDestroy();
    }

    private final class Bridge {
        @JavascriptInterface
        public String list() {
            return stored(WatchService.this);
        }

        @JavascriptInterface
        public void arrived(String order, String title, String text) {
            getSystemService(NotificationManager.class).notify(order, 2, build(PAYMENTS, title, text, false));
            try {
                JSONArray before = new JSONArray(list());
                JSONArray after = new JSONArray();
                for (int i = 0; i < before.length(); i++) if (!order.equals(before.getJSONObject(i).optString("order"))) after.put(before.get(i));
                store(WatchService.this, after.toString());
            } catch (JSONException damaged) {
                store(WatchService.this, "[]");
            }
        }

        @JavascriptInterface
        public void idle() {
            main.post(WatchService.this::stopSelf);
        }
    }
}
