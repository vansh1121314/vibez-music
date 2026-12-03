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
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import androidx.annotation.Nullable;
import androidx.core.app.ServiceCompat;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class VibeZAudioService extends Service {
    public static final String CHANNEL_ID = "vibez_playback_channel";
    public static final int NOTIF_ID = 7401;

    public static final String ACTION_PLAY_PAUSE = "com.vansh.vibez.PLAY_PAUSE";
    public static final String ACTION_NEXT = "com.vansh.vibez.NEXT";
    public static final String ACTION_PREV = "com.vansh.vibez.PREV";
    public static final String ACTION_STOP = "com.vansh.vibez.STOP";

    public static class Track {
        public String id;
        public String title;
        public String artist;
        public String album;
        public String image;
        public String streamUrl;
        public long durationSec;
    }

    public static volatile VibeZAudioService instance;
    private ExoPlayer player;
    private MediaSession mediaSession;
    private final List<Track> queue = new ArrayList<>();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService artExecutor = Executors.newSingleThreadExecutor();
    private Bitmap currentArt = null;
    private String currentArtUrl = "";
    private boolean foregroundStarted = false;

    private final Runnable progressTicker = new Runnable() {
        @Override
        public void run() {
            if (player != null) {
                emitStateToJs(false);
                if (player.isPlaying()) {
                    mainHandler.postDelayed(this, 800);
                }
            }
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        createNotificationChannel();

        AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                .build();

        player = new ExoPlayer.Builder(this)
                .setAudioAttributes(attrs, true)
                .setHandleAudioBecomingNoisy(true)
                .setWakeMode(C.WAKE_MODE_NETWORK)
                .build();

        mediaSession = new MediaSession(this, "VibeZSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { resume(); }
            @Override public void onPause() { pause(); }
            @Override public void onSkipToNext() { next(); }
            @Override public void onSkipToPrevious() { prev(); }
            @Override public void onSeekTo(long pos) { seekTo(pos); }
        });
        mediaSession.setActive(true);

        player.addListener(new Player.Listener() {
            @Override
            public void onMediaItemTransition(@Nullable MediaItem mediaItem, int reason) {
                loadCurrentArtworkAndNotify();
                emitStateToJs(true);
                checkRefillNeeded();
            }

            @Override
            public void onIsPlayingChanged(boolean isPlaying) {
                updateMediaSessionAndNotification();
                emitStateToJs(false);
                mainHandler.removeCallbacks(progressTicker);
                if (isPlaying) mainHandler.post(progressTicker);
            }

            @Override
            public void onPlaybackStateChanged(int state) {
                updateMediaSessionAndNotification();
                emitStateToJs(false);
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                // Controlled recovery: skip broken/expired track automatically without freezing queue
                if (player.hasNextMediaItem()) {
                    player.seekToNextMediaItem();
                    player.prepare();
                    player.play();
                } else {
                    VibeZNativePlugin.emitError(error.getMessage());
                }
            }
        });
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && intent.getAction() != null) {
            String act = intent.getAction();
            if (ACTION_PLAY_PAUSE.equals(act)) {
                if (player != null && player.isPlaying()) pause(); else resume();
            } else if (ACTION_NEXT.equals(act)) {
                next();
            } else if (ACTION_PREV.equals(act)) {
                prev();
            } else if (ACTION_STOP.equals(act)) {
                pause();
                stopForeground(STOP_FOREGROUND_REMOVE);
                foregroundStarted = false;
                stopSelf();
            }
        }
        return START_STICKY;
    }

    public void setQueueAndPlay(JSONArray arr, int startIndex, long startPosMs, boolean autoPlay) {
        mainHandler.post(() -> {
            queue.clear();
            List<MediaItem> items = new ArrayList<>();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                String url = o.optString("streamUrl", "");
                if (url.isEmpty()) continue;
                Track t = new Track();
                t.id = o.optString("id", "");
                t.title = o.optString("title", "Unknown");
                t.artist = o.optString("artist", "");
                t.album = o.optString("album", "VibeZ");
                t.image = o.optString("image", "");
                t.streamUrl = url;
                t.durationSec = o.optLong("duration", 0);
                queue.add(t);
                items.add(new MediaItem.Builder().setMediaId(t.id).setUri(Uri.parse(url)).build());
            }
            if (items.isEmpty() || player == null) return;
            int idx = Math.max(0, Math.min(startIndex, items.size() - 1));
            player.setMediaItems(items, idx, Math.max(0, startPosMs));
            player.prepare();
            if (autoPlay) {
                player.play();
            } else {
                player.pause();
            }
            loadCurrentArtworkAndNotify();
            emitStateToJs(true);
            checkRefillNeeded();
        });
    }

    public void appendTracks(JSONArray arr) {
        mainHandler.post(() -> {
            if (player == null) return;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                String id = o.optString("id", "");
                String url = o.optString("streamUrl", "");
                if (url.isEmpty()) continue;
                boolean dup = false;
                for (Track ex : queue) {
                    if (ex.id.equals(id)) { dup = true; break; }
                }
                if (dup) continue;
                Track t = new Track();
                t.id = id;
                t.title = o.optString("title", "Unknown");
                t.artist = o.optString("artist", "");
                t.album = o.optString("album", "VibeZ");
                t.image = o.optString("image", "");
                t.streamUrl = url;
                t.durationSec = o.optLong("duration", 0);
                queue.add(t);
                player.addMediaItem(new MediaItem.Builder().setMediaId(t.id).setUri(Uri.parse(url)).build());
            }
        });
    }

    public void resume() {
        mainHandler.post(() -> {
            if (player == null) return;
            if (player.getPlaybackState() == Player.STATE_IDLE) player.prepare();
            player.play();
            updateMediaSessionAndNotification();
        });
    }

    public void pause() {
        mainHandler.post(() -> {
            if (player == null) return;
            player.pause();
            updateMediaSessionAndNotification();
        });
    }

    public void next() {
        mainHandler.post(() -> {
            if (player == null || queue.isEmpty()) return;
            if (player.hasNextMediaItem()) {
                player.seekToNextMediaItem();
                player.play();
            } else {
                player.seekTo(0, 0);
                player.play();
            }
        });
    }

    public void prev() {
        mainHandler.post(() -> {
            if (player == null || queue.isEmpty()) return;
            if (player.getCurrentPosition() > 3000) {
                player.seekTo(0);
            } else if (player.hasPreviousMediaItem()) {
                player.seekToPreviousMediaItem();
                player.play();
            } else {
                player.seekTo(0);
            }
        });
    }

    public void seekTo(long posMs) {
        mainHandler.post(() -> {
            if (player != null) {
                player.seekTo(Math.max(0, posMs));
                updateMediaSessionAndNotification();
                emitStateToJs(false);
            }
        });
    }

    public void setModes(boolean shuffle, boolean repeatOne) {
        mainHandler.post(() -> {
            if (player != null) {
                player.setShuffleModeEnabled(shuffle);
                player.setRepeatMode(repeatOne ? Player.REPEAT_MODE_ONE : Player.REPEAT_MODE_OFF);
            }
        });
    }

    private Track getCurrentTrack() {
        if (player == null || queue.isEmpty()) return null;
        int idx = player.getCurrentMediaItemIndex();
        if (idx < 0 || idx >= queue.size()) return null;
        return queue.get(idx);
    }

    private void checkRefillNeeded() {
        if (player == null) return;
        int remaining = queue.size() - 1 - player.getCurrentMediaItemIndex();
        if (remaining <= 3) {
            Track cur = getCurrentTrack();
            VibeZNativePlugin.emitNeedMoreQueue(cur != null ? cur.id : "");
        }
    }

    private void emitStateToJs(boolean trackChanged) {
        if (player == null) return;
        Track t = getCurrentTrack();
        long durMs = player.getDuration();
        double durSec = durMs > 0 ? durMs / 1000.0 : (t != null ? t.durationSec : 0);
        double posSec = Math.max(0, player.getCurrentPosition()) / 1000.0;
        VibeZNativePlugin.emitState(
                t != null ? t.id : "",
                player.getCurrentMediaItemIndex(),
                player.isPlaying(),
                posSec,
                durSec,
                trackChanged
        );
    }

    private void loadCurrentArtworkAndNotify() {
        Track t = getCurrentTrack();
        updateMediaSessionAndNotification();
        if (t == null || t.image == null || t.image.isEmpty() || t.image.equals(currentArtUrl)) return;
        final String targetUrl = t.image;
        currentArtUrl = targetUrl;
        artExecutor.execute(() -> {
            try {
                HttpURLConnection conn = (HttpURLConnection) new URL(targetUrl).openConnection();
                conn.setConnectTimeout(4000);
                conn.setReadTimeout(4000);
                try (InputStream is = conn.getInputStream()) {
                    Bitmap bmp = BitmapFactory.decodeStream(is);
                    if (bmp != null) {
                        mainHandler.post(() -> {
                            if (targetUrl.equals(currentArtUrl)) {
                                currentArt = bmp;
                                updateMediaSessionAndNotification();
                            }
                        });
                    }
                }
            } catch (Exception ignored) {}
        });
    }

    private void updateMediaSessionAndNotification() {
        Track t = getCurrentTrack();
        if (t == null || player == null) return;

        long durMs = player.getDuration() > 0 ? player.getDuration() : t.durationSec * 1000L;
        MediaMetadata.Builder meta = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, t.title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, t.artist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, t.album)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, durMs);
        if (currentArt != null) {
            meta.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, currentArt);
        }
        mediaSession.setMetadata(meta.build());

        int pbState = player.isPlaying() ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
        long actions = PlaybackState.ACTION_PLAY
                | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SKIP_TO_NEXT
                | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                | PlaybackState.ACTION_SEEK_TO;
        mediaSession.setPlaybackState(new PlaybackState.Builder()
                .setActions(actions)
                .setState(pbState, Math.max(0, player.getCurrentPosition()), player.isPlaying() ? 1.0f : 0.0f)
                .build());

        Notification notif = buildNotification(t, player.isPlaying());
        if (player.isPlaying() || !foregroundStarted) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ServiceCompat.startForeground(this, NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
                } else {
                    startForeground(NOTIF_ID, notif);
                }
                foregroundStarted = true;
            } catch (Exception ignored) {}
        } else {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(NOTIF_ID, notif);
        }
    }

    private PendingIntent actionIntent(String action, int reqCode) {
        Intent i = new Intent(this, VibeZAudioService.class);
        i.setAction(action);
        return PendingIntent.getService(this, reqCode, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification buildNotification(Track t, boolean isPlaying) {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentPi = PendingIntent.getActivity(this, 0, openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        b.setContentTitle(t.title)
                .setContentText(t.artist)
                .setSubText(t.album)
                .setSmallIcon(getApplicationInfo().icon)
                .setContentIntent(contentPi)
                .setOngoing(isPlaying)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_previous, "Previous", actionIntent(ACTION_PREV, 1)).build())
                .addAction(new Notification.Action.Builder(
                        isPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                        isPlaying ? "Pause" : "Play",
                        actionIntent(ACTION_PLAY_PAUSE, 2)
                ).build())
                .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_next, "Next", actionIntent(ACTION_NEXT, 3)).build())
                .setStyle(new Notification.MediaStyle()
                        .setMediaSession(mediaSession.getSessionToken())
                        .setShowActionsInCompactView(0, 1, 2));

        if (currentArt != null) b.setLargeIcon(currentArt);
        return b.build();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "VibeZ Playback", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Background music playback controls");
            ch.setShowBadge(false);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacks(progressTicker);
        artExecutor.shutdownNow();
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
        }
        if (player != null) player.release();
        instance = null;
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
