package de.flagplaybook.app;

import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;

/** Ohne diese Klasse tut ein Dateifeld der Seite in der WebView nichts. */
@SuppressWarnings({"rawtypes", "unchecked"})
public class FileChooser extends WebChromeClient {
    private final MainActivity activity;

    FileChooser(MainActivity activity) { this.activity = activity; }

    @Override
    public boolean onShowFileChooser(WebView view, ValueCallback callback, FileChooserParams params) {
        return activity.pickFile(callback);
    }
}
