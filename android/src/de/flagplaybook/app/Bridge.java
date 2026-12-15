package de.flagplaybook.app;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.webkit.JavascriptInterface;

/** Von der Seite aus aufrufbar als AndroidApp.copy(text), AndroidApp.share(titel, link) und AndroidApp.saveFile(name, text). */
public class Bridge {
    private final MainActivity activity;
    Bridge(MainActivity a) { activity = a; }

    @JavascriptInterface
    public void copy(String text) {
        ClipboardManager cm = (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE);
        cm.setPrimaryClip(ClipData.newPlainText("Flag Playbook", text));
    }

    @JavascriptInterface
    public void share(String title, String link) {
        activity.runOnUiThread(new UiTask(activity, UiTask.SHARE, title, link));
    }

    @JavascriptInterface
    public void saveFile(String name, String text) {
        activity.runOnUiThread(new UiTask(activity, UiTask.SAVE, name, text));
    }
}
