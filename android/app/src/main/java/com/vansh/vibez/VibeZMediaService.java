package com.vansh.vibez;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.Icon;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class VibeZMediaService extends Service {
    public static final String CHANNEL_ID = "vibez_media_playback";
    public static final int NOTIF_ID = 7741;

    public static final String ACTION_UPDATE = "com.vansh.vibez.ACTION_UPDATE";
    public static final String ACTION_STOP = "com.vansh.vibez.ACTION_STOP";
    public static final String ACTION_PLAY = "com.vansh.vibez.MEDIA_PLAY";
    public static final String ACTION_PAUSE = "com.vansh.vibez.MEDIA_PAUSE";
    public static final String ACTION_NEXT = "com.vansh.vibez.MEDIA_NEXT";
    public static final String ACTION_PREV = "com.vansh.vibez.MEDIA_PREV";

    private MediaSession mediaSession;
    private PowerManager.WakeLock wakeLock;
    private final ExecutorService artExecutor = Executors.newSingleThreadExecutor();
    private String lastArtUrl = "";
    private Bitmap lastArtBitmap = null;

    private String curTitle = "VibeZ";
    private String curArtist = "";
    private String curAlbum = "";
    private boolean curPlaying = false;
    private long curDurationMs = 0;
    private long curPositionMs = 0;

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "VibeZ::PlaybackWakeLock");
            wakeLock.setReferenceCounted(false);
        }
        mediaSession = new MediaSession(this, "VibeZMediaSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { VibeZMediaPlugin.dispatchAction("play"); }
            @Override public void onPause() { VibeZMediaPlugin.dispatchAction("pause"); }
            @Override public void onSkipToNext() { VibeZMediaPlugin.dispatchAction("next"); }
            @Override public void onSkipToPrevious() { VibeZMediaPlugin.dispatchAction("prev"); }
        });
        mediaSession.setActive(true);
    }

    private void syncWakeLock(boolean active) {
        if (wakeLock == null) return;
        try {
            if (active && !wakeLock.isHeld()) {
                wakeLock.acquire(4 * 60 * 60 * 1000L);
            } else if (!active && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {}
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID, "Music Playback", NotificationManager.IMPORTANCE_LOW
            );
            ch.setDescription("Playback controls and live media status");
            ch.setShowBadge(false);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) return START_NOT_STICKY;
        String action = intent.getAction();
        if (ACTION_STOP.equals(action)) {
            syncWakeLock(false);
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_PLAY.equals(action)) { VibeZMediaPlugin.dispatchAction("play"); return START_STICKY; }
        if (ACTION_PAUSE.equals(action)) { VibeZMediaPlugin.dispatchAction("pause"); return START_STICKY; }
        if (ACTION_NEXT.equals(action)) { VibeZMediaPlugin.dispatchAction("next"); return START_STICKY; }
        if (ACTION_PREV.equals(action)) { VibeZMediaPlugin.dispatchAction("prev"); return START_STICKY; }

        if (ACTION_UPDATE.equals(action)) {
            curTitle = intent.getStringExtra("title");
            if (curTitle == null || curTitle.isEmpty()) curTitle = "VibeZ";
            curArtist = intent.getStringExtra("artist");
            if (curArtist == null) curArtist = "";
            curAlbum = intent.getStringExtra("album");
            if (curAlbum == null) curAlbum = "VibeZ";
            curPlaying = intent.getBooleanExtra("isPlaying", false);
            curDurationMs = intent.getLongExtra("durationMs", 0L);
            curPositionMs = intent.getLongExtra("positionMs", 0L);
            String artUrl = intent.getStringExtra("artwork");
            if (artUrl == null) artUrl = "";

            syncWakeLock(curPlaying);
            updateSessionAndNotification();

            if (!artUrl.isEmpty() && !artUrl.equals(lastArtUrl)) {
                lastArtUrl = artUrl;
                final String targetUrl = artUrl;
                artExecutor.execute(() -> {
                    Bitmap bmp = loadBitmap(targetUrl);
                    if (bmp != null && targetUrl.equals(lastArtUrl)) {
                        lastArtBitmap = bmp;
                        updateSessionAndNotification();
                    }
                });
            }
        }
        return START_STICKY;
    }

    private Bitmap loadBitmap(String urlStr) {
        try {
            HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
            conn.setConnectTimeout(4000);
            conn.setReadTimeout(4000);
            conn.connect();
            try (InputStream in = conn.getInputStream()) {
                return BitmapFactory.decodeStream(in);
            }
        } catch (Exception ignored) { return null; }
    }

    private PendingIntent serviceIntent(String action, int reqCode) {
        Intent i = new Intent(this, VibeZMediaService.class);
        i.setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getService(this, reqCode, i, flags);
    }

    private void updateSessionAndNotification() {
        long actions = PlaybackState.ACTION_PLAY
            | PlaybackState.ACTION_PAUSE
            | PlaybackState.ACTION_PLAY_PAUSE
            | PlaybackState.ACTION_SKIP_TO_NEXT
            | PlaybackState.ACTION_SKIP_TO_PREVIOUS;

        PlaybackState state = new PlaybackState.Builder()
            .setActions(actions)
            .setState(
                curPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                curPositionMs,
                curPlaying ? 1.0f : 0.0f
            )
            .build();
        mediaSession.setPlaybackState(state);

        MediaMetadata.Builder meta = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, curTitle)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, curArtist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, curAlbum);
        if (curDurationMs > 0) meta.putLong(MediaMetadata.METADATA_KEY_DURATION, curDurationMs);
        if (lastArtBitmap != null) meta.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, lastArtBitmap);
        mediaSession.setMetadata(meta.build());

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int openFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) openFlags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent contentPi = PendingIntent.getActivity(this, 10, openIntent, openFlags);

        Notification.Action prevAct = new Notification.Action.Builder(
            Icon.createWithResource(this, android.R.drawable.ic_media_previous),
            "Previous", serviceIntent(ACTION_PREV, 1)
        ).build();

        Notification.Action playPauseAct = new Notification.Action.Builder(
            Icon.createWithResource(this, curPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play),
            curPlaying ? "Pause" : "Play", serviceIntent(curPlaying ? ACTION_PAUSE : ACTION_PLAY, 2)
        ).build();

        Notification.Action nextAct = new Notification.Action.Builder(
            Icon.createWithResource(this, android.R.drawable.ic_media_next),
            "Next", serviceIntent(ACTION_NEXT, 3)
        ).build();

        Notification.Builder nb = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);

        nb.setSmallIcon(getApplicationInfo().icon)
          .setContentTitle(curTitle)
          .setContentText(curArtist)
          .setSubText(curAlbum)
          .setContentIntent(contentPi)
          .setVisibility(Notification.VISIBILITY_PUBLIC)
          .setOngoing(curPlaying)
          .setOnlyAlertOnce(true)
          .addAction(prevAct)
          .addAction(playPauseAct)
          .addAction(nextAct)
          .setStyle(new Notification.MediaStyle()
              .setMediaSession(mediaSession.getSessionToken())
              .setShowActionsInCompactView(0, 1, 2));

        if (lastArtBitmap != null) nb.setLargeIcon(lastArtBitmap);

        Notification notif = nb.build();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(NOTIF_ID, notif);
            }
        } catch (Exception ignored) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(NOTIF_ID, notif);
        }
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        syncWakeLock(false);
        stopForeground(true);
        stopSelf();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        syncWakeLock(false);
        artExecutor.shutdownNow();
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}