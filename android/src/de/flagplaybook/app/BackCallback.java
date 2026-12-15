package de.flagplaybook.app;

import android.app.Activity;
import android.webkit.ValueCallback;

/** Antwort der Seite auf die Zurück-Taste: "true" heißt, sie hat selbst etwas geschlossen. */
public class BackCallback implements ValueCallback<String> {
    private final Activity activity;

    public BackCallback(Activity activity) { this.activity = activity; }

    @Override
    public void onReceiveValue(String handled) {
        if (!"true".equals(handled)) activity.finish();
    }
}
