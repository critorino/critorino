package com.critorino.app;

final class Core {
    static {
        System.loadLibrary("critorino_core");
    }

    private Core() {}

    static native byte[] generate();

    static native String publicKeys(byte[] phrase, boolean mainnet, int solanaCount);

    /** Answered as in {@link #save}: the 25 words, or why not. */
    static native byte[] moneroWords(byte[] phrase, String watchedSpendKey);

    static native String open(byte[] phrase, String policy);

    /** For one address of another wallet, with its own private key. */
    static native String openOutside(byte[] privateKey, String policy);

    static native String openSaved(byte[] saved, String policy);

    /** A zero and the keys to keep, or another byte and why not. */
    static native byte[] save(byte[] phrase, String wanted);

    static native String sign(String request);

    static native void close();
}
