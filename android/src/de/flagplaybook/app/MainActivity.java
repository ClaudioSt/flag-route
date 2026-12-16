package de.flagplaybook.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** Zeigt das Playbook (assets/index.html) in einer WebView. Es gibt keinen Netzwerkzugriff. */
public class MainActivity extends Activity {
    private static final int REQ_SAVE = 1, REQ_PICK = 2;
    private WebView web;
    private String pendingName, pendingText; // Sicherung, die auf den gewählten Speicherort wartet
    private ValueCallback chooser;           // offene Dateiauswahl der Seite (ohne Typparameter, siehe BackCallback)

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true); // localStorage: dort liegt das Playbook
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(this), "AndroidApp");
        web.setWebChromeClient(new FileChooser(this));
        setContentView(web);
        if (saved == null) web.loadUrl("file:///android_asset/index.html");
        else {
            web.restoreState(saved);
            pendingName = saved.getString("pendingName");
            pendingText = saved.getString("pendingText");
        }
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
        out.putString("pendingName", pendingName);
        out.putString("pendingText", pendingText);
    }

    /** Link an eine andere App weitergeben (Messenger, Mail). Läuft auf dem UI-Thread. */
    void open(String url) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); }
        catch (ActivityNotFoundException e) { /* kein Browser eingerichtet: nichts zu tun */ }
    }

    void share(String title, String link) {
        Intent i = new Intent(Intent.ACTION_SEND);
        i.setType("text/plain");
        i.putExtra(Intent.EXTRA_SUBJECT, title);
        i.putExtra(Intent.EXTRA_TEXT, title + "\n" + link);
        startActivity(Intent.createChooser(i, "Spielzug teilen"));
    }

    /** Fragt nach einem Speicherort für die Sicherung; geschrieben wird in onActivityResult. Läuft auf dem UI-Thread. */
    void saveFile(String name, String text) {
        pendingName = name;
        pendingText = text;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(name.endsWith(".pdf") ? "application/pdf" : "application/json");
        i.putExtra(Intent.EXTRA_TITLE, name);
        try { startActivityForResult(i, REQ_SAVE); }
        catch (ActivityNotFoundException e) { pendingText = null; note("Auf diesem Gerät gibt es keine App zum Ablegen von Dateien."); }
    }

    /** Dateiauswahl für das Einlesen-Feld der Seite. */
    boolean pickFile(ValueCallback callback) {
        if (chooser != null) chooser.onReceiveValue(null);
        chooser = callback;
        Intent i = new Intent(Intent.ACTION_GET_CONTENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*"); // Dateien aus Messengern tragen oft keinen passenden Typ
        try { startActivityForResult(i, REQ_PICK); }
        catch (ActivityNotFoundException e) { chooser.onReceiveValue(null); chooser = null; }
        return true;
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == REQ_PICK) {
            if (chooser != null) chooser.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            chooser = null; // ohne Antwort ließe sich die Auswahl nie wieder öffnen
        } else if (request == REQ_SAVE) {
            String name = pendingName, text = pendingText;
            pendingName = null;
            pendingText = null;
            if (result != RESULT_OK || data == null || data.getData() == null || text == null) return;
            try (OutputStream o = getContentResolver().openOutputStream(data.getData(), "wt")) {
                o.write(text.getBytes(StandardCharsets.UTF_8));
                web.evaluateJavascript("window.ffSaved&&window.ffSaved(" + JSONObject.quote(name) + ")", null);
            } catch (Exception e) {
                note("Die Datei ließ sich nicht schreiben.");
            }
        }
    }

    private void note(String text) {
        web.evaluateJavascript("window.ffNote&&window.ffNote(" + JSONObject.quote(text) + ")", null);
    }
}
