package de.flagplaybook.app;

import android.app.Activity;
import android.webkit.ValueCallback;

/** Antwort der Seite auf die Zurück-Taste: "true" heißt, sie hat selbst etwas geschlossen. */
@SuppressWarnings("rawtypes")
public class BackCallback implements ValueCallback {
    private final Activity activity;

    public BackCallback(Activity activity) { this.activity = activity; }

    @Override
    public void onReceiveValue(Object handled) { // ohne Typparameter: d8 aus den Build-Tools 34 stolpert sonst
        if (!"true".equals(handled)) activity.finish();
    }
}
