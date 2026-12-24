package com.critorino.app;

import android.content.Context;
import android.content.SharedPreferences;

import java.util.HashSet;
import java.util.Set;

/** Addresses this phone has sent to, to notice a new one and one that only looks like an old one. */
final class Recipients {
    private static final int ENDS = 4;

    private Recipients() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("recipients", Context.MODE_PRIVATE);
    }

    static Set<String> known(Context context) {
        return prefs(context).getStringSet("known", Set.of());
    }

    static void add(Context context, String address) {
        Set<String> all = new HashSet<>(known(context));
        if (all.add(address)) prefs(context).edit().putStringSet("known", all).apply();
    }

    /** An address used before that starts and ends like this one and is not this one. */
    static String lookAlike(Context context, String address) {
        for (String other : known(context)) if (!same(other, address) && ends(other).equals(ends(address))) return other;
        return null;
    }

    static boolean isKnown(Context context, String address) {
        for (String other : known(context)) if (same(other, address)) return true;
        return false;
    }

    /** Only 0x and bc1 addresses mean the same in capitals. */
    private static boolean same(String a, String b) {
        return a.startsWith("0x") || a.startsWith("bc1") || a.startsWith("tb1") ? a.equalsIgnoreCase(b) : a.equals(b);
    }

    private static String ends(String address) {
        String body = address.toLowerCase().replaceFirst("^(0x|bc1|tb1)", "");
        return body.length() < 2 * ENDS ? body : body.substring(0, ENDS) + body.substring(body.length() - ENDS);
    }
}
