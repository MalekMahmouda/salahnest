package com.malek.prayertimes;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Downloads Quran surah audio into the app's private storage so it plays
 * offline. A native download is used because the audio hosts do not allow
 * cross-origin reads from the WebView. Files live in
 * files/quran-audio/<key>.mp3, where key is "<reciterId>_<surahNumber>".
 */
@CapacitorPlugin(name = "OfflineAudio")
public class OfflineAudioPlugin extends Plugin {
    private final ExecutorService pool = Executors.newFixedThreadPool(2);
    private final Set<String> cancelled = ConcurrentHashMap.newKeySet();

    private File dir() {
        File d = new File(getContext().getFilesDir(), "quran-audio");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    private static boolean validKey(String key) {
        return key != null && key.matches("[A-Za-z0-9._-]{1,80}") && !key.contains("..");
    }

    @PluginMethod
    public void list(PluginCall call) {
        JSArray keys = new JSArray();
        File[] files = dir().listFiles();
        if (files != null) {
            for (File f : files) {
                String n = f.getName();
                if (n.endsWith(".mp3") && f.length() > 0) keys.put(n.substring(0, n.length() - 4));
            }
        }
        JSObject o = new JSObject();
        o.put("dir", dir().getAbsolutePath());
        o.put("keys", keys);
        call.resolve(o);
    }

    @PluginMethod
    public void download(PluginCall call) {
        final String url = call.getString("url");
        final String key = call.getString("key");
        if (url == null || !url.startsWith("https://") || !validKey(key)) {
            call.reject("invalid url or key");
            return;
        }
        cancelled.remove(key);
        pool.execute(() -> {
            File tmp = new File(dir(), key + ".part");
            File out = new File(dir(), key + ".mp3");
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(15000);
                c.setReadTimeout(30000);
                c.setInstanceFollowRedirects(true);
                int code = c.getResponseCode();
                if (code != 200) throw new Exception("HTTP " + code);
                long total = c.getContentLengthLong();
                long loaded = 0;
                long lastEmit = 0;
                try (InputStream in = c.getInputStream(); FileOutputStream fo = new FileOutputStream(tmp)) {
                    byte[] buf = new byte[32768];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        if (cancelled.contains(key)) throw new Exception("cancelled");
                        fo.write(buf, 0, n);
                        loaded += n;
                        long now = System.currentTimeMillis();
                        if (now - lastEmit > 400) {
                            lastEmit = now;
                            JSObject p = new JSObject();
                            p.put("key", key);
                            p.put("loaded", loaded);
                            p.put("total", total);
                            notifyListeners("progress", p);
                        }
                    }
                }
                if (loaded <= 0 || (total > 0 && loaded != total)) throw new Exception("incomplete download");
                if (out.exists()) out.delete();
                if (!tmp.renameTo(out)) throw new Exception("could not save file");
                JSObject r = new JSObject();
                r.put("key", key);
                r.put("size", loaded);
                call.resolve(r);
            } catch (Exception e) {
                tmp.delete();
                call.reject(e.getMessage() == null ? "download failed" : e.getMessage());
            } finally {
                cancelled.remove(key);
                if (c != null) c.disconnect();
            }
        });
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        String key = call.getString("key");
        if (validKey(key)) cancelled.add(key);
        call.resolve();
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String key = call.getString("key");
        if (!validKey(key)) {
            call.reject("invalid key");
            return;
        }
        new File(dir(), key + ".mp3").delete();
        call.resolve();
    }
}
