package com.vansh.vibez;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import com.getcapacitor.Bridge;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "VibeZMedia")
public class VibeZMediaPlugin extends Plugin {
    private static Bridge activeBridge;

    @Override
    public void load() {
        activeBridge = getBridge();
    }

    public static void dispatchAction(final String action) {
        if (activeBridge == null || activeBridge.getWebView() == null) return;
        new Handler(Looper.getMainLooper()).post(() -> {
            try {
                activeBridge.getWebView().evaluateJavascript(
                    "window.__vibezMediaAction && window.__vibezMediaAction('" + action + "');",
                    null
                );
            } catch (Exception ignored) {}
        });
    }

    @PluginMethod
    public void update(PluginCall call) {
        Context ctx = getContext();
        Intent i = new Intent(ctx, VibeZMediaService.class);
        i.setAction(VibeZMediaService.ACTION_UPDATE);
        i.putExtra("title", call.getString("title", "VibeZ"));
        i.putExtra("artist", call.getString("artist", ""));
        i.putExtra("album", call.getString("album", "VibeZ"));
        i.putExtra("artwork", call.getString("artwork", ""));
        i.putExtra("isPlaying", Boolean.TRUE.equals(call.getBoolean("isPlaying", false)));
        i.putExtra("durationMs", call.getLong("durationMs", 0L));
        i.putExtra("positionMs", call.getLong("positionMs", 0L));

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ctx.startForegroundService(i);
            } else {
                ctx.startService(i);
            }
        } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context ctx = getContext();
        Intent i = new Intent(ctx, VibeZMediaService.class);
        i.setAction(VibeZMediaService.ACTION_STOP);
        try { ctx.startService(i); } catch (Exception ignored) {}
        call.resolve();
    }
}