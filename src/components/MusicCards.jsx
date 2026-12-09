import React from 'react';
import { IconHeart, IconMore, IconPlay, IconSearch, IconClose } from './Icons.jsx';

export const fmtTime = (s = 0) => {
  if (!isFinite(s) || s < 0) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
};

export const SongRowSkeleton = () => (
  <div className="flex items-center gap-3 px-3.5 min-h-[68px] rounded-[24px] surface-tile">
    <div className="w-12 h-12 rounded-[14px] shimmer shrink-0" />
    <div className="flex-1 space-y-2">
      <div className="h-4 w-3/5 rounded-full shimmer" />
      <div className="h-3.5 w-1/3 rounded-full shimmer" />
    </div>
    <div className="w-9 h-3.5 rounded-full shimmer" />
  </div>
);

export const CardGridSkeleton = ({ count = 5 }) => (
  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="p-3.5 rounded-[24px] surface-card space-y-3">
        <div className="w-full aspect-square rounded-[18px] shimmer" />
        <div className="h-4 w-4/5 rounded-full shimmer" />
        <div className="h-3.5 w-1/2 rounded-full shimmer" />
      </div>
    ))}
  </div>
);

export const SongRow = React.memo(function SongRow({
  song,
  isCurrent,
  isLiked,
  onPlay,
  onToggleLike,
  onContextMenu,
  reorderControls = null,
  draggable = false,
  onDragStart,
  onDragOver,
  onDrop,
  queueBadge = '',
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onClick={onPlay}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPlay();
        }
      }}
      onContextMenu={onContextMenu}
      className={
        'song-row pressable group flex items-center gap-3 px-3 min-h-[68px] py-2 rounded-[24px] cursor-pointer ' +
        (isCurrent
          ? 'bg-[#1ed760]/16 shadow-[inset_0_1px_0_rgba(30,215,96,0.22),0_8px_24px_rgba(0,0,0,0.35)]'
          : 'surface-tile')
      }
    >
      {reorderControls}
      <img
        src={song.image}
        alt={song.title}
        loading="lazy"
        className="w-12 h-12 rounded-[14px] object-cover shrink-0 bg-white/[0.06]"
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <p className={'text-[17px] font-semibold leading-[1.3] truncate ' + (isCurrent ? 'text-[#1ed760]' : 'text-[#f2f5f3]')}>
            {song.title}
          </p>
          {queueBadge && (
            <span className="text-[11px] px-2 py-0.5 rounded-full font-semibold shrink-0 bg-white/[0.08] text-[#f2f5f3]/75">
              {queueBadge}
            </span>
          )}
        </div>
        <p className="text-[14px] leading-[1.3] text-[#f2f5f3]/60 truncate mt-0.5">{song.artist}</p>
      </div>
      <button
        type="button"
        onClick={onToggleLike}
        aria-label={isLiked ? 'Remove from Liked Songs' : 'Like song'}
        className={'pressable w-12 h-12 flex items-center justify-center rounded-[20px] shrink-0 ' + (isLiked ? 'text-[#1ed760]' : 'text-[#f2f5f3]/55 hover:text-white')}
      >
        <IconHeart filled={isLiked} className="w-5 h-5" />
      </button>
      <span className="hidden sm:inline text-[13px] text-[#f2f5f3]/50 w-10 text-right tabular-nums shrink-0">
        {fmtTime(song.duration)}
      </span>
      <button
        type="button"
        onClick={onContextMenu}
        aria-label="Track options"
        className="pressable w-12 h-12 flex items-center justify-center rounded-[20px] text-[#f2f5f3]/60 hover:text-white hover:bg-white/[0.08] shrink-0"
      >
        <IconMore className="w-5 h-5" />
      </button>
    </div>
  );
});

export const MediaCard = React.memo(function MediaCard({
  title,
  subtitle,
  meta,
  image,
  onClick,
  onContextMenu,
  badge,
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      onContextMenu={onContextMenu}
      className="pressable group p-3.5 rounded-[24px] surface-card cursor-pointer flex flex-col"
    >
      <div className="relative w-full aspect-square mb-3 overflow-hidden rounded-[18px] bg-white/[0.05]">
        <img src={image} alt={title} loading="lazy" className="w-full h-full object-cover" />
        <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute right-2.5 bottom-2.5 w-12 h-12 rounded-full bg-[#1ed760] text-[#05140a] flex items-center justify-center shadow-xl">
          <IconPlay className="w-5 h-5" />
        </span>
      </div>
      <p className="text-[17px] font-semibold leading-[1.3] text-[#f2f5f3] truncate">{title}</p>
      <p className="text-[14px] leading-[1.3] text-[#f2f5f3]/60 truncate mt-1">{subtitle}</p>
      {(meta || badge) && (
        <div className="flex items-center justify-between gap-2 mt-2">
          {meta && <span className="text-[12px] text-[#f2f5f3]/45 truncate">{meta}</span>}
          {badge && (
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/[0.08] text-[#f2f5f3]/80 shrink-0">
              {badge}
            </span>
          )}
        </div>
      )}
    </div>
  );
});

export const ArtistCard = React.memo(function ArtistCard({ artist, onClick }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      className="pressable group p-3.5 rounded-[24px] surface-card cursor-pointer text-center"
    >
      <img
        src={artist.image}
        alt={artist.name}
        loading="lazy"
        className="w-full aspect-square rounded-full object-cover mb-3 bg-white/[0.05]"
      />
      <p className="text-[17px] font-semibold leading-[1.3] text-[#f2f5f3] truncate">{artist.name}</p>
      <p className="text-[14px] leading-[1.3] text-[#f2f5f3]/60 mt-0.5">Artist</p>
    </div>
  );
});

export const PlaylistCard = React.memo(function PlaylistCard({ playlist, onClick }) {
  return (
    <MediaCard
      title={playlist.title}
      subtitle={playlist.isOfficial ? 'Official playlist' : 'Fan playlist'}
      meta={playlist.curator}
      badge={playlist.isOfficial ? 'Official' : 'Fan'}
      image={playlist.image}
      onClick={onClick}
    />
  );
});

export const GenreTile = React.memo(function GenreTile({ genre, image, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="pressable relative overflow-hidden h-28 rounded-[24px] p-4 text-left surface-card flex items-start justify-between"
    >
      <span className="text-[17px] font-semibold leading-[1.3] text-[#f2f5f3] relative z-10 pr-14">{genre.name}</span>
      {image && (
        <img
          src={image}
          alt=""
          loading="lazy"
          className="w-16 h-16 rounded-[16px] object-cover absolute right-3 bottom-3 opacity-90 shadow-lg"
        />
      )}
    </button>
  );
});

export function SearchInput({ inputRef, value, onChange, onSubmit, onClear }) {
  return (
    <div className="relative flex items-center gap-2.5 w-full">
      <IconSearch className="w-5 h-5 text-[#f2f5f3]/60 absolute left-4 pointer-events-none" />
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            onSubmit();
            e.currentTarget.blur();
          }
        }}
        placeholder="Search songs, artists, albums, playlists..."
        aria-label="Search music"
        className="search-input"
      />
      {value && (
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear search"
          className="pressable surface-btn w-12 h-12 flex items-center justify-center text-[#f2f5f3]/70 hover:text-white shrink-0"
        >
          <IconClose className="w-5 h-5" />
        </button>
      )}
    </div>
  );
}

export function ContextMenu({
  menu,
  onPlayNext,
  onMoveTop,
  onRemoveFromQueue,
  onAddPlaylist,
  onGoAlbum,
  onNotInterested,
  onPlayLess,
}) {
  if (!menu) return null;
  return (
    <div
      style={{ left: menu.x, top: menu.y }}
      onClick={(e) => e.stopPropagation()}
      className="fixed z-[90] w-60 glass-sheet rounded-[24px] p-2 text-[14px] font-medium text-[#f2f5f3]"
    >
      <button type="button" onClick={onPlayNext} className="pressable w-full min-h-[48px] text-left px-4 rounded-[16px] hover:bg-white/[0.08]">Play next</button>
      {menu.inQueue && (
        <>
          <button type="button" onClick={onMoveTop} className="pressable w-full min-h-[48px] text-left px-4 rounded-[16px] hover:bg-white/[0.08]">Move to top of queue</button>
          <button type="button" onClick={onRemoveFromQueue} className="pressable w-full min-h-[48px] text-left px-4 rounded-[16px] text-red-300 hover:bg-white/[0.08]">Remove from queue</button>
        </>
      )}
      <button type="button" onClick={onAddPlaylist} className="pressable w-full min-h-[48px] text-left px-4 rounded-[16px] hover:bg-white/[0.08]">Add to playlist</button>
      <button type="button" onClick={onGoAlbum} className="pressable w-full min-h-[48px] text-left px-4 rounded-[16px] hover:bg-white/[0.08]">Go to album</button>
      <div className="my-1.5 h-px bg-white/[0.08]" />
      <button type="button" onClick={onNotInterested} className="pressable w-full min-h-[48px] text-left px-4 rounded-[16px] text-[#f2f5f3]/60 hover:bg-white/[0.08]">Not interested</button>
      <button type="button" onClick={onPlayLess} className="pressable w-full min-h-[48px] text-left px-4 rounded-[16px] text-[#f2f5f3]/60 hover:bg-white/[0.08]">Play less of this artist</button>
    </div>
  );
}