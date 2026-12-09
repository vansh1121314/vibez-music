package com.vansh.vibez;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import androidx.core.app.NotificationCompat;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.Executors;

@CapacitorPlugin(
        name = "VibeZNative",
        permissions = {
                @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }),
                @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
        }
)
public class VibeZNativePlugin extends Plugin {
    private static volatile VibeZNativePlugin activeInstance;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    public void load() {
        activeInstance = this;
    }

    private void ensureServiceStarted(Runnable afterReady) {
        Context ctx = getContext();
        if (VibeZAudioService.instance == null) {
            Intent i = new Intent(ctx, VibeZAudioService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ctx.startForegroundService(i);
            } else {
                ctx.startService(i);
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && getActivity() != null) {
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(getActivity(), new String[]{ Manifest.permission.POST_NOTIFICATIONS }, 9012);
            }
        }
        waitForService(afterReady, 0);
    }

    private void waitForService(Runnable r, int tries) {
        if (VibeZAudioService.instance != null) {
            r.run();
        } else if (tries < 30) {
            mainHandler.postDelayed(() -> waitForService(r, tries + 1), 50);
        }
    }

    @PluginMethod
    public void notifyUpdateAvailable(PluginCall call) {
        String versionName = call.getString("versionName", "New version");
        try {
            Context ctx = getContext();
            String chId = "vibez_updates_channel";
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    NotificationChannel ch = new NotificationChannel(chId, "VibeZ Updates", NotificationManager.IMPORTANCE_HIGH);
                    nm.createNotificationChannel(ch);
                }
                Intent openIntent = new Intent(ctx, MainActivity.class);
                openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                PendingIntent pi = PendingIntent.getActivity(ctx, 991, openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                NotificationCompat.Builder nb = new NotificationCompat.Builder(ctx, chId)
                        .setSmallIcon(ctx.getApplicationInfo().icon)
                        .setContentTitle("VibeZ " + versionName + " is ready")
                        .setContentText("Tap to open VibeZ and install the latest update.")
                        .setPriority(NotificationCompat.PRIORITY_HIGH)
                        .setAutoCancel(true)
                        .setContentIntent(pi);
                nm.notify(9901, nb.build());
            }
        } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageInfo pInfo = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? pInfo.getLongVersionCode()
                    : pInfo.versionCode;
            JSObject ret = new JSObject();
            ret.put("versionCode", code);
            ret.put("versionName", pInfo.versionName != null ? pInfo.versionName : "1.0");
            call.resolve(ret);
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("versionCode", 1);
            ret.put("versionName", "1.0");
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void downloadAndInstallUpdate(PluginCall call) {
        String apkUrl = call.getString("url", "");
        if (apkUrl == null || apkUrl.isEmpty()) {
            call.reject("Missing APK URL");
            return;
        }
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
            Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(permIntent);
            call.reject("ALLOW_UNKNOWN_SOURCES");
            return;
        }

        Executors.newSingleThreadExecutor().execute(() -> {
            HttpURLConnection conn = null;
            try {
                String currentUrl = apkUrl;
                for (int redirects = 0; redirects < 6; redirects++) {
                    conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "VibeZ-Android-Updater");
                    int status = conn.getResponseCode();
                    if (status == HttpURLConnection.HTTP_MOVED_TEMP || status == HttpURLConnection.HTTP_MOVED_PERM || status == 307 || status == 308) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (loc == null) break;
                        currentUrl = loc;
                    } else {
                        break;
                    }
                }

                long totalBytes = conn != null ? conn.getContentLengthLong() : -1;
                File outFile = new File(ctx.getCacheDir(), "vibez-update.apk");
                if (outFile.exists()) outFile.delete();

                try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(outFile)) {
                    byte[] buf = new byte[16384];
                    long downloaded = 0;
                    int read;
                    int lastPct = -1;
                    while ((read = in.read(buf)) != -1) {
                        out.write(buf, 0, read);
                        downloaded += read;
                        if (totalBytes > 0) {
                            int pct = (int) ((downloaded * 100L) / totalBytes);
                            if (pct != lastPct) {
                                lastPct = pct;
                                JSObject prog = new JSObject();
                                prog.put("percent", pct);
                                notifyListeners("updateProgress", prog);
                            }
                        }
                    }
                }

                Uri contentUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", outFile);
                Intent install = new Intent(Intent.ACTION_VIEW);
                install.setDataAndType(contentUri, "application/vnd.android.package-archive");
                install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(install);

                mainHandler.post(call::resolve);
            } catch (Exception e) {
                mainHandler.post(() -> call.reject(e.getMessage() != null ? e.getMessage() : "Download failed"));
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    @PluginMethod
    public void setQueue(PluginCall call) {
        JSArray arr = call.getArray("tracks");
        int startIndex = call.getInt("startIndex", 0);
        int startSec = call.getInt("startSec", 0);
        boolean autoPlay = call.getBoolean("autoPlay", true);
        if (arr == null) { call.resolve(); return; }
        final JSONArray jsonArr = arr;
        ensureServiceStarted(() -> {
            if (VibeZAudioService.instance != null) {
                VibeZAudioService.instance.setQueueAndPlay(jsonArr, startIndex, startSec * 1000L, autoPlay);
            }
        });
        call.resolve();
    }

    @PluginMethod
    public void appendTracks(PluginCall call) {
        JSArray arr = call.getArray("tracks");
        if (arr != null && VibeZAudioService.instance != null) {
            VibeZAudioService.instance.appendTracks(arr);
        }
        call.resolve();
    }

    @PluginMethod
    public void play(PluginCall call) {
        ensureServiceStarted(() -> {
            if (VibeZAudioService.instance != null) VibeZAudioService.instance.resume();
        });
        call.resolve();
    }

    @PluginMethod
    public void pause(PluginCall call) {
        if (VibeZAudioService.instance != null) VibeZAudioService.instance.pause();
        call.resolve();
    }

    @PluginMethod
    public void next(PluginCall call) {
        if (VibeZAudioService.instance != null) VibeZAudioService.instance.next();
        call.resolve();
    }

    @PluginMethod
    public void prev(PluginCall call) {
        if (VibeZAudioService.instance != null) VibeZAudioService.instance.prev();
        call.resolve();
    }

    @PluginMethod
    public void seekTo(PluginCall call) {
        Double sec = call.getDouble("seconds", 0.0);
        if (VibeZAudioService.instance != null) VibeZAudioService.instance.seekTo((long) (sec * 1000));
        call.resolve();
    }

    @PluginMethod
    public void setModes(PluginCall call) {
        boolean shuffle = call.getBoolean("shuffle", false);
        boolean repeat = call.getBoolean("repeat", false);
        if (VibeZAudioService.instance != null) VibeZAudioService.instance.setModes(shuffle, repeat);
        call.resolve();
    }

    @PluginMethod
    public void requestMicPermission(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("microphone", call, "micPermsCallback");
    }

    @PermissionCallback
    private void micPermsCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", getPermissionState("microphone") == PermissionState.GRANTED);
        call.resolve(ret);
    }

    @PluginMethod
    public void exitApp(PluginCall call) {
        call.resolve();
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> getActivity().finish());
        }
    }

    public static boolean dispatchBackPressed() {
        VibeZNativePlugin p = activeInstance;
        if (p == null) return false;
        p.notifyListeners("backButton", new JSObject());
        return true;
    }

    public static void emitState(String trackId, int index, boolean playing, double currentTime, double duration, boolean trackChanged) {
        VibeZNativePlugin p = activeInstance;
        if (p == null) return;
        JSObject o = new JSObject();
        o.put("trackId", trackId);
        o.put("index", index);
        o.put("playing", playing);
        o.put("currentTime", currentTime);
        o.put("duration", duration);
        o.put("trackChanged", trackChanged);
        p.notifyListeners("playbackState", o);
    }

    public static void emitNeedMoreQueue(String currentTrackId) {
        VibeZNativePlugin p = activeInstance;
        if (p == null) return;
        JSObject o = new JSObject();
        o.put("trackId", currentTrackId);
        p.notifyListeners("needMoreQueue", o);
    }

    public static void emitError(String message) {
        VibeZNativePlugin p = activeInstance;
        if (p == null) return;
        JSObject o = new JSObject();
        o.put("message", message != null ? message : "Playback error");
        p.notifyListeners("playbackError", o);
    }
}
