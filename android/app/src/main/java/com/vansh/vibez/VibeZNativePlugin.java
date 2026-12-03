package com.vansh.vibez;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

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
        // Request notification permission on Android 13+ when playback begins (never on cold app startup)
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
    public void setQueue(PluginCall call) {
        JSArray arr = call.getArray("tracks");
        int startIndex = call.getInt("startIndex", 0);
        int startSec = call.getInt("startSec", 0);
        boolean autoPlay = call.getBoolean("autoPlay", true);
        if (arr == null) {
            call.resolve();
            return;
        }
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
