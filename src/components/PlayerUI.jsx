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
    <div className={'flex items-center justify-center ' + (compact ? 'gap-2.5' : 'gap-4')}>
      <button
        type="button"
        onClick={onToggleShuffle}
        aria-label="Shuffle"
        className={'mode-btn ' + (shuffle ? 'text-[#1ed760]' : 'text-[#f2f5f3]/60 hover:text-white')}
      >
        <IconShuffle className="w-5 h-5" />
      </button>
      <button
        type="button"
        onClick={onPrev}
        aria-label="Previous track"
        className={compact ? 'pressable w-12 h-12 rounded-[20px] flex items-center justify-center text-white hover:bg-white/[0.08]' : 'skip-btn'}
      >
        <IconPrev className={compact ? 'w-5 h-5' : 'w-6 h-6'} />
      </button>
      <button
        type="button"
        onClick={onTogglePlay}
        aria-label={playing ? 'Pause' : 'Play'}
        className={compact ? 'pressable w-12 h-12 rounded-full bg-[#1ed760] text-[#05140a] flex items-center justify-center hover:bg-[#2be06c] shadow-lg' : 'play-btn'}
      >
        {playing ? <IconPause className={compact ? 'w-5 h-5' : 'w-8 h-8'} /> : <IconPlay className={compact ? 'w-5 h-5' : 'w-8 h-8'} />}
      </button>
      <button
        type="button"
        onClick={onNext}
        aria-label="Next track"
        className={compact ? 'pressable w-12 h-12 rounded-[20px] flex items-center justify-center text-white hover:bg-white/[0.08]' : 'skip-btn'}
      >
        <IconNext className={compact ? 'w-5 h-5' : 'w-6 h-6'} />
      </button>
      <button
        type="button"
        onClick={onToggleRepeat}
        aria-label="Repeat"
        className={'mode-btn ' + (repeat ? 'text-[#1ed760]' : 'text-[#f2f5f3]/60 hover:text-white')}
      >
        <IconRepeat className="w-5 h-5" />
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
      className="mini-player pressable md:hidden overflow-hidden"
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(); }}
    >
      <img src={current.image} alt="" className="mini-art w-12 h-12 rounded-[14px] object-cover shrink-0 bg-white/[0.06]" />
      <div className="flex-1 min-w-0">
        <p className="mini-kicker">NOW PLAYING</p>
        <p className="text-[16px] font-semibold leading-[1.3] text-[#f2f5f3] truncate">{current.title}</p>
        <p className="text-[13px] leading-[1.3] text-[#f2f5f3]/60 truncate">{current.artist}</p>
      </div>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onToggleLike(); }}
        aria-label="Like"
        className={'pressable w-12 h-12 rounded-[20px] flex items-center justify-center shrink-0 ' + (isLiked ? 'text-[#1ed760]' : 'text-[#f2f5f3]/60')}
      >
        <IconHeart filled={isLiked} className="w-5 h-5" />
      </button>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onTogglePlay(); }}
        aria-label={playing ? 'Pause' : 'Play'}
        className="pressable w-12 h-12 rounded-full bg-[#1ed760] text-[#05140a] flex items-center justify-center shrink-0 shadow-md"
      >
        {playing ? <IconPause className="w-5 h-5" /> : <IconPlay className="w-5 h-5" />}
      </button>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onNext(); }}
        aria-label="Next"
        className="pressable w-12 h-12 rounded-[20px] flex items-center justify-center text-white shrink-0"
      >
        <IconNext className="w-5 h-5" />
      </button>
      <div className="absolute left-0 right-0 bottom-0 h-[3px] bg-white/10 pointer-events-none">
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
    <footer className="hidden md:grid grid-cols-12 items-center fixed bottom-0 left-0 right-0 z-30 h-[88px] glass-sheet px-5 lg:px-7 gap-4">
      <div
        role="button"
        tabIndex={0}
        onClick={onOpenPlayer}
        onKeyDown={(e) => { if (e.key === 'Enter') onOpenPlayer(); }}
        className="col-span-4 lg:col-span-3 flex items-center gap-3.5 min-w-0 cursor-pointer"
      >
        <img src={current.image} alt="" className="w-14 h-14 rounded-[16px] object-cover shrink-0 bg-white/[0.06]" />
        <div className="min-w-0">
          <p className="text-[16px] font-semibold leading-[1.3] truncate hover:underline">{current.title}</p>
          <p className="text-[14px] leading-[1.3] text-[#f2f5f3]/60 truncate">{current.artist}</p>
        </div>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onToggleLike(); }}
          aria-label="Like"
          className={'pressable w-12 h-12 rounded-[20px] flex items-center justify-center shrink-0 ' + (isLiked ? 'text-[#1ed760]' : 'text-[#f2f5f3]/55 hover:text-white')}
        >
          <IconHeart filled={isLiked} className="w-5 h-5" />
        </button>
      </div>

      <div className="col-span-5 lg:col-span-6 flex flex-col items-center gap-1.5">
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
        <div className="w-full max-w-lg flex items-center gap-3 text-[12px] text-[#f2f5f3]/60 tabular-nums">
          <span className="w-10 text-right">{fmtTime(currentTime)}</span>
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
          <span className="w-10">{fmtTime(duration)}</span>
        </div>
      </div>

      <div className="col-span-3 flex items-center justify-end gap-1.5">
        <button type="button" onClick={onOpenLyrics} title="Lyrics & Sing Mic" className="pressable w-12 h-12 rounded-[20px] flex items-center justify-center text-[#f2f5f3]/60 hover:text-white">
          <IconLyrics className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={onToggleQueue}
          title="Up Next Queue"
          className={'pressable w-12 h-12 rounded-[20px] flex items-center justify-center ' + (queueOpen ? 'text-[#1ed760]' : 'text-[#f2f5f3]/60 hover:text-white')}
        >
          <IconQueue className="w-5 h-5" />
        </button>
        <button type="button" onClick={onToggleMute} aria-label="Mute" className="pressable w-12 h-12 rounded-[20px] flex items-center justify-center text-[#f2f5f3]/60 hover:text-white">
          <IconVolume muted={muted || volume === 0} className="w-5 h-5" />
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
          className="vibez-range w-24"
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

      {/* Header with 48px touch targets */}
      <div className="relative z-10 w-full max-w-5xl mx-auto flex items-center justify-between gap-2 pb-2 shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close player"
          className="pressable surface-btn w-12 h-12 rounded-full flex items-center justify-center"
        >
          <IconChevronDown className="w-6 h-6" />
        </button>

        <div className="text-center min-w-0 flex-1 px-2">
          <p className="text-[11px] uppercase tracking-widest text-[#f2f5f3]/60">Now playing</p>
          <p className="text-[14px] font-semibold leading-[1.3] text-[#f2f5f3] truncate">{current.album || 'VibeZ'}</p>
        </div>

        <button
          type="button"
          onClick={onToggleLike}
          aria-label={isLiked ? 'Unlike' : 'Like'}
          className={'pressable surface-btn w-12 h-12 rounded-full flex items-center justify-center ' + (isLiked ? 'text-[#1ed760]' : 'text-[#f2f5f3]/70')}
        >
          <IconHeart filled={isLiked} className="w-5 h-5" />
        </button>
      </div>

      {/* Main Body */}
      <div className="relative z-10 flex-1 min-h-0 w-full max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-6 items-center py-2 overflow-hidden">
        {/* LEFT COLUMN */}
        <div
          className={
            'md:col-span-6 w-full flex flex-col items-center justify-center gap-4 ' +
            (playerTab !== 'cover' ? 'hidden md:flex' : 'flex')
          }
        >
          <img src={current.image} alt={current.title} className="player-art" />

          <div className="w-full max-w-sm text-center px-2">
            <h2 className="text-[22px] md:text-[24px] font-bold leading-[1.3] text-[#f2f5f3] truncate">{current.title}</h2>
            <p className="text-[15px] leading-[1.3] text-[#f2f5f3]/60 truncate mt-1">{current.artist}</p>
          </div>

          {lyrics.synced.length > 0 && (
            <button
              type="button"
              onClick={() => setPlayerTab('lyrics')}
              className="pressable md:hidden text-[14px] font-medium text-[#f2f5f3]/85 max-w-sm truncate px-4 min-h-[48px] rounded-full surface-tile"
            >
              {activeLyricIdx >= 0 ? lyrics.synced[activeLyricIdx].text : lyrics.synced[0].text}
            </button>
          )}

          <div className="controls-glass w-full max-w-md space-y-4">
            <div className="space-y-2">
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
              <div className="flex justify-between text-[12px] text-[#f2f5f3]/60 tabular-nums">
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
              <p className="text-[13px] text-red-300 text-center bg-red-950/60 rounded-[16px] px-3 py-2">
                {micError}
              </p>
            )}

            <div className="flex items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onSingMicTap}
                className={'pressable min-h-[48px] px-5 rounded-[20px] text-[14px] font-semibold flex items-center gap-2 ' + (singing ? 'bg-[#1ed760] text-[#05140a]' : 'surface-btn text-[#f2f5f3]')}
              >
                <IconMic className="w-4 h-4" /> {singing ? 'Stop Mic' : 'Sing Mic'}
              </button>
              <button
                type="button"
                onClick={() => setPlayerTab('lyrics')}
                className="pressable md:hidden min-h-[48px] px-4 rounded-[20px] surface-btn text-[14px] font-semibold flex items-center gap-2 text-[#f2f5f3]"
              >
                <IconLyrics className="w-4 h-4" /> Lyrics
              </button>
              <button
                type="button"
                onClick={() => setPlayerTab('queue')}
                className="pressable md:hidden min-h-[48px] px-4 rounded-[20px] surface-btn text-[14px] font-semibold flex items-center gap-2 text-[#f2f5f3]"
              >
                <IconQueue className="w-4 h-4" /> Queue
              </button>
            </div>

            {!nativeAndroid && (
              <div className="hidden md:flex items-center justify-center gap-3 pt-1">
                <button type="button" onClick={onToggleMute} aria-label="Mute" className="pressable w-12 h-12 rounded-[20px] flex items-center justify-center text-[#f2f5f3]/60 hover:text-white">
                  <IconVolume muted={muted || volume === 0} className="w-5 h-5" />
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
                  className="vibez-range w-36"
                />
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Glass Sheet for Lyrics & Up Next Queue */}
        <div
          className={
            'md:col-span-6 h-full min-h-0 max-h-[78dvh] flex flex-col rounded-[28px] glass-sheet p-4 sm:p-5 overflow-hidden ' +
            (playerTab !== 'cover' ? 'flex' : 'hidden md:flex')
          }
        >
          <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-white/[0.08] shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPlayerTab('lyrics')}
                className={'pressable min-h-[48px] px-4 rounded-full text-[14px] font-semibold ' + (rightTab === 'lyrics' ? 'bg-[#1ed760] text-[#05140a]' : 'surface-tile text-[#f2f5f3]/70 hover:text-white')}
              >
                Lyrics
              </button>
              <button
                type="button"
                onClick={() => setPlayerTab('queue')}
                className={'pressable min-h-[48px] px-4 rounded-full text-[14px] font-semibold ' + (rightTab === 'queue' ? 'bg-[#1ed760] text-[#05140a]' : 'surface-tile text-[#f2f5f3]/70 hover:text-white')}
              >
                Up Next ({queue.length})
              </button>
            </div>
            <div className="flex items-center gap-2">
              {rightTab === 'queue' && onRefreshQueueVibe && (
                <button
                  type="button"
                  onClick={onRefreshQueueVibe}
                  className="pressable min-h-[48px] px-4 rounded-full surface-btn text-[#f2f5f3] text-[13px] font-semibold"
                >
                  Tune vibe
                </button>
              )}
              <button
                type="button"
                onClick={() => setPlayerTab('cover')}
                className="pressable md:hidden min-h-[48px] px-4 rounded-full surface-btn text-[14px] font-semibold text-[#f2f5f3]"
              >
                Player
              </button>
            </div>
          </div>

          {rightTab === 'lyrics' ? (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {singing && (
                <div className="mb-3 p-4 rounded-[20px] surface-tile space-y-2 shrink-0">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="font-semibold text-[#1ed760] flex items-center gap-2">
                      <IconMic className="w-4 h-4" /> Mic Live
                    </span>
                    <button type="button" onClick={onSingMicTap} className="pressable px-3 py-1 rounded-full bg-white/[0.08] text-[12px] text-white">
                      Stop
                    </button>
                  </div>
                  <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
                    <div className="h-full bg-[#1ed760] transition-all duration-75" style={{ width: `${Math.max(4, micLevel)}%` }} />
                  </div>
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-y-auto px-1 py-2 space-y-4">
                {lyricsLoading && <p className="text-[15px] text-[#f2f5f3]/60">Loading synced lyrics...</p>}
                {!lyricsLoading && lyrics.synced.length > 0 && lyrics.synced.map((line, idx) => (
                  <p
                    key={idx}
                    ref={idx === activeLyricIdx ? activeLyricRef : null}
                    onClick={() => onSeek(line.time)}
                    className={
                      'cursor-pointer transition-colors leading-[1.35] ' +
                      (idx === activeLyricIdx
                        ? 'text-[22px] md:text-[24px] font-bold text-white'
                        : 'text-[16px] md:text-[17px] font-semibold text-white/40 hover:text-white/75')
                    }
                  >
                    {line.text}
                  </p>
                ))}
                {!lyricsLoading && lyrics.synced.length === 0 && lyrics.plain && (
                  <pre className="whitespace-pre-wrap font-sans text-[16px] text-[#f2f5f3] leading-relaxed">{lyrics.plain}</pre>
                )}
                {!lyricsLoading && lyrics.synced.length === 0 && !lyrics.plain && (
                  <p className="text-[15px] text-[#f2f5f3]/60 py-8">No lyrics available for this track.</p>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto song-stack pr-1">
              {queue.length === 0 ? (
                <p className="text-[15px] text-[#f2f5f3]/60 py-8">Queue is empty.</p>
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
                          className="pressable w-8 h-7 text-[11px] text-[#f2f5f3]/60 hover:text-white flex items-center justify-center"
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          disabled={idx === queue.length - 1}
                          onClick={() => onMoveQueueTrack?.(idx, idx + 1)}
                          aria-label="Move down"
                          className="pressable w-8 h-7 text-[11px] text-[#f2f5f3]/60 hover:text-white flex items-center justify-center"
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
          <div className="md:hidden pt-3 mt-2 border-t border-white/[0.08] shrink-0 space-y-2.5">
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
