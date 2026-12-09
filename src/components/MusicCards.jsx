import React from 'react';
import { IconHeart, IconMore, IconPlay, IconSearch, IconClose } from './Icons.jsx';

export const fmtTime = (s = 0) => {
  if (!isFinite(s) || s < 0) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
};

export const SongRowSkeleton = () => (
  <div className="flex items-center gap-3 px-3 h-14">
    <div className="w-10 h-10 rounded-md shimmer shrink-0" />
    <div className="flex-1 space-y-1.5">
      <div className="h-3.5 w-3/5 rounded shimmer" />
      <div className="h-3 w-1/3 rounded shimmer" />
    </div>
    <div className="w-8 h-3 rounded shimmer" />
  </div>
);

export const CardGridSkeleton = ({ count = 5 }) => (
  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="p-3 rounded-xl bg-[#141916] border border-white/[0.06] space-y-2.5">
        <div className="w-full aspect-square rounded-lg shimmer" />
        <div className="h-3.5 w-4/5 rounded shimmer" />
        <div className="h-3 w-1/2 rounded shimmer" />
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
        'song-row group flex items-center gap-2.5 px-2.5 sm:px-3 min-h-[56px] py-1.5 rounded-lg cursor-pointer transition border ' +
        (isCurrent
          ? 'bg-[#1ed760]/12 border-[#1ed760]/35'
          : 'bg-[#121614]/85 border-white/[0.04] hover:bg-[#1b221e]')
      }
    >
      {reorderControls}
      <img
        src={song.image}
        alt={song.title}
        loading="lazy"
        className="w-10 h-10 rounded-md object-cover shrink-0 bg-[#18201b]"
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <p className={'song-title-unwrap text-[14px] font-medium truncate ' + (isCurrent ? 'text-[#1ed760]' : 'text-[#eef3f0]')}>
            {song.title}
          </p>
          {queueBadge && (
            <span className={'text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0 ' + (queueBadge === 'Explore' ? 'bg-amber-400/15 text-amber-300' : 'bg-white/[0.07] text-[#98a49d]')}>
              {queueBadge}
            </span>
          )}
        </div>
        <p className="text-[12px] text-[#98a49d] truncate">{song.artist}</p>
      </div>
      <button
        type="button"
        onClick={onToggleLike}
        aria-label={isLiked ? 'Remove from Liked Songs' : 'Like song'}
        className={'w-9 h-9 flex items-center justify-center rounded-md transition shrink-0 ' + (isLiked ? 'text-[#1ed760]' : 'text-[#6c7771] hover:text-white')}
      >
        <IconHeart filled={isLiked} />
      </button>
      <span className="hidden sm:inline text-[12px] text-[#6c7771] w-10 text-right tabular-nums shrink-0">
        {fmtTime(song.duration)}
      </span>
      <button
        type="button"
        onClick={onContextMenu}
        aria-label="Track options"
        className="w-9 h-9 flex items-center justify-center rounded-md text-[#98a49d] hover:text-white hover:bg-white/[0.06] shrink-0"
      >
        <IconMore />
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
      className="group p-2.5 sm:p-3 rounded-xl bg-[#141916] hover:bg-[#1b221e] border border-white/[0.06] cursor-pointer transition flex flex-col"
    >
      <div className="relative w-full aspect-square mb-2.5 overflow-hidden rounded-lg bg-[#18201b]">
        <img src={image} alt={title} loading="lazy" className="w-full h-full object-cover" />
        <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute right-2 bottom-2 w-9 h-9 rounded-full bg-[#1ed760] text-[#05140a] flex items-center justify-center shadow-lg">
          <IconPlay className="w-4 h-4" />
        </span>
      </div>
      <p className="text-[13px] sm:text-[14px] font-semibold text-[#eef3f0] truncate">{title}</p>
      <p className="text-[12px] text-[#98a49d] truncate mt-0.5">{subtitle}</p>
      {(meta || badge) && (
        <div className="flex items-center justify-between gap-2 mt-1.5">
          {meta && <span className="text-[11px] text-[#6c7771] truncate">{meta}</span>}
          {badge && (
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white/[0.08] text-[#eef3f0] shrink-0">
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
      className="group p-3 rounded-xl bg-[#141916] hover:bg-[#1b221e] border border-white/[0.06] cursor-pointer transition text-center"
    >
      <img
        src={artist.image}
        alt={artist.name}
        loading="lazy"
        className="w-full aspect-square rounded-full object-cover mb-2.5 bg-[#18201b]"
      />
      <p className="text-[14px] font-semibold text-[#eef3f0] truncate">{artist.name}</p>
      <p className="text-[12px] text-[#98a49d] mt-0.5">Artist</p>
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
      className="relative overflow-hidden h-24 rounded-xl p-3.5 text-left bg-[#141916] hover:bg-[#1b221e] border border-white/[0.07] hover:border-[#1ed760]/40 transition flex items-start justify-between"
    >
      <span className="text-[14px] font-semibold text-[#eef3f0] relative z-10 pr-12">{genre.name}</span>
      {image && (
        <img
          src={image}
          alt=""
          loading="lazy"
          className="w-14 h-14 rounded-lg object-cover absolute right-2.5 bottom-2.5 opacity-85 border border-white/10"
        />
      )}
    </button>
  );
});

export function SearchInput({ inputRef, value, onChange, onSubmit, onClear }) {
  return (
    <div className="relative flex items-center gap-2 w-full">
      <IconSearch className="w-4 h-4 text-[#98a49d] absolute left-3.5 pointer-events-none" />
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
          className="w-10 h-10 rounded-lg bg-[#141916] border border-white/[0.08] flex items-center justify-center text-[#98a49d] hover:text-white shrink-0"
        >
          <IconClose />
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
      className="fixed z-[90] w-56 bg-[#141b17] border border-white/15 rounded-xl shadow-2xl py-1.5 text-[13px] text-[#eef3f0]"
    >
      <button type="button" onClick={onPlayNext} className="w-full text-left px-3.5 py-2.5 hover:bg-white/[0.08]">Play next</button>
      {menu.inQueue && (
        <>
          <button type="button" onClick={onMoveTop} className="w-full text-left px-3.5 py-2.5 hover:bg-white/[0.08]">Move to top of queue</button>
          <button type="button" onClick={onRemoveFromQueue} className="w-full text-left px-3.5 py-2.5 text-red-300 hover:bg-white/[0.08]">Remove from queue</button>
        </>
      )}
      <button type="button" onClick={onAddPlaylist} className="w-full text-left px-3.5 py-2.5 hover:bg-white/[0.08]">Add to playlist</button>
      <button type="button" onClick={onGoAlbum} className="w-full text-left px-3.5 py-2.5 hover:bg-white/[0.08]">Go to album</button>
      <div className="my-1 border-t border-white/[0.08]" />
      <button type="button" onClick={onNotInterested} className="w-full text-left px-3.5 py-2.5 text-[#98a49d] hover:bg-white/[0.08]">Not interested</button>
      <button type="button" onClick={onPlayLess} className="w-full text-left px-3.5 py-2.5 text-[#98a49d] hover:bg-white/[0.08]">Play less of this artist</button>
    </div>
  );
}

