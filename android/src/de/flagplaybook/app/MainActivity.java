package de.flagplaybook.app;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;

/** Zeigt das Playbook (assets/index.html) in einer WebView. Es gibt keinen Netzwerkzugriff. */
public class MainActivity extends Activity {
    private WebView web;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true); // localStorage: dort liegt das Playbook
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(this), "AndroidApp");
        setContentView(web);
        if (saved == null) web.loadUrl("file:///android_asset/index.html");
        else web.restoreState(saved);
    }

    /** Zurück-Taste: erst schließt die Seite ihre oberste Ebene (Blatt, Werkzeug, Spielzug); gibt es nichts mehr, endet die App. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript(
            "(function(){try{return !!(window.ffBack&&window.ffBack());}catch(e){return false;}})()",
            new BackCallback(this));
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }
}
