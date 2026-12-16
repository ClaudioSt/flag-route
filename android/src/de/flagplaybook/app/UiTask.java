package de.flagplaybook.app;

/** Aufrufe der Seite kommen nicht auf dem UI-Thread an; diese Aufgabe reicht sie dorthin weiter. */
public class UiTask implements Runnable {
    static final int SHARE = 1, SAVE = 2, OPEN = 3;
    private final MainActivity activity;
    private final int kind;
    private final String a, b;

    UiTask(MainActivity activity, int kind, String a, String b) {
        this.activity = activity;
        this.kind = kind;
        this.a = a;
        this.b = b;
    }

    @Override
    public void run() {
        if (kind == SHARE) activity.share(a, b);
        else if (kind == OPEN) activity.open(a);
        else activity.saveFile(a, b);
    }
}
