import React, { useEffect, useRef, useState, useMemo } from 'react';
import { apiMusic, isNativeApp } from './api.js';
import { loadBrain, recordPlay, recordInteraction, toggleLikeSong, getSmartProfile } from './brain.js';
import { fetchLyrics } from './lyrics.js';

const GENRES = [
  { name: 'Bollywood', query: 'Bollywood top hits', bg: 'from-red-700 to-rose-950' },
  { name: 'Hip-Hop / Rap', query: 'Hip Hop Rap hits', bg: 'from-violet-600 to-indigo-950' },
  { name: 'Punjabi', query: 'Punjabi trending hits', bg: 'from-amber-600 to-orange-950' },
  { name: 'Pop', query: 'English Pop hits', bg: 'from-pink-600 to-fuchsia-950' },
  { name: 'Lo-Fi & Chill', query: 'Lofi chill beats', bg: 'from-teal-600 to-emerald-950' },
  { name: 'Workout', query: 'Workout gym motivation songs', bg: 'from-orange-600 to-red-950' },
  { name: 'Romantic', query: 'Romantic hindi love songs', bg: 'from-rose-500 to-pink-950' },
  { name: 'Electronic', query: 'EDM electronic dance', bg: 'from-blue-600 to-indigo-950' },
  { name: 'Tamil', query: 'Tamil top hits', bg: 'from-emerald-600 to-green-950' },
  { name: 'Telugu', query: 'Telugu top hits', bg: 'from-yellow-600 to-amber-950' },
  { name: 'Retro 90s', query: '90s Bollywood evergreen', bg: 'from-cyan-700 to-slate-950' },
  { name: 'Devotional', query: 'Devotional bhakti songs', bg: 'from-amber-700 to-yellow-950' }
];

const fmt = (s = 0) => {
  if (!isFinite(s) || s < 0) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return m + ':' + String(sec).padStart(2, '0');
};

export default function App() {
  const [tab, setTab] = useState('home'); // home | explore | library | liked
  const [query, setQuery] = useState('');
  const [trending, setTrending] = useState([]);
  const [searchResults, setSearchResults] = useState([]);
  const [activeGenre, setActiveGenre] = useState('');
  const [genreSongs, setGenreSongs] = useState([]);
  const [aiPicks, setAiPicks] = useState([]);
  const [loading, setLoading] = useState(false);

  const [brain, setBrain] = useState(() => loadBrain());
  const profile = useMemo(() => getSmartProfile(brain), [brain]);

  // Playback & Queue
  const [queue, setQueue] = useState([]);
  const [current, setCurrent] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);

  // Volume Lock (fixes friend's bug where changing track resets volume to 0)
  const [volume, setVolume] = useState(() => {
    const saved = parseFloat(localStorage.getItem('vibez_volume'));
    return isFinite(saved) && saved > 0 ? Math.min(1, Math.max(0.1, saved)) : 1;
  });
  const [muted, setMuted] = useState(false);
  const volumeRef = useRef(volume);
  const mutedRef = useRef(muted);

  // Fullscreen Now Playing & Synced Lyrics + Mic Mode
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [lyricsMode, setLyricsMode] = useState(false); // Mic toggle: full karaoke vs single line
  const [lyrics, setLyrics] = useState({ synced: [], plain: '' });
  const [lyricsLoading, setLyricsLoading] = useState(false);

  const audioRef = useRef(null);
  const activeLyricRef = useRef(null);
  const prevTrackRef = useRef({ song: null, time: 0, dur: 0 });

  useEffect(() => {
    volumeRef.current = volume;
    localStorage.setItem('vibez_volume', String(volume));
    if (audioRef.current && !mutedRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  useEffect(() => {
    mutedRef.current = muted;
    if (audioRef.current) {
      audioRef.current.muted = muted;
      audioRef.current.volume = muted ? 0 : volumeRef.current;
    }
  }, [muted]);

  // Initial Load: Trending + Smart Pattern-Based Recommendations
  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const res = await apiMusic('trending', { lang: 'hindi' });
        if (alive && res?.songs?.length) setTrending(res.songs);

        // Serve smart recommendations based on learned habits
        const seedQuery = profile.topArtist || profile.topGenre;
        if (seedQuery) {
          const rec = await apiMusic('search', { q: seedQuery });
          if (alive && rec?.songs?.length) setAiPicks(rec.songs.slice(0, 10));
        }
      } catch {}
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  // Fetch synced lyrics whenever current track changes
  useEffect(() => {
    if (!current) return;
    let alive = true;
    setLyrics({ synced: [], plain: '' });
    setLyricsLoading(true);
    fetchLyrics(current).then((res) => {
      if (alive) {
        setLyrics(res);
        setLyricsLoading(false);
      }
    });
    return () => { alive = false; };
  }, [current?.id]);

  // Active synced lyric index
  const activeLyricIdx = useMemo(() => {
    if (!lyrics.synced.length) return -1;
    for (let i = lyrics.synced.length - 1; i >= 0; i--) {
      if (currentTime >= lyrics.synced[i].time) return i;
    }
    return -1;
  }, [lyrics.synced, currentTime]);

  useEffect(() => {
    if (lyricsMode && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIdx, lyricsMode]);

  const enforceAudioVolume = () => {
    const a = audioRef.current;
    if (!a) return;
    a.muted = mutedRef.current;
    a.volume = mutedRef.current ? 0 : Math.max(0.05, volumeRef.current || 1);
  };

  const playSong = (song, list = null, genre = '') => {
    if (!song?.streamUrl) return;

    // Record skip/completion on previous song before switching
    if (prevTrackRef.current.song && prevTrackRef.current.song.id !== song.id) {
      recordInteraction(
        prevTrackRef.current.song,
        prevTrackRef.current.time,
        prevTrackRef.current.dur
      );
    }

    if (list?.length) setQueue(list);
    setCurrent(song);
    setBrain(recordPlay(song, genre || activeGenre));
    prevTrackRef.current = { song, time: 0, dur: song.duration || 0 };

    const a = audioRef.current;
    if (a) {
      enforceAudioVolume();
      a.src = song.streamUrl;
      a.load();
      enforceAudioVolume();
      a.play().then(() => {
        enforceAudioVolume();
        setPlaying(true);
      }).catch(() => setPlaying(false));
    }
  };

  const togglePlay = () => {
    const a = audioRef.current;
    if (!a || !current) return;
    if (playing) {
      a.pause();
      setPlaying(false);
    } else {
      enforceAudioVolume();
      a.play().then(() => setPlaying(true)).catch(() => {});
    }
  };

  const playNext = () => {
    const list = queue.length ? queue : trending;
    if (!list.length || !current) return;
    if (shuffle) {
      const next = list[Math.floor(Math.random() * list.length)];
      playSong(next, list);
      return;
    }
    const idx = list.findIndex((s) => s.id === current.id);
    const next = list[(idx + 1) % list.length];
    playSong(next, list);
  };

  const playPrev = () => {
    const a = audioRef.current;
    if (a && a.currentTime > 3) {
      a.currentTime = 0;
      return;
    }
    const list = queue.length ? queue : trending;
    if (!list.length || !current) return;
    const idx = list.findIndex((s) => s.id === current.id);
    const prev = list[(idx - 1 + list.length) % list.length];
    playSong(prev, list);
  };

  const handleSearch = async (e) => {
    e?.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setTab('search');
    try {
      const res = await apiMusic('search', { q: query.trim() });
      setSearchResults(res?.songs || []);
    } catch {}
    setLoading(false);
  };

  const openGenre = async (g) => {
    setActiveGenre(g.name);
    setLoading(true);
    try {
      const res = await apiMusic('search', { q: g.query });
      setGenreSongs(res?.songs || []);
    } catch {}
    setLoading(false);
  };

  const isLiked = (id) => Boolean(brain.liked?.[id]);
  const handleLike = (song, e) => {
    e?.stopPropagation();
    setBrain(toggleLikeSong(song));
  };

  const heroSongs = profile.recommendedSongs.length >= 4
    ? profile.recommendedSongs
    : aiPicks.length >= 4
      ? aiPicks
      : trending;
  const heroMain = heroSongs[0] || trending[0];

  return (
    <div className="min-h-screen bg-[#070709] text-white flex flex-col md:flex-row font-sans selection:bg-emerald-500/30">
      {/* Hidden Audio Engine with Volume Lock */}
      <audio
        ref={audioRef}
        preload="auto"
        onLoadStart={enforceAudioVolume}
        onLoadedMetadata={(e) => {
          enforceAudioVolume();
          setDuration(e.currentTarget.duration || current?.duration || 0);
        }}
        onPlay={() => {
          enforceAudioVolume();
          setPlaying(true);
        }}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setCurrentTime(t);
          prevTrackRef.current.time = t;
          prevTrackRef.current.dur = e.currentTarget.duration || current?.duration || 0;
        }}
        onEnded={() => {
          if (current) recordInteraction(current, duration, duration);
          if (repeat && audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play();
          } else {
            playNext();
          }
        }}
      />

      {/* Desktop Left Sidebar (NO Live, NO Upload) */}
      <aside className="hidden md:flex md:w-60 bg-[#0b0b0e] border-r border-white/5 flex-col p-5 gap-6 shrink-0">
        <div className="flex items-center gap-2.5 px-2">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center font-black text-black text-lg">V</div>
          <span className="text-xl font-bold tracking-tight">VibeZ</span>
        </div>

        <nav className="flex flex-col gap-1">
          {[
            { id: 'home', label: 'Home' },
            { id: 'explore', label: 'Explore' },
            { id: 'library', label: 'Library' }
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => { setTab(item.id); setActiveGenre(''); }}
              className={
                'text-left px-3.5 py-2.5 rounded-xl text-sm font-medium transition ' +
                (tab === item.id ? 'bg-white/10 text-white' : 'text-zinc-400 hover:text-white hover:bg-white/5')
              }
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="border-t border-white/5 pt-4 flex flex-col gap-1">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500 px-3 mb-1">Your Music</p>
          <button
            onClick={() => setTab('liked')}
            className={
              'flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition ' +
              (tab === 'liked' ? 'bg-white/10 text-white' : 'text-zinc-400 hover:text-white hover:bg-white/5')
            }
          >
            <span className="flex items-center gap-2">
              <span className="w-5 h-5 rounded bg-gradient-to-br from-rose-500 to-pink-600 flex items-center justify-center text-[10px]">?</span>
              Liked Songs
            </span>
            <span className="text-xs text-zinc-500">{profile.likedSongs.length}</span>
          </button>
        </div>

        {profile.topArtist && (
          <div className="mt-auto p-3.5 rounded-2xl bg-white/[0.03] border border-white/5">
            <p className="text-[10px] uppercase tracking-wider text-emerald-400 font-semibold">VibeZ Brain</p>
            <p className="text-xs text-zinc-300 mt-1">Top Artist: <span className="text-white font-semibold">{profile.topArtist}</span></p>
            <p className="text-[11px] text-zinc-500 mt-0.5">{profile.slotLabel}</p>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto pb-36 md:pb-28">
        {/* Top Search Bar */}
        <header className="sticky top-0 z-20 bg-[#070709]/85 backdrop-blur-xl px-4 md:px-8 py-4 flex items-center justify-between gap-4 border-b border-white/5">
          <div className="flex items-center gap-2 md:hidden">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center font-black text-black text-sm">V</div>
            <span className="font-bold text-base">VibeZ</span>
          </div>
          <form onSubmit={handleSearch} className="flex-1 max-w-xl">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search artists, albums, tracks..."
              className="w-full bg-white/[0.06] border border-white/10 rounded-full px-4 py-2 text-sm text-white placeholder-zinc-400 focus:outline-none focus:border-emerald-400/60"
            />
          </form>
          <span className="hidden sm:inline-block text-xs px-3 py-1.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/20">
            320 kbps AAC
          </span>
        </header>

        <div className="px-4 md:px-8 py-6 space-y-8">
          {/* HOME TAB */}
          {tab === 'home' && (
            <>
              {/* Rezo-Style Dynamic Featured Hero Card */}
              {heroMain && (
                <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#121216] p-5 md:p-7">
                  <div
                    className="absolute inset-0 bg-cover bg-center opacity-35 blur-3xl scale-125 pointer-events-none"
                    style={{ backgroundImage: 'url(' + heroMain.image + ')' }}
                  />
                  <div className="relative z-10 flex flex-col md:flex-row gap-6 items-center md:items-start">
                    <img
                      src={heroMain.image}
                      alt={heroMain.title}
                      className="w-48 h-48 md:w-56 md:h-56 rounded-2xl object-cover shadow-2xl shrink-0"
                    />
                    <div className="flex-1 w-full">
                      <div className="flex items-center gap-2 text-xs text-zinc-300 mb-1">
                        <span className="px-2 py-0.5 rounded bg-white/15 font-semibold text-white">
                          {profile.recommendedSongs.length ? profile.slotLabel : '#1 Trending'}
                        </span>
                        <span>{heroMain.artist}</span>
                      </div>
                      <h1 className="text-2xl md:text-4xl font-extrabold tracking-tight line-clamp-1">{heroMain.title}</h1>
                      <p className="text-xs text-zinc-300 mt-1 mb-4">
                        {heroMain.album} ? 320 kbps ? {fmt(heroMain.duration)}
                      </p>

                      <div className="space-y-1.5 mb-5">
                        {heroSongs.slice(0, 4).map((s, idx) => (
                          <button
                            key={s.id}
                            onClick={() => playSong(s, heroSongs)}
                            className="w-full flex items-center justify-between text-left px-3 py-1.5 rounded-lg hover:bg-white/10 transition text-sm"
                          >
                            <span className="truncate text-zinc-200">
                              <span className="text-zinc-400 mr-3 text-xs">{idx + 1}</span>
                              {s.title}
                            </span>
                            <span className="text-xs text-zinc-400 ml-3 shrink-0">{fmt(s.duration)}</span>
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => playSong(heroMain, heroSongs)}
                          className="px-6 py-2.5 rounded-full bg-white text-black font-bold text-sm hover:scale-105 transition"
                        >
                          ? Play
                        </button>
                        <button
                          onClick={() => {
                            if (!current) playSong(heroMain, heroSongs);
                            setNowPlayingOpen(true);
                          }}
                          className="px-5 py-2.5 rounded-full bg-white/10 text-white font-medium text-sm hover:bg-white/20 transition"
                        >
                          Open Player
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* Learned Recommendations Row */}
              {(profile.recommendedSongs.length > 0 || aiPicks.length > 0) && (
                <section>
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-lg md:text-xl font-bold">
                      Picked For Your {profile.slotLabel}
                    </h2>
                    <span className="text-xs text-emerald-400">Learned from your plays</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                    {(aiPicks.length ? aiPicks : profile.recommendedSongs).slice(0, 5).map((s) => (
                      <div
                        key={s.id}
                        onClick={() => playSong(s, aiPicks.length ? aiPicks : profile.recommendedSongs)}
                        className="group bg-white/[0.03] hover:bg-white/[0.08] p-3 rounded-2xl cursor-pointer transition border border-white/5"
                      >
                        <img src={s.image} alt={s.title} className="w-full aspect-square rounded-xl object-cover mb-2.5" />
                        <p className="text-sm font-semibold truncate">{s.title}</p>
                        <p className="text-xs text-zinc-400 truncate">{s.artist}</p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Top Trending Grid */}
              <section>
                <h2 className="text-lg md:text-xl font-bold mb-3">Trending Now</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                  {trending.slice(0, 10).map((s) => (
                    <div
                      key={s.id}
                      onClick={() => playSong(s, trending)}
                      className="group bg-white/[0.03] hover:bg-white/[0.08] p-3 rounded-2xl cursor-pointer transition border border-white/5"
                    >
                      <img src={s.image} alt={s.title} className="w-full aspect-square rounded-xl object-cover mb-2.5" />
                      <p className="text-sm font-semibold truncate">{s.title}</p>
                      <p className="text-xs text-zinc-400 truncate">{s.artist}</p>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

          {/* EXPLORE TAB (Rezo 2-col Trending + Colorful Genre Cards) */}
          {tab === 'explore' && (
            <div className="space-y-8">
              {activeGenre ? (
                <section>
                  <div className="flex items-center gap-3 mb-4">
                    <button
                      onClick={() => setActiveGenre('')}
                      className="px-3 py-1.5 rounded-full bg-white/10 text-xs hover:bg-white/20"
                    >
                      ? Genres
                    </button>
                    <h2 className="text-2xl font-bold">{activeGenre}</h2>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {genreSongs.map((s) => (
                      <div
                        key={s.id}
                        onClick={() => playSong(s, genreSongs, activeGenre)}
                        className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-white/10 cursor-pointer transition"
                      >
                        <img src={s.image} alt={s.title} className="w-12 h-12 rounded-lg object-cover" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold truncate">{s.title}</p>
                          <p className="text-xs text-zinc-400 truncate">{s.artist}</p>
                        </div>
                        <button onClick={(e) => handleLike(s, e)} className="text-sm px-2">
                          {isLiked(s.id) ? '?' : '?'}
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              ) : (
                <>
                  <section>
                    <h2 className="text-lg font-bold mb-3">Trending songs</h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {trending.slice(0, 8).map((s) => (
                        <div
                          key={s.id}
                          onClick={() => playSong(s, trending)}
                          className="flex items-center gap-3 p-2 rounded-xl hover:bg-white/10 cursor-pointer transition"
                        >
                          <img src={s.image} alt={s.title} className="w-11 h-11 rounded-lg object-cover" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold truncate">{s.title}</p>
                            <p className="text-xs text-zinc-400 truncate">{s.artist}</p>
                          </div>
                          <span className="text-xs text-zinc-500">{fmt(s.duration)}</span>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section>
                    <h2 className="text-lg font-bold mb-3">Genres</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                      {GENRES.map((g, i) => (
                        <button
                          key={g.name}
                          onClick={() => openGenre(g)}
                          className={'relative overflow-hidden h-28 rounded-2xl p-4 text-left bg-gradient-to-br ' + g.bg + ' hover:scale-[1.02] transition'}
                        >
                          <span className="font-bold text-base drop-shadow">{g.name}</span>
                          {trending[i % Math.max(1, trending.length)]?.image && (
                            <img
                              src={trending[i % trending.length].image}
                              alt=""
                              className="w-16 h-16 rounded-lg object-cover absolute -bottom-2 -right-2 rotate-12 shadow-xl opacity-85"
                            />
                          )}
                        </button>
                      ))}
                    </div>
                  </section>
                </>
              )}
            </div>
          )}

          {/* LIBRARY / LIKED / SEARCH */}
          {(tab === 'library' || tab === 'liked' || tab === 'search') && (
            <section>
              <h2 className="text-xl font-bold mb-4">
                {tab === 'liked' ? 'Liked Songs' : tab === 'library' ? 'Recently Played' : 'Search Results'}
              </h2>
              {loading && <p className="text-sm text-zinc-400">Loading tracks...</p>}
              <div className="space-y-1.5">
                {(tab === 'liked' ? profile.likedSongs : tab === 'library' ? profile.recentSongs : searchResults).map((s) => (
                  <div
                    key={s.id}
                    onClick={() => playSong(s, tab === 'liked' ? profile.likedSongs : tab === 'library' ? profile.recentSongs : searchResults)}
                    className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-white/10 cursor-pointer transition"
                  >
                    <img src={s.image} alt={s.title} className="w-12 h-12 rounded-lg object-cover" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate">{s.title}</p>
                      <p className="text-xs text-zinc-400 truncate">{s.artist}</p>
                    </div>
                    <button onClick={(e) => handleLike(s, e)} className="text-base px-2 text-rose-400">
                      {isLiked(s.id) ? '?' : '?'}
                    </button>
                    <span className="text-xs text-zinc-500">{fmt(s.duration)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>

      {/* Floating Pill Mini-Player (Rezo Style) */}
      {current && !nowPlayingOpen && (
        <div
          onClick={() => setNowPlayingOpen(true)}
          className="fixed bottom-16 md:bottom-4 left-3 right-3 md:left-1/2 md:-translate-x-1/2 md:w-[540px] z-30 bg-[#15151a]/95 backdrop-blur-2xl border border-white/10 rounded-full px-3 py-2 flex items-center gap-3 shadow-2xl cursor-pointer"
        >
          <img src={current.image} alt={current.title} className="w-10 h-10 rounded-full object-cover shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold truncate">{current.title}</p>
            <p className="text-[11px] text-zinc-400 truncate">{current.artist}</p>
          </div>
          <button onClick={(e) => handleLike(current, e)} className="text-rose-400 px-1.5 text-sm">
            {isLiked(current.id) ? '?' : '?'}
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); setNowPlayingOpen(true); setLyricsMode(true); }}
            title="Lyrics / Mic"
            className="text-zinc-300 hover:text-emerald-400 px-1.5 text-sm"
          >
            ??
          </button>
          <button onClick={(e) => { e.stopPropagation(); playPrev(); }} className="text-zinc-300 px-1 text-sm">?</button>
          <button
            onClick={(e) => { e.stopPropagation(); togglePlay(); }}
            className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center font-bold text-sm shrink-0"
          >
            {playing ? '??' : '?'}
          </button>
          <button onClick={(e) => { e.stopPropagation(); playNext(); }} className="text-zinc-300 px-1 text-sm">?</button>
        </div>
      )}

      {/* Mobile Bottom Nav (NO Live, NO Upload) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-20 bg-[#0b0b0e]/95 backdrop-blur-xl border-t border-white/10 flex justify-around py-2.5 text-xs">
        {[
          { id: 'home', label: 'Home' },
          { id: 'explore', label: 'Explore' },
          { id: 'library', label: 'Library' },
          { id: 'liked', label: 'Liked' }
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => { setTab(item.id); setActiveGenre(''); }}
            className={tab === item.id ? 'text-emerald-400 font-semibold' : 'text-zinc-400'}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {/* Full-Screen Now Playing + Synced Lyrics & Mic Mode (Screenshot 3 Style) */}
      {current && nowPlayingOpen && (
        <div className="fixed inset-0 z-50 bg-[#09090c] flex flex-col justify-between p-5 md:p-8 overflow-hidden">
          <div
            className="absolute inset-0 bg-cover bg-center opacity-35 blur-3xl scale-125 pointer-events-none"
            style={{ backgroundImage: 'url(' + current.image + ')' }}
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/40 to-black/85 pointer-events-none" />

          {/* Top Bar */}
          <div className="relative z-10 flex items-center justify-between">
            <button
              onClick={() => setNowPlayingOpen(false)}
              className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-lg hover:bg-white/20"
            >
              ?
            </button>
            <div className="text-center">
              <p className="text-[10px] uppercase tracking-widest text-zinc-400">Playing From</p>
              <p className="text-xs font-semibold text-white truncate max-w-[200px]">{current.album || 'VibeZ'}</p>
            </div>
            <button
              onClick={() => setLyricsMode((v) => !v)}
              title="Toggle Karaoke Lyrics"
              className={
                'px-3.5 h-10 rounded-full text-xs font-semibold flex items-center gap-1.5 transition ' +
                (lyricsMode ? 'bg-emerald-400 text-black' : 'bg-white/10 text-white hover:bg-white/20')
              }
            >
              ?? {lyricsMode ? 'Cover' : 'Lyrics'}
            </button>
          </div>

          {/* Center: Cover Art OR Full Synced Karaoke Lyrics */}
          <div className="relative z-10 flex-1 flex flex-col items-center justify-center my-4 overflow-hidden">
            {!lyricsMode ? (
              <div className="flex flex-col items-center text-center max-w-md w-full">
                <img
                  src={current.image}
                  alt={current.title}
                  className="w-64 h-64 sm:w-80 sm:h-80 rounded-2xl object-cover shadow-[0_25px_70px_rgba(0,0,0,0.7)] mb-6"
                />
                <div className="flex items-center gap-3">
                  <h2 className="text-2xl font-bold">{current.title}</h2>
                  <button onClick={(e) => handleLike(current, e)} className="text-rose-400 text-xl">
                    {isLiked(current.id) ? '?' : '?'}
                  </button>
                </div>
                <p className="text-sm text-zinc-300 mt-1">{current.artist}</p>

                {/* Live Single-Line Synced Lyric Preview */}
                <p
                  onClick={() => setLyricsMode(true)}
                  className="mt-6 text-base sm:text-lg font-bold text-white/95 min-h-[28px] cursor-pointer px-4 line-clamp-2"
                >
                  {lyricsLoading
                    ? 'Loading lyrics...'
                    : activeLyricIdx >= 0
                      ? lyrics.synced[activeLyricIdx].text
                      : lyrics.synced[0]?.text || (lyrics.plain ? 'Tap ?? for lyrics' : '')}
                </p>
              </div>
            ) : (
              <div className="w-full max-w-xl h-full overflow-y-auto px-4 py-6 space-y-4 text-center">
                {lyricsLoading && <p className="text-zinc-400">Fetching synced lyrics...</p>}
                {!lyricsLoading && lyrics.synced.length > 0 && lyrics.synced.map((line, idx) => (
                  <p
                    key={idx}
                    ref={idx === activeLyricIdx ? activeLyricRef : null}
                    onClick={() => { if (audioRef.current) audioRef.current.currentTime = line.time; }}
                    className={
                      'cursor-pointer transition-all duration-300 ' +
                      (idx === activeLyricIdx
                        ? 'text-2xl font-extrabold text-white scale-105'
                        : 'text-base font-medium text-white/40 hover:text-white/75')
                    }
                  >
                    {line.text}
                  </p>
                ))}
                {!lyricsLoading && lyrics.synced.length === 0 && lyrics.plain && (
                  <pre className="whitespace-pre-wrap font-sans text-base text-zinc-200 leading-relaxed">{lyrics.plain}</pre>
                )}
                {!lyricsLoading && lyrics.synced.length === 0 && !lyrics.plain && (
                  <p className="text-zinc-400 mt-12">No lyrics found for this track.</p>
                )}
              </div>
            )}
          </div>

          {/* Bottom Controls + Seek Bar + Volume */}
          <div className="relative z-10 max-w-lg w-full mx-auto space-y-4">
            <div className="flex items-center gap-3 text-xs text-zinc-300">
              <span className="w-10 text-right">{fmt(currentTime)}</span>
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={0.1}
                value={currentTime}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  setCurrentTime(v);
                  if (audioRef.current) audioRef.current.currentTime = v;
                }}
                className="flex-1 accent-white h-1 bg-white/25 rounded-lg cursor-pointer"
              />
              <span className="w-10">-{fmt(Math.max(0, duration - currentTime))}</span>
            </div>

            <div className="flex items-center justify-center gap-7">
              <button
                onClick={() => setShuffle((s) => !s)}
                className={'text-base ' + (shuffle ? 'text-emerald-400' : 'text-zinc-400')}
              >
                ?
              </button>
              <button onClick={playPrev} className="text-2xl text-white">?</button>
              <button
                onClick={togglePlay}
                className="w-14 h-14 rounded-full bg-white text-black flex items-center justify-center text-xl font-black shadow-xl hover:scale-105 transition"
              >
                {playing ? '??' : '?'}
              </button>
              <button onClick={playNext} className="text-2xl text-white">?</button>
              <button
                onClick={() => setRepeat((r) => !r)}
                className={'text-base ' + (repeat ? 'text-emerald-400' : 'text-zinc-400')}
              >
                ?
              </button>
            </div>

            {/* Volume Bar (Locked across track changes) */}
            <div className="flex items-center justify-center gap-3 pt-1">
              <button onClick={() => setMuted((m) => !m)} className="text-sm text-zinc-300">
                {muted || volume === 0 ? '??' : '??'}
              </button>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.01}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  setMuted(false);
                  setVolume(parseFloat(e.target.value));
                }}
                className="w-36 accent-emerald-400 h-1 bg-white/20 rounded-lg cursor-pointer"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
