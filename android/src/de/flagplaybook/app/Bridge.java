package de.flagplaybook.app;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.webkit.JavascriptInterface;

/** Von der Seite aus aufrufbar als AndroidApp.copy(text): legt den Playbook-Text in die Zwischenablage. */
public class Bridge {
    private final Context ctx;
    Bridge(Context c) { ctx = c; }

    @JavascriptInterface
    public void copy(String text) {
        ClipboardManager cm = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
        cm.setPrimaryClip(ClipData.newPlainText("Flag Playbook", text));
    }
}
