import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { apiMusic } from './api.js';
import { rankSongs, enforceDiversity } from './utils/rankSongs.js';
import { searchMusic } from './utils/searchMusic.js';
import {
  loadBrain,
  saveOnboarding,
  recordPlay,
  recordInteraction,
  toggleLikeSong,
  markNotInterested,
  markPlayLessArtist,
  addToPlaylist,
  makeTasteScorer,
  getTasteSummary,
} from './brain.js';
import { fetchLyrics } from './lyrics.js';
import SongVisual from './components/SongVisual.jsx';

const LAST_PLAY_KEY = 'vibez_last_playback';

const GENRES = [
  { name: 'Bollywood', query: 'Bollywood latest hits', tone: 'bg-[#1a1f1c]' },
  { name: 'Hip-Hop / Rap', query: 'Indian hip hop rap hits', tone: 'bg-[#171c1b]' },
  { name: 'Punjabi', query: 'Punjabi top songs', tone: 'bg-[#1f1e18]' },
  { name: 'Pop', query: 'English pop hits', tone: 'bg-[#181f1e]' },
  { name: 'Lo-Fi & Chill', query: 'Lofi chill hindi beats', tone: 'bg-[#131e1b]' },
  { name: 'Workout', query: 'Workout energy songs', tone: 'bg-[#1e1b18]' },
  { name: 'Romantic', query: 'Romantic hindi songs', tone: 'bg-[#1f191c]' },
  { name: 'Devotional', query: 'Devotional bhakti songs', tone: 'bg-[#1c1d17]' },
];

const LANGUAGES = ['Hindi', 'English', 'Punjabi', 'Tamil', 'Telugu', 'Gujarati'];
const STARTER_ARTISTS = ['Arijit Singh', 'Atif Aslam', 'Pritam', 'AP Dhillon', 'The Weeknd', 'Shreya Ghoshal', 'Diljit Dosanjh', 'Karan Aujla', 'A.R. Rahman'];

const fmt = (s = 0) => {
  if (!isFinite(s) || s < 0) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
};

// Strictly last 90 days using real releaseDate
const ageDays = (s) => (Date.now() - Date.parse(s.releaseDate)) / 86400000;
const filterFresh90Days = (songs = []) =>
  songs
    .filter((s) => s.releaseDate && Number.isFinite(Date.parse(s.releaseDate)) && ageDays(s) >= 0 && ageDays(s) <= 90)
    .sort((a, b) => ageDays(a) - ageDays(b));

const loadLastPlayback = () => {
  try {
    const raw = localStorage.getItem(LAST_PLAY_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

// Icons
const IconHome = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5z" />
  </svg>
);
const IconSearch = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <circle cx="11" cy="11" r="7" /><path d="M21 21l-4.35-4.35" />
  </svg>
);
const IconLibrary = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path d="M4 19.5V4.5M9 19.5V4.5M14 4.5l6 15" />
  </svg>
);
const IconPlay = ({ className = 'w-5 h-5' }) => <svg viewBox="0 0 24 24" fill="currentColor" className={className}><path d="M8 5v14l11-7z" /></svg>;
const IconPause = ({ className = 'w-5 h-5' }) => <svg viewBox="0 0 24 24" fill="currentColor" className={className}><path d="M6 5h4v14H6zm8 0h4v14h-4z" /></svg>;
const IconPrev = ({ className = 'w-5 h-5' }) => <svg viewBox="0 0 24 24" fill="currentColor" className={className}><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" /></svg>;
const IconNext = ({ className = 'w-5 h-5' }) => <svg viewBox="0 0 24 24" fill="currentColor" className={className}><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" /></svg>;
const IconHeart = ({ filled = false, className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" className={className}>
    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
  </svg>
);
const IconMic = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <rect x="9" y="2" width="6" height="12" rx="3" />
    <path d="M5 10a7 7 0 0 0 14 0M12 19v3M8 22h8" />
  </svg>
);
const IconShuffle = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
  </svg>
);
const IconRepeat = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path d="M17 1l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3" />
  </svg>
);
const IconVolume = ({ muted = false, className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path d="M11 5L6 9H2v6h4l5 4V5z" />
    {muted ? <path d="M23 9l-6 6M17 9l6 6" /> : <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />}
  </svg>
);
const IconQueue = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path d="M4 6h16M4 12h12M4 18h8M17 15l4 3-4 3v-6z" />
  </svg>
);
const IconMore = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
  </svg>
);
const IconSettings = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);
const IconChevronDown = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}><path d="M6 9l6 6 6-6" /></svg>
);
const IconLyrics = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path d="M4 6h16M4 12h12M4 18h8" />
  </svg>
);

const SongRowSkeleton = () => (
  <div className="flex items-center gap-3.5 px-3 min-h-[56px]">
    <div className="w-11 h-11 rounded-lg shimmer shrink-0" />
    <div className="flex-1 space-y-2">
      <div className="h-3.5 w-2/3 rounded shimmer" />
      <div className="h-3 w-1/3 rounded shimmer" />
    </div>
    <div className="w-8 h-3 rounded shimmer" />
  </div>
);

export default function App() {
  // Unified screen history state (Back button returns to previous tab/player/lyrics)
  const [screen, setScreen] = useState({ tab: 'home', player: false, lyrics: false });
  const screenRef = useRef(screen);
  screenRef.current = screen;

  const go = useCallback((change) => {
    const next = { ...screenRef.current, ...change };
    if (
      next.tab === screenRef.current.tab &&
      next.player === screenRef.current.player &&
      next.lyrics === screenRef.current.lyrics
    ) {
      return;
    }
    window.history.pushState(next, '');
    setScreen(next);
  }, []);

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [newReleases, setNewReleases] = useState([]);
  const [madeForYou, setMadeForYou] = useState([]);
  const [searchResults, setSearchResults] = useState([]);
  const [matchedArtist, setMatchedArtist] = useState(null);
  const [activeGenre, setActiveGenre] = useState('');
  const [genreSongs, setGenreSongs] = useState([]);
  const [genreArt, setGenreArt] = useState({});
  const [loading, setLoading] = useState(true);
  const [playError, setPlayError] = useState('');

  const [brain, setBrain] = useState(() => loadBrain());
  const tasteScorer = useMemo(() => makeTasteScorer(brain), [brain]);
  const summary = useMemo(() => getTasteSummary(brain), [brain]);

  // Settings & Onboarding
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [visualsEnabled, setVisualsEnabled] = useState(() => localStorage.getItem('vibez_visuals') !== 'off');
  const [showOnboarding, setShowOnboarding] = useState(() => !brain.onboarded);
  const [pickLangs, setPickLangs] = useState(brain.prefs?.languages || []);
  const [pickArtists, setPickArtists] = useState(brain.prefs?.artists || []);

  // Restore last song & position (paused) on reopen
  const restored = useMemo(() => loadLastPlayback(), []);
  const [queue, setQueue] = useState(() => restored?.queue || []);
  const [queueOpen, setQueueOpen] = useState(false);
  const [current, setCurrent] = useState(() => restored?.song || null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => Number(restored?.time) || 0);
  const [duration, setDuration] = useState(() => Number(restored?.song?.duration) || 0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);

  const [menu, setMenu] = useState(null);

  // Volume Lock
  const [volume, setVolume] = useState(() => {
    const saved = parseFloat(localStorage.getItem('vibez_volume'));
    return isFinite(saved) && saved > 0 ? Math.min(1, Math.max(0.1, saved)) : 1;
  });
  const [muted, setMuted] = useState(false);
  const volumeRef = useRef(volume);
  const mutedRef = useRef(muted);

  // Lyrics & Direct Sing Mic
  const [lyrics, setLyrics] = useState({ synced: [], plain: '' });
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [singing, setSinging] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState('');

  const audioRef = useRef(null);
  const micStreamRef = useRef(null);
  const micAudioRef = useRef({ ctx: null, raf: null });
  const searchInputRef = useRef(null);
  const searchReqRef = useRef(0);
  const activeLyricRef = useRef(null);
  const prevTrackRef = useRef({ song: restored?.song || null, time: Number(restored?.time) || 0, dur: Number(restored?.song?.duration) || 0 });
  const pendingSeekRef = useRef(Number(restored?.time) || 0);
  const lastSaveRef = useRef(0);

  const stopMic = useCallback(() => {
    if (micAudioRef.current.raf) cancelAnimationFrame(micAudioRef.current.raf);
    if (micAudioRef.current.ctx) micAudioRef.current.ctx.close().catch(() => {});
    micAudioRef.current = { ctx: null, raf: null };
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setSinging(false);
    setMicLevel(0);
  }, []);

  // Direct Sing Mic tap handler (calls getUserMedia synchronously on user gesture)
  const handleSingMicTap = async () => {
    if (singing) {
      stopMic();
      return;
    }
    setMicError('');
    try {
      micStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      setSinging(true);
      if (!screenRef.current.lyrics) go({ lyrics: true });

      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(micStreamRef.current);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          setMicLevel(Math.min(100, Math.round(Math.sqrt(sum / data.length) * 320)));
          micAudioRef.current.raf = requestAnimationFrame(tick);
        };
        micAudioRef.current = { ctx, raf: requestAnimationFrame(tick) };
      } catch {}
    } catch {
      setMicError('Mic blocked. Turn it on in site settings, then tap again.');
    }
  };

  useEffect(() => () => stopMic(), [stopMic]);

  // History popstate listener for Back button
  useEffect(() => {
    window.history.replaceState(screenRef.current, '');
    const back = (e) => {
      if (e.state) {
        setScreen(e.state);
        if (!e.state.player) stopMic();
      }
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [stopMic]);

  // Hydrate restored audio element ONCE on mount (paused)
  useEffect(() => {
    const a = audioRef.current;
    if (a && restored?.song?.streamUrl && !a.src) {
      a.src = restored.song.streamUrl;
      a.preload = 'metadata';
    }
  }, []);

  const persistPlayback = useCallback((song, time, q) => {
    if (!song?.id) return;
    try {
      localStorage.setItem(LAST_PLAY_KEY, JSON.stringify({
        song,
        time: Math.floor(time || 0),
        queue: (q || []).slice(0, 25),
      }));
    } catch {}
  }, []);

  const enforceAudioVolume = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    a.muted = mutedRef.current;
    a.volume = mutedRef.current ? 0 : Math.max(0.05, volumeRef.current || 1);
  }, []);

  useEffect(() => {
    volumeRef.current = volume;
    localStorage.setItem('vibez_volume', String(volume));
    enforceAudioVolume();
  }, [volume, enforceAudioVolume]);

  useEffect(() => {
    mutedRef.current = muted;
    enforceAudioVolume();
  }, [muted, enforceAudioVolume]);

  useEffect(() => {
    localStorage.setItem('vibez_visuals', visualsEnabled ? 'on' : 'off');
  }, [visualsEnabled]);

  useEffect(() => {
    const close = () => setMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  const loadHomeFeeds = useCallback(async (currentBrain = brain) => {
    setLoading(true);
    const scorer = makeTasteScorer(currentBrain);
    const sum = getTasteSummary(currentBrain);
    try {
      const [trendRes, seedRes] = await Promise.all([
        apiMusic('trending', { lang: sum.topLanguage || 'hindi' }),
        sum.topArtist ? apiMusic('search', { q: sum.topArtist, n: 15 }) : Promise.resolve({ songs: [] }),
      ]);
      const dedupedTrend = enforceDiversity(rankSongs(trendRes?.songs || [], '', scorer));

      // Strict 90-day real releaseDate filter for New releases
      const fresh90 = filterFresh90Days(dedupedTrend);
      setNewReleases(fresh90);

      const recentIds = new Set((sum.recentSongs || []).slice(0, 5).map((s) => s.id));
      const familiar = rankSongs(seedRes?.songs || [], '', scorer).filter((s) => !recentIds.has(s.id));
      const discovery = dedupedTrend.filter((s) => !recentIds.has(s.id) && !familiar.some((f) => f.id === s.id));
      const mixed = enforceDiversity([...familiar.slice(0, 7), ...discovery.slice(0, 3)]);
      setMadeForYou(mixed.length ? mixed : dedupedTrend.slice(0, 10));
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => {
    loadHomeFeeds(brain);
  }, []);

  useEffect(() => {
    if (screen.tab !== 'search' || Object.keys(genreArt).length) return;
    GENRES.forEach((g) => {
      apiMusic('search', { q: g.query, n: 3 }).then((res) => {
        if (res?.songs?.[0]?.image) {
          setGenreArt((prev) => ({ ...prev, [g.name]: res.songs[0].image }));
        }
      }).catch(() => {});
    });
  }, [screen.tab]);

  // 400ms debounced search with stale-reply cancellation
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setSuggestions([]);
      if (!q) {
        setSearchResults([]);
        setMatchedArtist(null);
      }
      return;
    }
    const reqId = ++searchReqRef.current;
    const timer = setTimeout(async () => {
      try {
        if (screenRef.current.tab === 'search') setLoading(true);
        const { artist, songs } = await searchMusic(q, tasteScorer);
        if (reqId !== searchReqRef.current) return;
        setSuggestions(songs.slice(0, 5));
        if (screenRef.current.tab === 'search') {
          setMatchedArtist(artist);
          setSearchResults(songs);
          setLoading(false);
        }
      } catch {
        if (reqId === searchReqRef.current && screenRef.current.tab === 'search') setLoading(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [query, screen.tab]);

  useEffect(() => {
    if (!current?.id) return;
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

  const activeLyricIdx = useMemo(() => {
    if (!lyrics.synced.length) return -1;
    for (let i = lyrics.synced.length - 1; i >= 0; i--) {
      if (currentTime >= lyrics.synced[i].time) return i;
    }
    return -1;
  }, [lyrics.synced, currentTime]);

  useEffect(() => {
    if (activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIdx, screen.player, screen.lyrics]);

  const playSong = useCallback((song, list = null, opts = {}) => {
    if (!song?.streamUrl) return;
    setPlayError('');
    pendingSeekRef.current = 0;

    const a = audioRef.current;
    const isSameLoaded = current?.id === song.id && a && a.src === song.streamUrl;

    if (isSameLoaded && !opts.forceRestart) {
      if (a.paused) {
        enforceAudioVolume();
        a.play().then(() => setPlaying(true)).catch(() => setPlayError("Couldn't play this track."));
      } else {
        go({ player: true });
      }
      return;
    }

    const isReplay = prevTrackRef.current.song?.id === song.id;
    if (prevTrackRef.current.song && !isReplay) {
      recordInteraction(prevTrackRef.current.song, prevTrackRef.current.time, prevTrackRef.current.dur);
    }

    // After a search tap: play that song, then queue similar songs in the same language & mood
    if (opts.fromSearch) {
      setQueue([song]);
      persistPlayback(song, 0, [song]);
      apiMusic('suggestions', { id: song.id, lang: song.language, mood: song.mood })
        .then((res) => {
          const similar = enforceDiversity(
            rankSongs(
              (res?.songs || []).filter((x) => x.id !== song.id),
              '',
              tasteScorer
            )
          );
          if (similar.length) {
            const nextQ = [song, ...similar.slice(0, 20)];
            setQueue(nextQ);
            persistPlayback(song, 0, nextQ);
          }
        })
        .catch(() => {});
    } else if (list?.length) {
      const dedupedQueue = enforceDiversity(rankSongs(list, '', tasteScorer));
      setQueue(dedupedQueue);
      persistPlayback(song, 0, dedupedQueue);
    }

    setCurrent(song);
    setCurrentTime(0);
    setDuration(song.duration || 0);
    setBrain(recordPlay(song, { fromSearch: Boolean(opts.fromSearch), isReplay }));
    prevTrackRef.current = { song, time: 0, dur: song.duration || 0 };

    if (a) {
      enforceAudioVolume();
      a.src = song.streamUrl;
      a.load();
      enforceAudioVolume();
      a.play()
        .then(() => {
          enforceAudioVolume();
          setPlaying(true);
        })
        .catch(() => {
          setPlaying(false);
          setPlayError("Couldn't play this track.");
        });
    }
  }, [current?.id, enforceAudioVolume, tasteScorer, persistPlayback, go]);

  const togglePlay = useCallback(() => {
    const a = audioRef.current;
    if (!a || !current) return;
    if (!a.paused) {
      a.pause();
      setPlaying(false);
      persistPlayback(current, a.currentTime, queue);
    } else {
      if (!a.src && current.streamUrl) a.src = current.streamUrl;
      enforceAudioVolume();
      a.play()
        .then(() => {
          enforceAudioVolume();
          setPlaying(true);
          setPlayError('');
        })
        .catch(() => setPlayError("Couldn't play this track."));
    }
  }, [current, queue, enforceAudioVolume, persistPlayback]);

  const playNext = useCallback(() => {
    const list = queue.length ? queue : madeForYou;
    if (!list.length || !current) return;
    if (shuffle) {
      playSong(list[Math.floor(Math.random() * list.length)], list, { forceRestart: true });
      return;
    }
    const idx = list.findIndex((s) => s.id === current.id);
    playSong(list[(idx + 1) % list.length], list, { forceRestart: true });
  }, [queue, madeForYou, current, shuffle, playSong]);

  const playPrev = useCallback(() => {
    const a = audioRef.current;
    if (a && a.currentTime > 3) {
      a.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const list = queue.length ? queue : madeForYou;
    if (!list.length || !current) return;
    const idx = list.findIndex((s) => s.id === current.id);
    playSong(list[(idx - 1 + list.length) % list.length], list, { forceRestart: true });
  }, [queue, madeForYou, current, playSong]);

  // Laptop Keyboard Shortcuts
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') e.target.blur();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === '/') {
        e.preventDefault();
        go({ tab: 'search', player: false, lyrics: false });
        setTimeout(() => searchInputRef.current?.focus(), 60);
      } else if (e.key === 'ArrowRight' && audioRef.current) {
        audioRef.current.currentTime = Math.min(duration || 0, audioRef.current.currentTime + 5);
      } else if (e.key === 'ArrowLeft' && audioRef.current) {
        audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 5);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, duration, go]);

  // Media Session API
  useEffect(() => {
    if (!('mediaSession' in navigator) || !current) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: current.title,
        artist: current.artist,
        album: current.album || 'VibeZ',
        artwork: current.image ? [{ src: current.image, sizes: '500x500', type: 'image/jpeg' }] : [],
      });
      navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', togglePlay);
      navigator.mediaSession.setActionHandler('pause', togglePlay);
      navigator.mediaSession.setActionHandler('previoustrack', playPrev);
      navigator.mediaSession.setActionHandler('nexttrack', playNext);
      navigator.mediaSession.setActionHandler('seekto', (d) => {
        if (audioRef.current && d.seekTime != null) audioRef.current.currentTime = d.seekTime;
      });
    } catch {}
  }, [current, playing, togglePlay, playPrev, playNext]);

  const runSearch = async (text = query) => {
    const q = text.trim();
    if (!q) return;
    const reqId = ++searchReqRef.current;
    setShowSuggestions(false);
    setActiveGenre('');
    go({ tab: 'search', player: false, lyrics: false });
    setLoading(true);
    try {
      const { artist, songs } = await searchMusic(q, tasteScorer);
      if (reqId !== searchReqRef.current) return;
      setMatchedArtist(artist);
      setSearchResults(songs);
    } catch {
      if (reqId === searchReqRef.current) {
        setMatchedArtist(null);
        setSearchResults([]);
      }
    }
    if (reqId === searchReqRef.current) setLoading(false);
  };

  const openGenre = async (g) => {
    setActiveGenre(g.name);
    setLoading(true);
    try {
      const res = await apiMusic('search', { q: g.query, n: 25 });
      setGenreSongs(enforceDiversity(rankSongs(res?.songs || [], g.name, tasteScorer)));
    } catch {
      setGenreSongs([]);
    }
    setLoading(false);
  };

  const openContextMenu = (e, song) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(e.clientX || 120, window.innerWidth - 220);
    const y = Math.min(e.clientY || 120, window.innerHeight - 230);
    setMenu({ song, x, y });
  };

  const isLiked = (id) => Boolean(brain.liked?.[id]);
  const handleLike = (song, e) => {
    e?.stopPropagation();
    setBrain(toggleLikeSong(song));
  };

  const searchAlbums = useMemo(() => {
    const map = new Map();
    searchResults.forEach((s) => {
      if (s.album && !map.has(s.album)) map.set(s.album, s);
    });
    return Array.from(map.values()).slice(0, 6);
  }, [searchResults]);

  const searchArtists = useMemo(() => {
    const map = new Map();
    searchResults.forEach((s) => {
      const name = s.primaryArtists?.[0] || s.artist?.split(',')[0]?.trim();
      if (name && !map.has(name)) map.set(name, { name, image: s.image });
    });
    return Array.from(map.values()).slice(0, 6);
  }, [searchResults]);

  const heroTrack = madeForYou[0] || newReleases[0];

  const SongRow = ({ song, list, fromSearch = false }) => (
    <div
      onClick={() => playSong(song, list, { fromSearch })}
      onContextMenu={(e) => openContextMenu(e, song)}
      className={
        'song-row group flex items-center gap-3.5 px-3 min-h-[56px] rounded-xl cursor-pointer transition ' +
        (current?.id === song.id ? 'bg-[#1ed760]/15' : 'hover:bg-white/[0.05]')
      }
    >
      <img src={song.image} alt={song.title} className="w-11 h-11 rounded-lg object-cover shrink-0 bg-[#141916]" />
      <div className="flex-1 min-w-0">
        <p className={'song-title-unwrap text-[15px] font-medium truncate ' + (current?.id === song.id ? 'text-[#1ed760]' : 'text-[#eef3f0]')}>
          {song.title}
        </p>
        <p className="text-[13px] text-[#8f9b94] truncate">{song.artist}</p>
      </div>
      <button
        onClick={(e) => handleLike(song, e)}
        aria-label="Like"
        className={'min-w-[44px] min-h-[44px] flex items-center justify-center transition ' + (isLiked(song.id) ? 'text-[#1ed760]' : 'text-[#6c7670] hover:text-white')}
      >
        <IconHeart filled={isLiked(song.id)} />
      </button>
      <span className="hidden sm:inline text-xs text-[#7c8780] w-10 text-right">{fmt(song.duration)}</span>
      <button
        onClick={(e) => openContextMenu(e, song)}
        aria-label="More options"
        className="min-w-[40px] min-h-[44px] flex items-center justify-center text-[#7c8780] hover:text-white"
      >
        <IconMore />
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#090b0a] text-[#eef3f0] text-[15px]">
      {/* SINGLE PERSISTENT AUDIO ELEMENT */}
      <audio
        ref={audioRef}
        preload="auto"
        onLoadStart={enforceAudioVolume}
        onLoadedMetadata={(e) => {
          enforceAudioVolume();
          const a = e.currentTarget;
          setDuration(a.duration || current?.duration || 0);
          if (pendingSeekRef.current > 0 && a.duration > pendingSeekRef.current) {
            a.currentTime = pendingSeekRef.current;
            pendingSeekRef.current = 0;
          }
        }}
        onPlay={() => {
          enforceAudioVolume();
          setPlaying(true);
          setPlayError('');
        }}
        onPause={() => {
          setPlaying(false);
          if (current && audioRef.current) {
            persistPlayback(current, audioRef.current.currentTime, queue);
          }
        }}
        onError={() => {
          setPlaying(false);
          if (current) setPlayError("Couldn't play this track.");
        }}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setCurrentTime(t);
          prevTrackRef.current.time = t;
          prevTrackRef.current.dur = e.currentTarget.duration || current?.duration || 0;
          const now = Date.now();
          if (current && now - lastSaveRef.current > 2000) {
            lastSaveRef.current = now;
            persistPlayback(current, t, queue);
          }
        }}
        onEnded={() => {
          if (current) recordInteraction(current, duration, duration);
          if (repeat && audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play().catch(() => {});
          } else {
            playNext();
          }
        }}
      />

      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex fixed top-0 left-0 bottom-0 w-60 z-30 bg-[#0c0f0d] border-r border-white/5 flex-col p-5 gap-6 pb-28">
        <div className="flex items-center gap-2.5 px-2">
          <img src="/logo.svg" alt="VibeZ" className="w-8 h-8 rounded-lg" />
          <span className="text-xl font-bold tracking-tight">VibeZ</span>
        </div>

        <nav className="flex flex-col gap-1">
          {[
            { id: 'home', label: 'Home', Icon: IconHome },
            { id: 'search', label: 'Search', Icon: IconSearch },
            { id: 'library', label: 'Library', Icon: IconLibrary },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => { go({ tab: id, player: false, lyrics: false }); setActiveGenre(''); }}
              className={
                'flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[15px] font-medium transition ' +
                (screen.tab === id ? 'bg-white/10 text-[#1ed760]' : 'text-[#8f9b94] hover:text-white hover:bg-white/5')
              }
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </nav>

        <div className="mt-auto p-3.5 rounded-2xl bg-white/[0.03] border border-white/5">
          <p className="text-[11px] uppercase tracking-wider text-[#1ed760] font-semibold">Your taste</p>
          <p className="text-sm text-[#eef3f0] mt-1 truncate">{summary.topArtist || 'Still learning'}</p>
          <p className="text-xs text-[#8f9b94] mt-0.5">{summary.slotTitle}</p>
        </div>
      </aside>

      {/* Fixed Header: Logo mark + Search bar ONLY */}
      <header className="app-header">
        <img
          src="/logo.svg"
          alt="VibeZ"
          onClick={() => { go({ tab: 'home', player: false, lyrics: false }); setActiveGenre(''); }}
          className="w-9 h-9 rounded-xl shrink-0 cursor-pointer md:hidden"
        />
        <div className="relative flex-1 max-w-xl">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSearch(query);
            }}
            className="flex items-center"
          >
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search songs, albums, artists..."
              className="search"
            />
          </form>

          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-12 bg-[#121714] border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-40">
              {suggestions.map((s) => (
                <button
                  key={s.id}
                  onMouseDown={() => {
                    setQuery(s.title);
                    runSearch(s.title);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-white/10 transition"
                >
                  <img src={s.image} alt="" className="w-9 h-9 rounded object-cover" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{s.title}</p>
                    <p className="text-xs text-[#8f9b94] truncate">{s.artist}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* SMOOTH MOUNTED PAGES (Home, Search, Library stay mounted to preserve state & scroll) */}
      <section className={`page ${screen.tab === 'home' ? 'show' : ''}`}>
        <div className="px-4 md:px-8 py-4 space-y-8">
          {playError && current && (
            <div className="px-4 py-3 rounded-xl bg-red-950/60 border border-red-500/30 flex items-center justify-between text-sm">
              <span className="text-red-200">{playError}</span>
              <button onClick={() => playSong(current, queue, { forceRestart: true })} className="px-3.5 py-1.5 rounded-full bg-white text-black text-xs font-bold">
                Retry
              </button>
            </div>
          )}

          {loading && !heroTrack ? (
            <div className="space-y-2">{[1, 2, 3, 4, 5].map((n) => <SongRowSkeleton key={n} />)}</div>
          ) : heroTrack && (
            <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#121714] p-5 md:p-7">
              <div
                className="absolute inset-0 bg-cover bg-center opacity-20 blur-2xl scale-110 pointer-events-none"
                style={{ backgroundImage: `url(${heroTrack.image})` }}
              />
              <div className="relative z-10 flex flex-col sm:flex-row gap-5 items-center sm:items-end">
                <img src={heroTrack.image} alt={heroTrack.title} className="w-40 h-40 md:w-48 md:h-48 rounded-2xl object-cover shadow-2xl shrink-0" />
                <div className="flex-1 text-center sm:text-left min-w-0 w-full">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#1ed760] mb-1">{summary.slotTitle}</p>
                  <h1 className="text-2xl md:text-4xl font-extrabold tracking-tight truncate">{heroTrack.title}</h1>
                  <p className="text-sm text-[#8f9b94] mt-1 truncate">{heroTrack.artist} &bull; {heroTrack.album}</p>
                  <div className="flex items-center justify-center sm:justify-start gap-3 mt-4">
                    <button
                      onClick={() => playSong(heroTrack, madeForYou)}
                      className="min-h-[48px] px-7 rounded-full bg-[#1ed760] text-[#06140b] font-bold text-sm hover:opacity-90 transition flex items-center gap-2"
                    >
                      <IconPlay className="w-4 h-4" /> Play
                    </button>
                    <button
                      onClick={(e) => handleLike(heroTrack, e)}
                      className={'min-h-[48px] min-w-[48px] rounded-full bg-white/10 flex items-center justify-center ' + (isLiked(heroTrack.id) ? 'text-[#1ed760]' : 'text-[#8f9b94]')}
                    >
                      <IconHeart filled={isLiked(heroTrack.id)} className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {summary.recentSongs.length > 0 && (
            <section>
              <h2 className="text-xl font-bold mb-3">Continue listening</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-1">
                {summary.recentSongs.slice(0, 6).map((s) => (
                  <SongRow key={s.id} song={s} list={summary.recentSongs} />
                ))}
              </div>
            </section>
          )}

          <section>
            <div className="mb-3">
              <h2 className="text-xl font-bold">Made for you</h2>
              <p className="text-xs text-[#8f9b94] mt-0.5">{summary.reason}</p>
            </div>
            {loading && !madeForYou.length ? (
              <div className="space-y-2">{[1, 2, 3, 4].map((n) => <SongRowSkeleton key={n} />)}</div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
                {madeForYou.slice(0, 10).map((s) => (
                  <div
                    key={s.id}
                    onClick={() => playSong(s, madeForYou)}
                    onContextMenu={(e) => openContextMenu(e, s)}
                    className="bg-white/[0.03] hover:bg-white/[0.07] p-3 rounded-2xl cursor-pointer transition border border-white/5"
                  >
                    <img src={s.image} alt={s.title} className="w-full aspect-square rounded-xl object-cover mb-2.5 bg-[#141916]" />
                    <p className="text-[15px] font-semibold truncate">{s.title}</p>
                    <p className="text-xs text-[#8f9b94] truncate mt-0.5">{s.artist}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="mb-3">
              <h2 className="text-xl font-bold">New releases</h2>
              <p className="text-xs text-[#8f9b94] mt-0.5">Released in the last 90 days</p>
            </div>
            {loading ? (
              <div className="space-y-2">{[1, 2, 3].map((n) => <SongRowSkeleton key={n} />)}</div>
            ) : newReleases.length === 0 ? (
              <p className="text-sm text-[#8f9b94]">No dated releases found in the last 90 days right now.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
                {newReleases.slice(0, 10).map((s) => (
                  <div
                    key={s.id}
                    onClick={() => playSong(s, newReleases)}
                    onContextMenu={(e) => openContextMenu(e, s)}
                    className="bg-white/[0.03] hover:bg-white/[0.07] p-3 rounded-2xl cursor-pointer transition border border-white/5"
                  >
                    <img src={s.image} alt={s.title} className="w-full aspect-square rounded-xl object-cover mb-2.5 bg-[#141916]" />
                    <p className="text-[15px] font-semibold truncate">{s.title}</p>
                    <p className="text-xs text-[#8f9b94] truncate mt-0.5">{s.artist}</p>
                    <p className="text-[11px] text-[#1ed760] mt-1">{s.releaseDate}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {summary.likedSongs.length > 0 && (
            <section>
              <h2 className="text-xl font-bold mb-3">Recently liked</h2>
              <div className="space-y-1">
                {summary.likedSongs.slice(0, 6).map((s) => (
                  <SongRow key={s.id} song={s} list={summary.likedSongs} />
                ))}
              </div>
            </section>
          )}
        </div>
      </section>

      <section className={`page ${screen.tab === 'search' ? 'show' : ''}`}>
        <div className="px-4 md:px-8 py-4 space-y-7">
          {activeGenre ? (
            <section>
              <div className="flex items-center gap-3 mb-4">
                <button
                  onClick={() => setActiveGenre('')}
                  className="min-h-[40px] px-4 rounded-full bg-white/10 text-xs font-semibold hover:bg-white/20"
                >
                  &larr; Browse
                </button>
                <h2 className="text-2xl font-bold">{activeGenre}</h2>
              </div>
              {loading ? (
                <div className="space-y-2">{[1, 2, 3, 4, 5].map((n) => <SongRowSkeleton key={n} />)}</div>
              ) : (
                <div className="space-y-1">{genreSongs.map((s) => <SongRow key={s.id} song={s} list={genreSongs} />)}</div>
              )}
            </section>
          ) : query.trim() ? (
            loading ? (
              <div className="space-y-2">{[1, 2, 3, 4, 5, 6].map((n) => <SongRowSkeleton key={n} />)}</div>
            ) : searchResults.length === 0 ? (
              <div className="text-center py-14 text-[#8f9b94]">
                <p className="text-lg font-semibold text-white">No results for &quot;{query}&quot;</p>
                <p className="text-sm mt-1">Check the spelling or try another artist or song name.</p>
              </div>
            ) : (
              <div className="space-y-7">
                {/* Mobile Compact Top Result */}
                <div className="md:hidden">
                  <h2 className="text-base font-bold mb-2">Top result</h2>
                  {matchedArtist ? (
                    <div
                      onClick={() => searchResults[0] && playSong(searchResults[0], searchResults, { fromSearch: true })}
                      className="flex items-center gap-3.5 p-3 rounded-2xl bg-white/[0.06] border border-white/10"
                    >
                      <img src={matchedArtist.image || searchResults[0]?.image} alt={matchedArtist.name} className="w-14 h-14 rounded-full object-cover shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-base font-bold truncate">{matchedArtist.name}</p>
                        <p className="text-xs text-[#8f9b94]">Artist</p>
                      </div>
                      <span className="px-3.5 py-2 rounded-full bg-[#1ed760] text-[#06140b] text-xs font-bold shrink-0">Play</span>
                    </div>
                  ) : (
                    <SongRow song={searchResults[0]} list={searchResults} fromSearch />
                  )}
                </div>

                {/* Desktop Top Result + Top Songs */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                  <div className="hidden md:block md:col-span-5">
                    <h2 className="text-lg font-bold mb-3">Top result</h2>
                    {matchedArtist ? (
                      <div
                        onClick={() => searchResults[0] && playSong(searchResults[0], searchResults, { fromSearch: true })}
                        className="p-5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.09] transition cursor-pointer border border-white/5"
                      >
                        <img src={matchedArtist.image || searchResults[0]?.image} alt={matchedArtist.name} className="w-24 h-24 rounded-full object-cover mb-4 shadow-lg bg-[#141916]" />
                        <p className="text-2xl font-bold truncate">{matchedArtist.name}</p>
                        <div className="flex items-center justify-between mt-2">
                          <span className="text-xs font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full bg-white/10 text-zinc-200">Artist</span>
                          <span className="px-4 py-1.5 rounded-full bg-[#1ed760] text-[#06140b] text-xs font-bold">Play top songs</span>
                        </div>
                      </div>
                    ) : (
                      <div
                        onClick={() => playSong(searchResults[0], searchResults, { fromSearch: true })}
                        className="p-5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.09] transition cursor-pointer border border-white/5"
                      >
                        <img src={searchResults[0].image} alt="" className="w-24 h-24 rounded-xl object-cover mb-4 shadow-lg" />
                        <p className="text-2xl font-bold truncate">{searchResults[0].title}</p>
                        <p className="text-sm text-[#8f9b94] mt-1 truncate">{searchResults[0].artist} &bull; {searchResults[0].album}</p>
                      </div>
                    )}
                  </div>

                  <div className="md:col-span-7">
                    <h2 className="text-lg font-bold mb-2">Songs</h2>
                    <div className="space-y-1">
                      {searchResults.slice(0, 8).map((s) => (
                        <SongRow key={s.id} song={s} list={searchResults} fromSearch />
                      ))}
                    </div>
                  </div>
                </div>

                {searchAlbums.length > 0 && (
                  <section>
                    <h2 className="text-lg font-bold mb-3">Albums</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
                      {searchAlbums.map((s) => (
                        <div
                          key={s.album}
                          onClick={() => { setQuery(s.album); runSearch(s.album); }}
                          className="bg-white/[0.03] hover:bg-white/[0.07] p-3 rounded-2xl cursor-pointer transition"
                        >
                          <img src={s.image} alt="" className="w-full aspect-square rounded-xl object-cover mb-2" />
                          <p className="text-sm font-semibold truncate">{s.album}</p>
                          <p className="text-xs text-[#8f9b94] truncate">{s.artist}</p>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {searchArtists.length > 0 && (
                  <section>
                    <h2 className="text-lg font-bold mb-3">Artists</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
                      {searchArtists.map((a) => (
                        <div
                          key={a.name}
                          onClick={() => { setQuery(a.name); runSearch(a.name); }}
                          className="bg-white/[0.03] hover:bg-white/[0.07] p-3 rounded-2xl cursor-pointer text-center transition"
                        >
                          <img src={a.image} alt="" className="w-20 h-20 mx-auto rounded-full object-cover mb-2" />
                          <p className="text-sm font-semibold truncate">{a.name}</p>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )
          ) : (
            <section>
              <h2 className="text-xl font-bold mb-4">Browse genres</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                {GENRES.map((g) => (
                  <button
                    key={g.name}
                    onClick={() => openGenre(g)}
                    className={`relative overflow-hidden h-28 rounded-2xl p-4 text-left border border-white/5 hover:border-[#1ed760]/40 transition ${g.tone}`}
                  >
                    <span className="font-semibold text-[15px] text-white relative z-10">{g.name}</span>
                    {genreArt[g.name] && (
                      <img
                        src={genreArt[g.name]}
                        alt=""
                        className="w-16 h-16 rounded-lg object-cover absolute -bottom-2 -right-2 rotate-12 shadow-lg opacity-85"
                      />
                    )}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </section>

      <section className={`page ${screen.tab === 'library' ? 'show' : ''}`}>
        <div className="px-4 md:px-8 py-4 space-y-8">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-bold">Your Library</h1>
            <button
              onClick={() => setSettingsOpen(true)}
              className="min-h-[44px] px-4 rounded-full bg-white/[0.07] border border-white/10 text-sm font-medium flex items-center gap-2 hover:bg-white/15"
            >
              <IconSettings className="w-4 h-4" /> Settings
            </button>
          </div>

          <section>
            <h2 className="text-lg font-bold mb-3">Liked Songs ({summary.likedSongs.length})</h2>
            {summary.likedSongs.length === 0 ? (
              <p className="text-sm text-[#8f9b94]">Tap the heart on any song to save it here.</p>
            ) : (
              <div className="space-y-1">{summary.likedSongs.map((s) => <SongRow key={s.id} song={s} list={summary.likedSongs} />)}</div>
            )}
          </section>

          {summary.playlists.length > 0 && (
            <section>
              <h2 className="text-lg font-bold mb-3">Playlists</h2>
              <div className="space-y-4">
                {summary.playlists.map((pl) => (
                  <div key={pl.id} className="p-4 rounded-2xl bg-white/[0.03] border border-white/5">
                    <p className="font-bold mb-2">{pl.name} ({pl.songs.length})</p>
                    <div className="space-y-1">{pl.songs.map((s) => <SongRow key={s.id} song={s} list={pl.songs} />)}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section>
            <h2 className="text-lg font-bold mb-3">Recently Played</h2>
            <div className="space-y-1">{summary.recentSongs.map((s) => <SongRow key={s.id} song={s} list={summary.recentSongs} />)}</div>
          </section>
        </div>
      </section>

      {/* LAPTOP: Full-Width Bottom Player */}
      {current && (
        <footer className="hidden md:grid grid-cols-12 items-center fixed bottom-0 left-0 right-0 z-30 h-[84px] bg-[#0c0f0d]/95 backdrop-blur-2xl border-t border-white/10 px-5 gap-4">
          <div onClick={() => go({ player: true })} className="col-span-3 flex items-center gap-3 min-w-0 cursor-pointer">
            <img src={current.image} alt="" className="w-13 h-13 rounded-lg object-cover shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate hover:underline">{current.title}</p>
              <p className="text-xs text-[#8f9b94] truncate">{current.artist}</p>
            </div>
            <button
              onClick={(e) => handleLike(current, e)}
              className={'p-2 ' + (isLiked(current.id) ? 'text-[#1ed760]' : 'text-[#7c8780] hover:text-white')}
            >
              <IconHeart filled={isLiked(current.id)} />
            </button>
          </div>

          <div className="col-span-6 flex flex-col items-center gap-1.5">
            <div className="flex items-center gap-5">
              <button onClick={() => setShuffle((s) => !s)} className={shuffle ? 'text-[#1ed760]' : 'text-[#8f9b94] hover:text-white'}><IconShuffle /></button>
              <button onClick={playPrev} className="text-white"><IconPrev /></button>
              <button onClick={togglePlay} className="w-10 h-10 rounded-full bg-[#1ed760] text-[#06140b] flex items-center justify-center hover:scale-105 transition">
                {playing ? <IconPause className="w-4 h-4" /> : <IconPlay className="w-4 h-4" />}
              </button>
              <button onClick={playNext} className="text-white"><IconNext /></button>
              <button onClick={() => setRepeat((r) => !r)} className={repeat ? 'text-[#1ed760]' : 'text-[#8f9b94] hover:text-white'}><IconRepeat /></button>
            </div>
            <div className="w-full max-w-lg flex items-center gap-2.5 text-[11px] text-[#8f9b94]">
              <span className="w-9 text-right">{fmt(currentTime)}</span>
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
                className="flex-1 accent-[#1ed760] h-1 bg-white/20 rounded-lg cursor-pointer"
              />
              <span className="w-9">{fmt(duration)}</span>
            </div>
          </div>

          <div className="col-span-3 flex items-center justify-end gap-3">
            <button onClick={() => go({ player: true, lyrics: true })} title="Lyrics & Sing Mic" className="p-2 text-[#8f9b94] hover:text-white"><IconMic /></button>
            <button onClick={() => setQueueOpen((q) => !q)} title="Queue" className={'p-2 ' + (queueOpen ? 'text-[#1ed760]' : 'text-[#8f9b94] hover:text-white')}><IconQueue /></button>
            <button onClick={() => setMuted((m) => !m)} className="text-[#8f9b94] hover:text-white"><IconVolume muted={muted || volume === 0} /></button>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={(e) => { setMuted(false); setVolume(parseFloat(e.target.value)); }}
              className="w-24 accent-[#1ed760] h-1 bg-white/20 rounded-lg cursor-pointer"
            />
          </div>
        </footer>
      )}

      {/* ANDROID / MOBILE: Mini Player */}
      {current && !screen.player && (
        <div className="mini-player md:hidden" onClick={() => go({ player: true })}>
          <img src={current.image} alt="" className="w-11 h-11 rounded-xl object-cover shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate">{current.title}</p>
            <p className="text-xs text-[#8f9b94] truncate">{current.artist}</p>
          </div>
          <button
            onClick={(e) => handleLike(current, e)}
            aria-label="Like"
            className={'min-w-[44px] min-h-[44px] flex items-center justify-center ' + (isLiked(current.id) ? 'text-[#1ed760]' : 'text-[#8f9b94]')}
          >
            <IconHeart filled={isLiked(current.id)} className="w-5 h-5" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); togglePlay(); }}
            aria-label={playing ? 'Pause' : 'Play'}
            className="min-w-[44px] min-h-[44px] rounded-full bg-[#1ed760] text-[#06140b] flex items-center justify-center shrink-0"
          >
            {playing ? <IconPause className="w-5 h-5" /> : <IconPlay className="w-5 h-5" />}
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); playNext(); }}
            aria-label="Next"
            className="min-w-[40px] min-h-[44px] flex items-center justify-center text-white"
          >
            <IconNext className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* ANDROID / MOBILE: Bottom Tabs */}
      <nav className="tabs md:hidden">
        {[
          { id: 'home', label: 'Home', Icon: IconHome },
          { id: 'search', label: 'Search', Icon: IconSearch },
          { id: 'library', label: 'Library', Icon: IconLibrary },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => { go({ tab: id, player: false, lyrics: false }); setActiveGenre(''); }}
            className={screen.tab === id ? 'active' : ''}
          >
            <Icon className="w-5 h-5" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* QUEUE DRAWER */}
      {queueOpen && (
        <div className="fixed right-0 top-0 bottom-[84px] w-80 bg-[#0f1411] border-l border-white/10 z-40 p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold">Up Next</h3>
            <button onClick={() => setQueueOpen(false)} className="text-xs text-[#8f9b94] hover:text-white">Close</button>
          </div>
          <div className="flex-1 overflow-y-auto space-y-1">
            {queue.map((s) => <SongRow key={s.id} song={s} list={queue} />)}
          </div>
        </div>
      )}

      {/* CONTEXT MENU */}
      {menu && (
        <div
          style={{ left: menu.x, top: menu.y }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-52 bg-[#141a16] border border-white/10 rounded-xl shadow-2xl py-1.5 text-sm"
        >
          <button
            onClick={() => {
              setQueue((q) => {
                const rest = q.filter((x) => x.id !== menu.song.id);
                const idx = rest.findIndex((x) => x.id === current?.id);
                rest.splice(idx >= 0 ? idx + 1 : 0, 0, menu.song);
                return rest;
              });
              setMenu(null);
            }}
            className="w-full text-left px-4 py-2.5 hover:bg-white/10"
          >
            Play next
          </button>
          <button
            onClick={() => {
              const name = window.prompt('Playlist name:', 'My Favorites');
              if (name?.trim()) setBrain(addToPlaylist(name.trim(), menu.song));
              setMenu(null);
            }}
            className="w-full text-left px-4 py-2.5 hover:bg-white/10"
          >
            Add to playlist
          </button>
          <button
            onClick={() => {
              setQuery(menu.song.album || menu.song.title);
              runSearch(menu.song.album || menu.song.title);
              setMenu(null);
            }}
            className="w-full text-left px-4 py-2.5 hover:bg-white/10"
          >
            Go to album
          </button>
          <div className="my-1 border-t border-white/10" />
          <button
            onClick={() => {
              setBrain(markNotInterested(menu.song));
              setMadeForYou((m) => m.filter((x) => x.id !== menu.song.id));
              setMenu(null);
            }}
            className="w-full text-left px-4 py-2.5 text-[#8f9b94] hover:bg-white/10"
          >
            Not interested
          </button>
          <button
            onClick={() => {
              const art = menu.song.primaryArtists?.[0] || menu.song.artist;
              setBrain(markPlayLessArtist(art));
              setMadeForYou((m) => m.filter((x) => !x.artist.toLowerCase().includes(art.toLowerCase())));
              setMenu(null);
            }}
            className="w-full text-left px-4 py-2.5 text-[#8f9b94] hover:bg-white/10"
          >
            Play less of this artist
          </button>
        </div>
      )}

      {/* SETTINGS MODAL (Minimal: Video clips, About, Send feedback) */}
      {settingsOpen && (
        <div onClick={() => setSettingsOpen(false)} className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-[#121714] border border-white/10 rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Settings</h2>
              <button onClick={() => setSettingsOpen(false)} className="text-sm text-[#8f9b94] hover:text-white">Done</button>
            </div>

            <div className="flex items-center justify-between py-2 border-b border-white/5">
              <p className="font-medium">Video clips</p>
              <button
                onClick={() => setVisualsEnabled((v) => !v)}
                className={'px-4 py-1.5 rounded-full text-xs font-bold ' + (visualsEnabled ? 'bg-[#1ed760] text-[#06140b]' : 'bg-white/10 text-[#8f9b94]')}
              >
                {visualsEnabled ? 'On' : 'Off'}
              </button>
            </div>

            <div className="py-2 border-b border-white/5">
              <p className="text-xs uppercase tracking-wider text-[#8f9b94] mb-1">About</p>
              <p className="text-sm text-[#eef3f0]">Enjoy and chill 💚 An app by Vansh Raval</p>
            </div>

            <div className="pt-1">
              <a
                href="mailto:varshaners.1628@gmail.com"
                className="block w-full text-center py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-[#1ed760]"
              >
                Send feedback
              </a>
            </div>
          </div>
        </div>
      )}

      {/* ONBOARDING */}
      {showOnboarding && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#121714] border border-white/10 rounded-3xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div>
              <h2 className="text-xl font-bold">Tune VibeZ to your taste</h2>
              <p className="text-sm text-[#8f9b94] mt-1">Pick up to 3 favourite languages and artists to start.</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-[#8f9b94] mb-2">Languages</p>
              <div className="flex flex-wrap gap-2">
                {LANGUAGES.map((l) => {
                  const active = pickLangs.includes(l);
                  return (
                    <button
                      key={l}
                      onClick={() => setPickLangs((p) => active ? p.filter((x) => x !== l) : [...p, l].slice(-3))}
                      className={'px-3.5 py-2 rounded-full text-sm font-medium transition ' + (active ? 'bg-[#1ed760] text-[#06140b]' : 'bg-white/10 text-[#eef3f0]')}
                    >
                      {l}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-[#8f9b94] mb-2">Artists</p>
              <div className="flex flex-wrap gap-2">
                {STARTER_ARTISTS.map((a) => {
                  const active = pickArtists.includes(a);
                  return (
                    <button
                      key={a}
                      onClick={() => setPickArtists((p) => active ? p.filter((x) => x !== a) : [...p, a].slice(-3))}
                      className={'px-3.5 py-2 rounded-full text-sm font-medium transition ' + (active ? 'bg-[#1ed760] text-[#06140b]' : 'bg-white/10 text-[#eef3f0]')}
                    >
                      {a}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => { setBrain(saveOnboarding(pickLangs, pickArtists)); setShowOnboarding(false); }}
                className="px-4 py-2.5 text-sm text-[#8f9b94] hover:text-white"
              >
                Skip
              </button>
              <button
                onClick={() => {
                  const b = saveOnboarding(pickLangs, pickArtists);
                  setBrain(b);
                  setShowOnboarding(false);
                  loadHomeFeeds(b);
                }}
                className="px-6 py-2.5 rounded-full bg-[#1ed760] text-[#06140b] font-bold text-sm"
              >
                Start listening
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FULL-SCREEN PLAYER (Fixed controls below scrolling lyrics; Back button via history.back) */}
      {current && screen.player && (
        <div className="player">
          <SongVisual mood={current.mood} art={current.image} playing={playing} enabled={visualsEnabled} />

          {/* Top Bar */}
          <div className="relative z-10 w-full flex items-center justify-between gap-2 shrink-0">
            <button
              onClick={() => window.history.back()}
              aria-label="Close player"
              className="min-w-[48px] min-h-[48px] rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20"
            >
              <IconChevronDown />
            </button>
            <div className="text-center min-w-0 flex-1">
              <p className="text-[10px] uppercase tracking-widest text-[#8f9b94]">Playing From</p>
              <p className="text-xs font-semibold text-white truncate">{current.album || 'VibeZ'}</p>
            </div>
            <button
              onClick={(e) => handleLike(current, e)}
              aria-label="Like"
              className={'min-w-[48px] min-h-[48px] rounded-full bg-white/10 flex items-center justify-center ' + (isLiked(current.id) ? 'text-[#1ed760]' : 'text-[#8f9b94]')}
            >
              <IconHeart filled={isLiked(current.id)} className="w-5 h-5" />
            </button>
          </div>

          {/* Middle Flexible Content (Art or Scrolling Lyrics) */}
          <div className="relative z-10 flex-1 min-h-0 w-full max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-6 items-center my-2 overflow-hidden">
            {/* Art + Title (Always visible on desktop; hidden on mobile when lyrics view is open) */}
            <div className={'md:col-span-6 w-full flex flex-col items-center justify-center ' + (screen.lyrics ? 'hidden md:flex' : 'flex')}>
              <img src={current.image} alt={current.title} className="player-art mb-4" />
              <h2 className="song-title text-xl md:text-2xl font-bold">{current.title}</h2>
              <p className="song-artists text-sm text-[#8f9b94] mt-1">{current.artist}</p>

              <p
                onClick={() => go({ lyrics: true })}
                className="md:hidden mt-3 text-center text-sm font-semibold text-white/90 min-h-[40px] px-2 line-clamp-2 cursor-pointer"
              >
                {lyricsLoading ? 'Loading lyrics...' : activeLyricIdx >= 0 ? lyrics.synced[activeLyricIdx].text : ''}
              </p>
            </div>

            {/* Scrolling Lyrics Panel (Always visible on desktop right; toggled on mobile while controls stay fixed below) */}
            <div className={'md:col-span-6 h-full min-h-0 flex flex-col overflow-hidden ' + (screen.lyrics ? 'flex' : 'hidden md:flex')}>
              {micError && (
                <div className="mb-2 px-3.5 py-2 rounded-xl bg-red-950/75 border border-red-500/30 text-xs text-red-200 shrink-0">
                  {micError}
                </div>
              )}

              {singing && (
                <div className="mb-3 p-3 rounded-2xl bg-black/55 border border-[#1ed760]/35 space-y-2 shrink-0">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#1ed760] flex items-center gap-1.5"><IconMic /> Mic Live — Sing Along</span>
                    <span className="text-[#8f9b94]">{micLevel}%</span>
                  </div>
                  <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
                    <div className="h-full bg-[#1ed760] transition-all duration-75" style={{ width: `${Math.max(4, micLevel)}%` }} />
                  </div>
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-y-auto px-2 py-3 space-y-4 text-center md:text-left">
                {lyricsLoading && <p className="text-[#8f9b94]">Loading synced lyrics...</p>}
                {!lyricsLoading && lyrics.synced.length > 0 && lyrics.synced.map((line, idx) => (
                  <p
                    key={idx}
                    ref={idx === activeLyricIdx ? activeLyricRef : null}
                    onClick={() => { if (audioRef.current) audioRef.current.currentTime = line.time; }}
                    className={
                      'cursor-pointer transition-all duration-300 ' +
                      (idx === activeLyricIdx
                        ? 'text-2xl md:text-3xl font-extrabold text-white'
                        : 'text-base md:text-lg font-medium text-white/35 hover:text-white/75')
                    }
                  >
                    {line.text}
                  </p>
                ))}
                {!lyricsLoading && lyrics.synced.length === 0 && lyrics.plain && (
                  <pre className="whitespace-pre-wrap font-sans text-base text-[#eef3f0] leading-relaxed">{lyrics.plain}</pre>
                )}
                {!lyricsLoading && lyrics.synced.length === 0 && !lyrics.plain && (
                  <p className="text-[#8f9b94] mt-10">No synced lyrics found for this track.</p>
                )}
              </div>
            </div>
          </div>

          {/* FIXED BOTTOM CONTROLS (Always stays anchored below both Cover & Scrolling Lyrics) */}
          <div className="relative z-10 w-full max-w-md mx-auto pt-2 space-y-3 shrink-0">
            {micError && !screen.lyrics && (
              <div className="px-3.5 py-2 rounded-xl bg-red-950/75 border border-red-500/30 text-xs text-red-200 text-center">
                {micError}
              </div>
            )}

            <div className="flex items-center gap-3 text-xs text-[#8f9b94]">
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
                className="flex-1 accent-[#1ed760] h-1.5 bg-white/25 rounded-lg cursor-pointer"
              />
              <span className="w-10">-{fmt(Math.max(0, duration - currentTime))}</span>
            </div>

            <div className="flex items-center justify-center gap-5">
              <button onClick={() => setShuffle((s) => !s)} className={'min-w-[44px] min-h-[44px] flex items-center justify-center ' + (shuffle ? 'text-[#1ed760]' : 'text-[#8f9b94]')}>
                <IconShuffle />
              </button>
              <button onClick={playPrev} className="min-w-[48px] min-h-[48px] flex items-center justify-center text-white">
                <IconPrev className="w-6 h-6" />
              </button>
              <button onClick={togglePlay} className="play-btn" aria-label={playing ? 'Pause' : 'Play'}>
                {playing ? <IconPause className="w-7 h-7" /> : <IconPlay className="w-7 h-7" />}
              </button>
              <button onClick={playNext} className="min-w-[48px] min-h-[48px] flex items-center justify-center text-white">
                <IconNext className="w-6 h-6" />
              </button>
              <button onClick={() => setRepeat((r) => !r)} className={'min-w-[44px] min-h-[44px] flex items-center justify-center ' + (repeat ? 'text-[#1ed760]' : 'text-[#8f9b94]')}>
                <IconRepeat />
              </button>
            </div>

            <div className="flex items-center justify-center gap-3">
              <button
                onClick={handleSingMicTap}
                className={
                  'min-h-[44px] px-4 rounded-full text-xs font-bold flex items-center gap-2 transition ' +
                  (singing ? 'bg-[#1ed760] text-[#06140b]' : 'bg-white/10 text-white hover:bg-white/20')
                }
              >
                <IconMic /> {singing ? 'Stop Mic' : 'Sing Mic'}
              </button>
              <button
                onClick={() => (screen.lyrics ? window.history.back() : go({ lyrics: true }))}
                className={'md:hidden min-h-[44px] px-4 rounded-full text-xs font-semibold flex items-center gap-2 ' + (screen.lyrics ? 'bg-[#1ed760]/20 text-[#1ed760]' : 'bg-white/10 text-white')}
              >
                <IconLyrics /> {screen.lyrics ? 'Cover' : 'Lyrics'}
              </button>
            </div>

            <div className="hidden md:flex items-center justify-center gap-3">
              <button onClick={() => setMuted((m) => !m)} className="text-[#8f9b94]">
                <IconVolume muted={muted || volume === 0} />
              </button>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.01}
                value={muted ? 0 : volume}
                onChange={(e) => { setMuted(false); setVolume(parseFloat(e.target.value)); }}
                className="w-36 accent-[#1ed760] h-1 bg-white/20 rounded-lg cursor-pointer"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
