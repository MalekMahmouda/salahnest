package com.malek.prayertimes;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;

/**
 * Live speech recognition for the recitation check (تسميع), Tarteel-style:
 * Android's SpeechRecognizer streams partial transcripts while the user is
 * still reciting, so words light up one by one. Free, no account, no key;
 * on-device where the phone supports it, otherwise Google's free recognizer.
 * Only permission needed is the microphone (RECORD_AUDIO), which the WebView
 * flow already requests before this plugin is started; start() refuses with
 * "mic-permission" if it is somehow still missing.
 *
 * JS contract (js/recitation.js):
 *   available() -> { available }
 *   start() / stop() / cancel()
 *   events: "ready", "partial" {text}, "final" {text}, "level" {db},
 *           "error" {code} (fatal; transient no-match/timeout auto-restart)
 */
@CapacitorPlugin(name = "ReciteASR")
public class ReciteASRPlugin extends Plugin {
    private SpeechRecognizer recognizer;
    private volatile boolean listening = false;
    private final Handler main = new Handler(Looper.getMainLooper());

    private boolean recognizerAvailable() {
        // isRecognitionAvailable needs API 31; below that, try creating one.
        if (android.os.Build.VERSION.SDK_INT >= 31) {
            return SpeechRecognizer.isRecognitionAvailable(getContext());
        }
        try {
            SpeechRecognizer r = SpeechRecognizer.createSpeechRecognizer(getContext());
            r.destroy();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @PluginMethod
    public void available(PluginCall call) {
        JSObject o = new JSObject();
        o.put("available", recognizerAvailable());
        call.resolve(o);
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (ContextCompat.checkSelfPermission(getContext(), android.Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            call.reject("mic-permission");
            return;
        }
        if (!recognizerAvailable()) {
            call.reject("recognizer-unavailable");
            return;
        }
        listening = true;
        main.post(new Runnable() {
            @Override public void run() {
                startListening();
                call.resolve();
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        listening = false;
        main.post(new Runnable() {
            @Override public void run() {
                if (recognizer != null) {
                    try { recognizer.stopListening(); } catch (Exception ignore) { /* no active listen */ }
                }
            }
        });
        call.resolve();
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        listening = false;
        main.post(new Runnable() {
            @Override public void run() {
                if (recognizer != null) {
                    try { recognizer.cancel(); } catch (Exception ignore) { /* no active listen */ }
                }
            }
        });
        call.resolve();
    }

    private void startListening() {
        if (!listening) return;
        try {
            if (recognizer == null) recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
            recognizer.setRecognitionListener(listener);
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar-SA")
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            recognizer.startListening(i);
        } catch (Exception e) {
            listening = false;
            emitError(-1);
        }
    }

    private void restart() {
        if (!listening) return;
        try { if (recognizer != null) recognizer.cancel(); } catch (Exception ignore) { /* ok */ }
        startListening();
    }

    private final RecognitionListener listener = new RecognitionListener() {
        @Override public void onReadyForSpeech(Bundle params) { emit("ready", null); }
        @Override public void onBeginningOfSpeech() { }
        @Override public void onRmsChanged(float rmsdB) {
            JSObject o = new JSObject();
            o.put("db", rmsdB);
            notifyListeners("level", o);
        }
        @Override public void onBufferReceived(byte[] buffer) { }
        @Override public void onEndOfSpeech() { }
        @Override public void onError(int error) {
            if (!listening) return;
            // Transient conditions: nobody spoke, or a segment ended with no
            // match. Recitation has natural pauses; keep listening.
            if (error == SpeechRecognizer.ERROR_NO_MATCH
                || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                main.postDelayed(new Runnable() { @Override public void run() { restart(); } }, 250);
                return;
            }
            if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY) {
                main.postDelayed(new Runnable() { @Override public void run() { restart(); } }, 500);
                return;
            }
            listening = false;
            emitError(error);
        }
        @Override public void onResults(Bundle results) {
            emitText("final", results);
            if (listening) {
                main.postDelayed(new Runnable() { @Override public void run() { restart(); } }, 200);
            } else {
                emit("end", null);
            }
        }
        @Override public void onPartialResults(Bundle partialResults) { emitText("partial", partialResults); }
        @Override public void onEvent(int eventType, Bundle params) { }
    };

    private void emitText(String kind, Bundle b) {
        ArrayList<String> list = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        String text = (list == null || list.isEmpty()) ? "" : list.get(0);
        JSObject o = new JSObject();
        o.put("text", text);
        notifyListeners(kind, o);
    }

    private void emit(String kind, JSObject o) {
        notifyListeners(kind, o == null ? new JSObject() : o);
    }

    private void emitError(int code) {
        JSObject o = new JSObject();
        o.put("code", code);
        notifyListeners("error", o);
    }

    @Override
    protected void handleOnDestroy() {
        listening = false;
        if (recognizer != null) {
            try { recognizer.destroy(); } catch (Exception ignore) { /* ok */ }
            recognizer = null;
        }
        super.handleOnDestroy();
    }
}
