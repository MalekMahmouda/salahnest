package com.malek.prayertimes;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * In-app updater (free): reads the latest non-pre-release GitHub release of
 * MalekMahmouda/salahnest, downloads the signed APK, checks its SHA-256 and
 * package name, and hands it to the system installer. Android only installs it
 * as an update when it is signed with the same key as the installed app, so a
 * file from any other source cannot replace SalahNest.
 */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {
    private static final String API = "https://api.github.com/repos/MalekMahmouda/salahnest/releases/latest";
    private static final String DL_PREFIX = "https://github.com/MalekMahmouda/salahnest/releases/download/";
    private static final Pattern APK_RE = Pattern.compile("^SalahNest-Android-(\\d+\\.\\d+\\.\\d+)-production-signed\\.apk$");
    private volatile boolean busy = false;

    private static int[] parse(String v) {
        String[] p = v.split("\\.");
        int[] r = new int[3];
        for (int i = 0; i < 3 && i < p.length; i++) {
            try { r[i] = Integer.parseInt(p[i].replaceAll("[^0-9]", "")); } catch (Exception e) { r[i] = 0; }
        }
        return r;
    }

    private static boolean newer(String latest, String current) {
        int[] a = parse(latest), b = parse(current);
        for (int i = 0; i < 3; i++) {
            if (a[i] != b[i]) return a[i] > b[i];
        }
        return false;
    }

    private static String readAll(InputStream in) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return out.toString("UTF-8");
    }

    private static HttpURLConnection open(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setInstanceFollowRedirects(true);
        c.setRequestProperty("User-Agent", "SalahNest-Android-Updater");
        c.setRequestProperty("Accept", "application/vnd.github+json");
        return c;
    }

    private String currentVersion() throws Exception {
        PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
        return pi.versionName == null ? "0.0.0" : pi.versionName;
    }

    /** Looks up the latest release. Resolves { available, current, latest, tag, apkUrl, shaUrl, size, notes }. */
    @PluginMethod
    public void check(final PluginCall call) {
        new Thread(() -> {
            try {
                String current = currentVersion();
                HttpURLConnection c = open(API);
                if (c.getResponseCode() != 200) { call.reject("GitHub answered " + c.getResponseCode()); return; }
                JSONObject rel = new JSONObject(readAll(c.getInputStream()));
                JSObject res = new JSObject();
                res.put("current", current);
                res.put("available", false);
                res.put("latest", current);
                if (rel.optBoolean("prerelease") || rel.optBoolean("draft")) { call.resolve(res); return; }
                JSONArray assets = rel.optJSONArray("assets");
                String apkUrl = null, shaUrl = null, ver = null;
                long size = 0;
                for (int i = 0; assets != null && i < assets.length(); i++) {
                    JSONObject a = assets.getJSONObject(i);
                    String name = a.optString("name");
                    Matcher m = APK_RE.matcher(name);
                    if (m.matches()) {
                        ver = m.group(1);
                        apkUrl = a.optString("browser_download_url");
                        size = a.optLong("size");
                    } else if (APK_RE.matcher(name.replace(".sha256", "")).matches() && name.endsWith(".sha256")) {
                        shaUrl = a.optString("browser_download_url");
                    }
                }
                if (ver == null || apkUrl == null || !apkUrl.startsWith(DL_PREFIX)) { call.resolve(res); return; }
                res.put("latest", ver);
                res.put("tag", rel.optString("tag_name"));
                res.put("apkUrl", apkUrl);
                res.put("shaUrl", shaUrl == null ? "" : shaUrl);
                res.put("size", size);
                res.put("notes", rel.optString("body", ""));
                res.put("available", newer(ver, current));
                call.resolve(res);
            } catch (Exception e) {
                call.reject("update check failed: " + e.getMessage());
            }
        }).start();
    }

    /** Downloads the APK from an earlier check() result, verifies it and opens the installer. */
    @PluginMethod
    public void install(final PluginCall call) {
        final String apkUrl = call.getString("apkUrl", "");
        final String shaUrl = call.getString("shaUrl", "");
        if (apkUrl == null || !apkUrl.startsWith(DL_PREFIX)) { call.reject("bad url"); return; }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getContext().getPackageManager().canRequestPackageInstalls()) {
            try {
                Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            } catch (Exception ignored) { }
            call.reject("NEEDS_PERMISSION");
            return;
        }
        if (busy) { call.reject("BUSY"); return; }
        busy = true;
        new Thread(() -> {
            File dir = new File(getContext().getCacheDir(), "updates");
            File out = new File(dir, "SalahNest-update.apk");
            try {
                dir.mkdirs();
                if (out.exists()) out.delete();
                String want = null;
                if (shaUrl != null && shaUrl.startsWith(DL_PREFIX)) {
                    HttpURLConnection sc = open(shaUrl);
                    if (sc.getResponseCode() == 200) {
                        String t = readAll(sc.getInputStream()).trim();
                        Matcher m = Pattern.compile("^([0-9a-fA-F]{64})").matcher(t);
                        if (m.find()) want = m.group(1).toLowerCase();
                    }
                }
                if (want == null) { call.reject("NO_CHECKSUM"); return; }
                HttpURLConnection c = open(apkUrl);
                if (c.getResponseCode() != 200) { call.reject("download failed: " + c.getResponseCode()); return; }
                long total = c.getContentLengthLong();
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                long done = 0, last = 0;
                try (InputStream in = c.getInputStream(); FileOutputStream fo = new FileOutputStream(out)) {
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        fo.write(buf, 0, n);
                        md.update(buf, 0, n);
                        done += n;
                        long now = System.currentTimeMillis();
                        if (now - last > 250) {
                            last = now;
                            JSObject p = new JSObject();
                            p.put("done", done);
                            p.put("total", total);
                            notifyListeners("progress", p);
                        }
                    }
                }
                StringBuilder hex = new StringBuilder();
                for (byte b : md.digest()) hex.append(String.format("%02x", b));
                if (!hex.toString().equals(want)) { out.delete(); call.reject("CHECKSUM_MISMATCH"); return; }
                PackageManager pm = getContext().getPackageManager();
                PackageInfo pi = pm.getPackageArchiveInfo(out.getAbsolutePath(), 0);
                if (pi == null || !getContext().getPackageName().equals(pi.packageName)) { out.delete(); call.reject("WRONG_PACKAGE"); return; }
                final Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", out);
                final Intent i = new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(uri, "application/vnd.android.package-archive");
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().runOnUiThread(() -> {
                    try {
                        getContext().startActivity(i);
                        JSObject r = new JSObject();
                        r.put("opened", true);
                        call.resolve(r);
                    } catch (Exception e) {
                        call.reject("installer failed: " + e.getMessage());
                    }
                });
            } catch (Exception e) {
                call.reject("update failed: " + e.getMessage());
            } finally {
                busy = false;
            }
        }).start();
    }
}
