package com.critorino.app;

import android.content.Context;
import android.net.Uri;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/** Serves the bundled pages from inside the app, on a private https address that exists nowhere else. */
final class Pages {
    static final String HOST = "app.critorino.invalid";
    static final String HOME = "https://" + HOST + "/";

    private Pages() {}

    static void configure(WebView web) {
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setGeolocationEnabled(false);
        settings.setSafeBrowsingEnabled(false);
        // Android would enlarge the text alone, and the page would not know that it has less room. This is what browsers do.
        float letters = web.getResources().getConfiguration().fontScale;
        settings.setTextZoom(100);
        settings.setDefaultFontSize(Math.round(16 * letters));
        settings.setDefaultFixedFontSize(Math.round(13 * letters));
    }

    static boolean ours(Uri url) {
        return url != null && "https".equals(url.getScheme()) && HOST.equals(url.getHost());
    }

    static WebResourceResponse serve(Context context, Uri url) {
        if (!ours(url)) return null;
        String path = url.getPath() == null || url.getPath().equals("/") ? "/index.html" : url.getPath();
        if (!path.contains(".")) path += ".html";
        Map<String, String> headers = new HashMap<>();
        headers.put("cache-control", "no-store");
        headers.put("referrer-policy", "no-referrer");
        headers.put("x-content-type-options", "nosniff");
        try {
            if (path.contains("..")) throw new IOException("bad path");
            return new WebResourceResponse(type(path), "utf-8", 200, "OK", headers, context.getAssets().open("www" + path));
        } catch (IOException missing) {
            return new WebResourceResponse("application/json", "utf-8", 404, "Not Found", headers, new ByteArrayInputStream("{}".getBytes()));
        }
    }

    private static String type(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".woff2")) return "font/woff2";
        if (path.endsWith(".webmanifest")) return "application/manifest+json";
        return "application/octet-stream";
    }
}
