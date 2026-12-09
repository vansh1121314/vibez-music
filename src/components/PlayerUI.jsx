import React, { useEffect, useRef, useState } from 'react';
import {
  IconPlay, IconPause, IconPrev, IconNext, IconHeart, IconMic,
  IconShuffle, IconRepeat, IconVolume, IconQueue, IconChevronDown, IconLyrics,
} from './Icons.jsx';
import { SongRow, fmtTime } from './MusicCards.jsx';
const pct = (val, max) => (max > 0 ? Math.min(100, Math.max(0, (val / max) * 100)).toFixed(2) : 0) + '%';

export function PlaybackControls({
  playing,
  shuffle,
  repeat,
  onTogglePlay,
  onPrev,
  onNext,
  onToggleShuffle,
  onToggleRepeat,
  compact = false,
}) {
  return (
    <div className={'flex items-center justify-center ' + (compact ? 'gap-4' : 'gap-5')}>
      <button
        type="button"
        onClick={onToggleShuffle}
        aria-label="Shuffle"
        className={'w-10 h-10 flex items-center justify-center rounded-full transition ' + (shuffle ? 'text-[#1ed760]' : 'text-[#98a49d] hover:text-white')}
      >
        <IconShuffle />
      </button>
      <button
        type="button"
        onClick={onPrev}
        aria-label="Previous track"
        className="w-10 h-10 flex items-center justify-center rounded-full text-white hover:bg-white/[0.08]"
      >
        <IconPrev className="w-5 h-5" />
      </button>
      <button
        type="button"
        onClick={onTogglePlay}
        aria-label={playing ? 'Pause' : 'Play'}
        className={compact ? 'w-10 h-10 rounded-full bg-[#1ed760] text-[#05140a] flex items-center justify-center hover:bg-[#2ce06b]' : 'play-btn'}
      >
        {playing ? <IconPause className={compact ? 'w-4 h-4' : 'w-6 h-6'} /> : <IconPlay className={compact ? 'w-4 h-4' : 'w-6 h-6'} />}
      </button>
      <button
        type="button"
        onClick={onNext}
        aria-label="Next track"
        className="w-10 h-10 flex items-center justify-center rounded-full text-white hover:bg-white/[0.08]"
      >
        <IconNext className="w-5 h-5" />
      </button>
      <button
        type="button"
        onClick={onToggleRepeat}
        aria-label="Repeat"
        className={'w-10 h-10 flex items-center justify-center rounded-full transition ' + (repeat ? 'text-[#1ed760]' : 'text-[#98a49d] hover:text-white')}
      >
        <IconRepeat />
      </button>
    </div>
  );
}

export function MiniPlayer({ current, playing, isLiked, currentTime = 0, duration = 0, onOpen, onToggleLike, onTogglePlay, onNext }) {
  if (!current) return null;
  return (
    <div
      role="button"
      tabIndex={0}
      className="mini-player md:hidden overflow-hidden"
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(); }}
    >
      <img src={current.image} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0 bg-[#18201b]" />
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-semibold text-[#eef3f0] truncate">{current.title}</p>
        <p className="text-[11px] text-[#98a49d] truncate">{current.artist}</p>
      </div>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onToggleLike(); }}
        aria-label="Like"
        className={'w-10 h-10 flex items-center justify-center ' + (isLiked ? 'text-[#1ed760]' : 'text-[#98a49d]')}
      >
        <IconHeart filled={isLiked} />
      </button>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onTogglePlay(); }}
        aria-label={playing ? 'Pause' : 'Play'}
        className="w-10 h-10 rounded-full bg-[#1ed760] text-[#05140a] flex items-center justify-center shrink-0"
      >
        {playing ? <IconPause className="w-4 h-4" /> : <IconPlay className="w-4 h-4" />}
      </button>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onNext(); }}
        aria-label="Next"
        className="w-9 h-10 flex items-center justify-center text-white"
      >
        <IconNext className="w-4 h-4" />
      </button>
      <div className="absolute left-0 right-0 bottom-0 h-[2.5px] bg-white/10 pointer-events-none">
        <div className="h-full bg-[#1ed760] transition-[width] duration-150" style={{ width: pct(currentTime, duration) }} />
      </div>
    </div>
  );
}

export function DesktopPlayerBar({
  current,
  playing,
  isLiked,
  currentTime,
  duration,
  shuffle,
  repeat,
  volume,
  muted,
  queueOpen,
  onOpenPlayer,
  onOpenLyrics,
  onToggleLike,
  onTogglePlay,
  onPrev,
  onNext,
  onToggleShuffle,
  onToggleRepeat,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleQueue,
}) {
  if (!current) return null;
  return (
    <footer className="hidden md:grid grid-cols-12 items-center fixed bottom-0 left-0 right-0 z-30 h-20 bg-[#0b0e0c]/95 backdrop-blur-2xl border-t border-white/[0.08] px-4 lg:px-6 gap-3">
      <div
        role="button"
        tabIndex={0}
        onClick={onOpenPlayer}
        onKeyDown={(e) => { if (e.key === 'Enter') onOpenPlayer(); }}
        className="col-span-4 lg:col-span-3 flex items-center gap-3 min-w-0 cursor-pointer"
      >
        <img src={current.image} alt="" className="w-12 h-12 rounded-lg object-cover shrink-0 bg-[#18201b]" />
        <div className="min-w-0">
          <p className="text-[14px] font-medium truncate hover:underline">{current.title}</p>
          <p className="text-[12px] text-[#98a49d] truncate">{current.artist}</p>
        </div>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onToggleLike(); }}
          aria-label="Like"
          className={'p-2 shrink-0 ' + (isLiked ? 'text-[#1ed760]' : 'text-[#6c7771] hover:text-white')}
        >
          <IconHeart filled={isLiked} />
        </button>
      </div>

      <div className="col-span-5 lg:col-span-6 flex flex-col items-center gap-1">
        <PlaybackControls
          playing={playing}
          shuffle={shuffle}
          repeat={repeat}
          onTogglePlay={onTogglePlay}
          onPrev={onPrev}
          onNext={onNext}
          onToggleShuffle={onToggleShuffle}
          onToggleRepeat={onToggleRepeat}
          compact
        />
        <div className="w-full max-w-lg flex items-center gap-2 text-[11px] text-[#98a49d] tabular-nums">
          <span className="w-9 text-right">{fmtTime(currentTime)}</span>
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={currentTime}
            style={{ '--progress': pct(currentTime, duration) }}
            onChange={(e) => onSeek(parseFloat(e.target.value))}
            aria-label="Seek"
            className="vibez-range flex-1"
          />
          <span className="w-9">{fmtTime(duration)}</span>
        </div>
      </div>

      <div className="col-span-3 flex items-center justify-end gap-2">
        <button type="button" onClick={onOpenLyrics} title="Lyrics & Sing Mic" className="p-2 rounded-lg text-[#98a49d] hover:text-white">
          <IconLyrics />
        </button>
        <button
          type="button"
          onClick={onToggleQueue}
          title="Up Next Queue"
          className={'p-2 rounded-lg ' + (queueOpen ? 'text-[#1ed760]' : 'text-[#98a49d] hover:text-white')}
        >
          <IconQueue />
        </button>
        <button type="button" onClick={onToggleMute} aria-label="Mute" className="p-2 text-[#98a49d] hover:text-white">
          <IconVolume muted={muted || volume === 0} />
        </button>
        <input
          type="range"
          min={0.05}
          max={1}
          step={0.01}
          value={muted ? 0 : volume}
          style={{ '--progress': pct(muted ? 0 : volume, 1) }}
          onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
          aria-label="Volume"
          className="vibez-range w-20 lg:w-24"
        />
      </div>
    </footer>
  );
}

export function NowPlayingModal({
  current,
  playing,
  isLiked,
  currentTime,
  duration,
  shuffle,
  repeat,
  volume,
  muted,
  nativeAndroid,
  playerTab,
  setPlayerTab,
  lyrics,
  lyricsLoading,
  activeLyricIdx,
  singing,
  micLevel,
  micError,
  queue,
  likedMap,
  onClose,
  onToggleLike,
  onTogglePlay,
  onPrev,
  onNext,
  onToggleShuffle,
  onToggleRepeat,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onSingMicTap,
  onPlayQueueTrack,
  onMoveQueueTrack,
  onRefreshQueueVibe,
  onLikeTrack,
  onContextMenuTrack,
}) {
  const activeLyricRef = useRef(null);
  const [dragIdx, setDragIdx] = useState(null);

  useEffect(() => {
    if (activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIdx, playerTab]);

  if (!current) return null;

  const rightTab = playerTab === 'queue' ? 'queue' : 'lyrics';

  return (
    <div className="player">
      <div className="player-ambient" style={{ backgroundImage: `url(${current.image})` }} />
      <div className="player-scrim" />

      {/* Header (fixed height, never clipped) */}
      <div className="relative z-10 w-full max-w-5xl mx-auto flex items-center justify-between gap-2 pb-2 shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close player"
          className="w-10 h-10 rounded-full bg-white/[0.08] flex items-center justify-center hover:bg-white/[0.15] shrink-0"
        >
          <IconChevronDown />
        </button>

        <div className="text-center min-w-0 flex-1 px-2">
          <p className="text-[10px] uppercase tracking-widest text-[#98a49d]">Now playing</p>
          <p className="text-[13px] font-medium text-[#eef3f0] truncate">{current.album || 'VibeZ'}</p>
        </div>

        <button
          type="button"
          onClick={onToggleLike}
          aria-label={isLiked ? 'Unlike' : 'Like'}
          className={'w-10 h-10 rounded-full bg-white/[0.08] flex items-center justify-center shrink-0 ' + (isLiked ? 'text-[#1ed760]' : 'text-[#98a49d]')}
        >
          <IconHeart filled={isLiked} className="w-5 h-5" />
        </button>
      </div>

      {/* Main Body */}
      <div className="relative z-10 flex-1 min-h-0 w-full max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-5 items-center py-2 overflow-hidden">
        {/* LEFT COLUMN: Art + Controls */}
        <div
          className={
            'md:col-span-6 w-full flex flex-col items-center justify-center gap-3.5 ' +
            (playerTab !== 'cover' ? 'hidden md:flex' : 'flex')
          }
        >
          <img src={current.image} alt={current.title} className="player-art" />

          <div className="w-full max-w-sm text-center px-2">
            <h2 className="text-[19px] md:text-[22px] font-bold text-[#eef3f0] truncate">{current.title}</h2>
            <p className="text-[13px] md:text-[14px] text-[#98a49d] truncate mt-0.5">{current.artist}</p>
          </div>

          {lyrics.synced.length > 0 && (
            <button
              type="button"
              onClick={() => setPlayerTab('lyrics')}
              className="md:hidden text-[13px] font-medium text-[#eef3f0]/90 max-w-sm truncate px-3 py-1 rounded-lg bg-white/[0.05]"
            >
              {activeLyricIdx >= 0 ? lyrics.synced[activeLyricIdx].text : lyrics.synced[0].text}
            </button>
          )}

          <div className="controls-glass w-full max-w-sm space-y-3">
            <div className="space-y-1.5">
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={0.1}
                value={currentTime}
                style={{ '--progress': pct(currentTime, duration) }}
                onChange={(e) => onSeek(parseFloat(e.target.value))}
                aria-label="Seek track"
                className="vibez-range w-full"
              />
              <div className="flex justify-between text-[11px] text-[#98a49d] tabular-nums">
                <span>{fmtTime(currentTime)}</span>
                <span>-{fmtTime(Math.max(0, duration - currentTime))}</span>
              </div>
            </div>

            <PlaybackControls
              playing={playing}
              shuffle={shuffle}
              repeat={repeat}
              onTogglePlay={onTogglePlay}
              onPrev={onPrev}
              onNext={onNext}
              onToggleShuffle={onToggleShuffle}
              onToggleRepeat={onToggleRepeat}
            />

            {micError && (
              <p className="text-[12px] text-red-300 text-center bg-red-950/60 border border-red-500/30 rounded-lg px-2.5 py-1.5">
                {micError}
              </p>
            )}

            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={onSingMicTap}
                className={'h-9 px-3.5 rounded-lg text-[12px] font-semibold flex items-center gap-1.5 transition ' + (singing ? 'bg-[#1ed760] text-[#05140a]' : 'bg-white/[0.08] text-[#eef3f0] hover:bg-white/[0.14]')}
              >
                <IconMic className="w-3.5 h-3.5" /> {singing ? 'Stop Mic' : 'Sing Mic'}
              </button>
              <button
                type="button"
                onClick={() => setPlayerTab('lyrics')}
                className="md:hidden h-9 px-3.5 rounded-lg bg-white/[0.08] text-[12px] font-medium flex items-center gap-1.5 text-[#eef3f0]"
              >
                <IconLyrics className="w-3.5 h-3.5" /> Lyrics
              </button>
              <button
                type="button"
                onClick={() => setPlayerTab('queue')}
                className="md:hidden h-9 px-3.5 rounded-lg bg-white/[0.08] text-[12px] font-medium flex items-center gap-1.5 text-[#eef3f0]"
              >
                <IconQueue className="w-3.5 h-3.5" /> Queue
              </button>
            </div>

            {!nativeAndroid && (
              <div className="hidden md:flex items-center justify-center gap-2.5 pt-1">
                <button type="button" onClick={onToggleMute} aria-label="Mute" className="text-[#98a49d] hover:text-white">
                  <IconVolume muted={muted || volume === 0} />
                </button>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.01}
                  value={muted ? 0 : volume}
                  style={{ '--progress': pct(muted ? 0 : volume, 1) }}
                  onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                  aria-label="Volume"
                  className="vibez-range w-32"
                />
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Lyrics or Up Next Queue */}
        <div
          className={
            'md:col-span-6 h-full min-h-0 max-h-[76dvh] flex flex-col rounded-2xl bg-[#111513]/80 border border-white/[0.07] p-3.5 sm:p-4 overflow-hidden ' +
            (playerTab !== 'cover' ? 'flex' : 'hidden md:flex')
          }
        >
          <div className="flex items-center justify-between gap-2 pb-3 mb-2 border-b border-white/[0.07] shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPlayerTab('lyrics')}
                className={'h-8 px-3 rounded-lg text-[12px] font-semibold transition ' + (rightTab === 'lyrics' ? 'bg-[#1ed760] text-[#05140a]' : 'bg-white/[0.06] text-[#98a49d] hover:text-white')}
              >
                Lyrics
              </button>
              <button
                type="button"
                onClick={() => setPlayerTab('queue')}
                className={'h-8 px-3 rounded-lg text-[12px] font-semibold transition ' + (rightTab === 'queue' ? 'bg-[#1ed760] text-[#05140a]' : 'bg-white/[0.06] text-[#98a49d] hover:text-white')}
              >
                Up Next ({queue.length})
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              {rightTab === 'queue' && onRefreshQueueVibe && (
                <button
                  type="button"
                  onClick={onRefreshQueueVibe}
                  className="h-8 px-2.5 rounded-lg bg-[#1ed760]/14 text-[#1ed760] text-[11px] font-semibold hover:bg-[#1ed760]/22"
                >
                  Tune vibe
                </button>
              )}
              <button
                type="button"
                onClick={() => setPlayerTab('cover')}
                className="md:hidden h-8 px-3 rounded-lg bg-white/[0.08] text-[12px] font-medium text-[#eef3f0]"
              >
                Player
              </button>
            </div>
          </div>

          {rightTab === 'lyrics' ? (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {singing && (
                <div className="mb-3 p-3 rounded-xl bg-[#0b100d] border border-[#1ed760]/35 space-y-1.5 shrink-0">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-semibold text-[#1ed760] flex items-center gap-1.5">
                      <IconMic className="w-3.5 h-3.5" /> Mic Live
                    </span>
                    <button type="button" onClick={onSingMicTap} className="text-[11px] text-[#98a49d] hover:text-white">
                      Stop
                    </button>
                  </div>
                  <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
                    <div className="h-full bg-[#1ed760] transition-all duration-75" style={{ width: `${Math.max(4, micLevel)}%` }} />
                  </div>
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-y-auto px-1 py-2 space-y-3.5">
                {lyricsLoading && <p className="text-sm text-[#98a49d]">Loading synced lyrics...</p>}
                {!lyricsLoading && lyrics.synced.length > 0 && lyrics.synced.map((line, idx) => (
                  <p
                    key={idx}
                    ref={idx === activeLyricIdx ? activeLyricRef : null}
                    onClick={() => onSeek(line.time)}
                    className={
                      'cursor-pointer transition-colors leading-snug ' +
                      (idx === activeLyricIdx
                        ? 'text-[20px] md:text-[22px] font-bold text-white'
                        : 'text-[15px] md:text-[16px] font-medium text-white/40 hover:text-white/75')
                    }
                  >
                    {line.text}
                  </p>
                ))}
                {!lyricsLoading && lyrics.synced.length === 0 && lyrics.plain && (
                  <pre className="whitespace-pre-wrap font-sans text-[15px] text-[#eef3f0] leading-relaxed">{lyrics.plain}</pre>
                )}
                {!lyricsLoading && lyrics.synced.length === 0 && !lyrics.plain && (
                  <p className="text-sm text-[#98a49d] py-8">No lyrics available for this track.</p>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto song-stack pr-1">
              {queue.length === 0 ? (
                <p className="text-sm text-[#98a49d] py-8">Queue is empty.</p>
              ) : (
                queue.map((s, idx) => (
                  <SongRow
                    key={s.id}
                    song={s}
                    isCurrent={current.id === s.id}
                    isLiked={Boolean(likedMap?.[s.id])}
                    queueBadge={current.id !== s.id ? (s._queueReason || '') : ''}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIdx !== null && dragIdx !== idx) onMoveQueueTrack?.(dragIdx, idx);
                      setDragIdx(null);
                    }}
                    reorderControls={
                      <div className="flex flex-col items-center justify-center shrink-0 -ml-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onMoveQueueTrack?.(idx, idx - 1)}
                          aria-label="Move up"
                          className="w-6 h-5 text-[10px] text-[#98a49d] hover:text-[#1ed760] flex items-center justify-center"
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          disabled={idx === queue.length - 1}
                          onClick={() => onMoveQueueTrack?.(idx, idx + 1)}
                          aria-label="Move down"
                          className="w-6 h-5 text-[10px] text-[#98a49d] hover:text-[#1ed760] flex items-center justify-center"
                        >
                          ▼
                        </button>
                      </div>
                    }
                    onPlay={() => onPlayQueueTrack(s)}
                    onToggleLike={(e) => onLikeTrack(s, e)}
                    onContextMenu={(e) => onContextMenuTrack(e, s, true)}
                  />
                ))
              )}
            </div>
          )}

          {/* Mobile compact controls */}
          <div className="md:hidden pt-3 mt-2 border-t border-white/[0.07] shrink-0 space-y-2">
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.1}
              value={currentTime}
              style={{ '--progress': pct(currentTime, duration) }}
              onChange={(e) => onSeek(parseFloat(e.target.value))}
              aria-label="Seek track"
              className="vibez-range w-full"
            />
            <PlaybackControls
              playing={playing}
              shuffle={shuffle}
              repeat={repeat}
              onTogglePlay={onTogglePlay}
              onPrev={onPrev}
              onNext={onNext}
              onToggleShuffle={onToggleShuffle}
              onToggleRepeat={onToggleRepeat}
              compact
            />
          </div>
        </div>
      </div>
    </div>
  );
}


