import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { apiMusic } from './api.js';
import { rankSongs, enforceDiversity } from './utils/rankSongs.js';
import { searchMusic } from './utils/searchMusic.js';
import { isAndroidNative, VibeZNative } from './utils/nativeAudio.js';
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

const LAST_PLAY_KEY = 'vibez_last_playback';
const RECENT_SEARCH_KEY = 'vibez_recent_searches';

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

// STEP 4: Real 90-day release date filter (newest first, never invented)
const ageDays = (s) => (Date.now() - Date.parse(s.releaseDate)) / 86400000;
const filterFresh90Days = (songs = []) =>
  songs
    .filter((s) => s.releaseDate && Number.isFinite(Date.parse(s.releaseDate)) && ageDays(s) >= 0 && ageDays(s) <= 90)
    .sort((a, b) => ageDays(a) - ageDays(b));

// STEP 4: Max 1 card per album & zero duplicate songs in Home grids
const dedupeOnePerAlbum = (songs = []) => {
  const seenSong = new Set();
  const seenAlbum = new Set();
  const out = [];
  for (const s of songs) {
    if (!s?.id || seenSong.has(s.id)) continue;
    const albKey = String(s.albumId || s.album || s.id).toLowerCase().trim();
    if (seenAlbum.has(albKey)) continue;
    seenSong.add(s.id);
    seenAlbum.add(albKey);
    out.push(s);
  }
  return out;
};

const loadJson = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

// Icons
const IconHome = ({ className = 'w-5 h-5' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}><path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5z" /></svg>;
const IconSearch = ({ className = 'w-5 h-5' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.35-4.35" /></svg>;
const IconLibrary = ({ className = 'w-5 h-5' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}><path d="M4 19.5V4.5M9 19.5V4.5M14 4.5l6 15" /></svg>;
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
    <rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 19v3M8 22h8" />
  </svg>
);
const IconShuffle = ({ className = 'w-4 h-4' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}><path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" /></svg>;
const IconRepeat = ({ className = 'w-4 h-4' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}><path d="M17 1l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3" /></svg>;
const IconVolume = ({ muted = false, className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <path d="M11 5L6 9H2v6h4l5 4V5z" />
    {muted ? <path d="M23 9l-6 6M17 9l6 6" /> : <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />}
  </svg>
);
const IconQueue = ({ className = 'w-4 h-4' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}><path d="M4 6h16M4 12h12M4 18h8M17 15l4 3-4 3v-6z" /></svg>;
const IconMore = ({ className = 'w-4 h-4' }) => <svg viewBox="0 0 24 24" fill="currentColor" className={className}><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>;
const IconSettings = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);
const IconChevronDown = ({ className = 'w-5 h-5' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}><path d="M6 9l6 6 6-6" /></svg>;
const IconLyrics = ({ className = 'w-4 h-4' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}><path d="M4 6h16M4 12h12M4 18h8" /></svg>;
const IconClose = ({ className = 'w-4 h-4' }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}><path d="M18 6L6 18M6 6l12 12" /></svg>;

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
  const nativeAndroid = useMemo(() => isAndroidNative(), []);

  // STEP 2: Independent tab state + per-tab sub-page stacks
  const [activeTab, setActiveTab] = useState('home'); // 'home' | 'search' | 'library'
  const [tabStacks, setTabStacks] = useState({ home: [], search: [], library: [] });
  const [playerOpen, setPlayerOpen] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [exitToast, setExitToast] = useState(false);
  const lastBackRef = useRef(0);

  // STEP 3: Search-only state + recent searches + keyboard open detection
  const [query, setQuery] = useState('');
  const [recentSearches, setRecentSearches] = useState(() => loadJson(RECENT_SEARCH_KEY, []));
  const [searchData, setSearchData] = useState({
    artist: null,
    originalSongs: [],
    artistSongs: [],
    mixedSongs: [],
    albums: [],
    fanPlaylists: [],
    hasOriginal: true,
  });
  const [searchLoading, setSearchLoading] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  // Home & Browse state
  const [newReleases, setNewReleases] = useState([]);
  const [madeForYou, setMadeForYou] = useState([]);
  const [genreArt, setGenreArt] = useState({});
  const [homeLoading, setHomeLoading] = useState(true);
  const [playError, setPlayError] = useState('');

  const [brain, setBrain] = useState(() => loadBrain());
  const tasteScorer = useMemo(() => makeTasteScorer(brain), [brain]);
  const summary = useMemo(() => getTasteSummary(brain), [brain]);

  const [showOnboarding, setShowOnboarding] = useState(() => !brain.onboarded);
  const [pickLangs, setPickLangs] = useState(brain.prefs?.languages || []);
  const [pickArtists, setPickArtists] = useState(brain.prefs?.artists || []);

  // STEP 1: Playback state & restored session
  const restored = useMemo(() => loadJson(LAST_PLAY_KEY, null), []);
  const [queue, setQueue] = useState(() => restored?.queue || []);
  const [current, setCurrent] = useState(() => restored?.song || null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => Number(restored?.time) || 0);
  const [duration, setDuration] = useState(() => Number(restored?.song?.duration) || 0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);

  const [menu, setMenu] = useState(null);

  const [volume, setVolume] = useState(() => {
    const saved = parseFloat(localStorage.getItem('vibez_volume'));
    return isFinite(saved) && saved > 0 ? Math.min(1, Math.max(0.1, saved)) : 1;
  });
  const [muted, setMuted] = useState(false);
  const volumeRef = useRef(volume);
  const mutedRef = useRef(muted);

  const [lyrics, setLyrics] = useState({ synced: [], plain: '' });
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [singing, setSinging] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState('');

  const audioRef = useRef(null);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const currentRef = useRef(current);
  currentRef.current = current;
  const refillingRef = useRef(false);

  const micStreamRef = useRef(null);
  const micAudioRef = useRef({ ctx: null, raf: null });
  const searchInputRef = useRef(null);
  const searchReqRef = useRef(0);
  const activeLyricRef = useRef(null);
  const prevTrackRef = useRef({ song: restored?.song || null, time: Number(restored?.time) || 0, dur: Number(restored?.song?.duration) || 0 });
  const pendingSeekRef = useRef(Number(restored?.time) || 0);
  const lastSaveRef = useRef(0);

  // Refs for Android Back callback so listener always sees latest state
  const uiStateRef = useRef({});
  uiStateRef.current = { activeTab, tabStacks, playerOpen, lyricsOpen, settingsOpen, queueOpen, keyboardOpen };

  const persistPlayback = useCallback((song, time, q) => {
    if (!song?.id) return;
    try {
      localStorage.setItem(LAST_PLAY_KEY, JSON.stringify({
        song,
        time: Math.floor(time || 0),
        queue: (q || []).slice(0, 30),
      }));
    } catch {}
  }, []);

  const saveRecentSearch = useCallback((term) => {
    const t = String(term || '').trim();
    if (t.length < 2) return;
    setRecentSearches((prev) => {
      const next = [t, ...prev.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 10);
      try { localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  }, []);

  const removeRecentSearch = (term) => {
    setRecentSearches((prev) => {
      const next = prev.filter((x) => x !== term);
      try { localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const clearRecentSearches = () => {
    setRecentSearches([]);
    try { localStorage.removeItem(RECENT_SEARCH_KEY); } catch {}
  };

  // Tab sub-page helpers
  const pushTabPage = useCallback((tabName, page) => {
    setTabStacks((prev) => ({ ...prev, [tabName]: [...prev[tabName], page] }));
  }, []);

  const popTabPage = useCallback((tabName) => {
    setTabStacks((prev) => ({ ...prev, [tabName]: prev[tabName].slice(0, -1) }));
  }, []);

  const openCollectionPage = async (tabName, title, subtitle, fetcher) => {
    const pageId = String(Date.now());
    pushTabPage(tabName, { id: pageId, title, subtitle, songs: [], loading: true });
    try {
      const songs = await fetcher();
      setTabStacks((prev) => ({
        ...prev,
        [tabName]: prev[tabName].map((p) => (p.id === pageId ? { ...p, songs, loading: false } : p)),
      }));
    } catch {
      setTabStacks((prev) => ({
        ...prev,
        [tabName]: prev[tabName].map((p) => (p.id === pageId ? { ...p, loading: false } : p)),
      }));
    }
  };

  // STEP 3D: Detect mobile keyboard open via visualViewport so mini player & bottom tabs hide cleanly
  useEffect(() => {
    if (!window.visualViewport) return;
    const baseHeight = window.innerHeight;
    const onResize = () => {
      const vv = window.visualViewport;
      const isMobileWidth = window.innerWidth < 768;
      setKeyboardOpen(isMobileWidth && baseHeight - vv.height > 140);
    };
    window.visualViewport.addEventListener('resize', onResize);
    return () => window.visualViewport.removeEventListener('resize', onResize);
  }, []);

  // Sing Mic with native Android permission request first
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

  const handleSingMicTap = async () => {
    if (singing) {
      stopMic();
      return;
    }
    setMicError('');
    try {
      if (nativeAndroid) {
        const perm = await VibeZNative.requestMicPermission();
        if (!perm?.granted) {
          setMicError('Microphone permission denied. Enable it in Android App Settings, then tap Sing Mic again.');
          return;
        }
      }
      micStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      setSinging(true);
      setLyricsOpen(true);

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
      setMicError('Mic blocked. Turn it on in app/site settings, then tap again.');
    }
  };

  useEffect(() => () => stopMic(), [stopMic]);

  // STEP 1C: Proactive advance queue refill (never waits at track end)
  const refillQueueInBackground = useCallback(async (seedSong) => {
    if (!seedSong?.id || refillingRef.current) return;
    refillingRef.current = true;
    try {
      const res = await apiMusic('suggestions', {
        id: seedSong.id,
        lang: seedSong.language || 'hindi',
        mood: seedSong.mood || 'chill',
      });
      const existingIds = new Set(queueRef.current.map((s) => s.id));
      const fresh = enforceDiversity(
        rankSongs(
          (res?.songs || []).filter((s) => s?.streamUrl && !existingIds.has(s.id)),
          '',
          tasteScorer
        )
      ).slice(0, 15);

      if (fresh.length) {
        setQueue((prev) => [...prev, ...fresh]);
        if (nativeAndroid) {
          VibeZNative.appendTracks({ tracks: fresh }).catch(() => {});
        }
      }
    } catch {}
    refillingRef.current = false;
  }, [nativeAndroid, tasteScorer]);

  // STEP 1E & STEP 2B: Native Android Event Bridges (Playback sync, queue refill, Back button priority)
  useEffect(() => {
    if (!nativeAndroid) return;
    let subState, subRefill, subErr, subBack;

    (async () => {
      subState = await VibeZNative.addListener('playbackState', (ev) => {
        setPlaying(Boolean(ev.playing));
        if (isFinite(ev.currentTime)) setCurrentTime(ev.currentTime);
        if (isFinite(ev.duration) && ev.duration > 0) setDuration(ev.duration);

        if (ev.trackId && ev.trackId !== currentRef.current?.id) {
          const match = queueRef.current.find((s) => s.id === ev.trackId);
          if (match) {
            if (prevTrackRef.current.song && prevTrackRef.current.song.id !== match.id) {
              recordInteraction(prevTrackRef.current.song, prevTrackRef.current.time, prevTrackRef.current.dur);
            }
            setCurrent(match);
            setBrain(recordPlay(match));
            prevTrackRef.current = { song: match, time: 0, dur: match.duration || 0 };
            persistPlayback(match, 0, queueRef.current);
          }
        } else if (currentRef.current && Date.now() - lastSaveRef.current > 3000) {
          lastSaveRef.current = Date.now();
          persistPlayback(currentRef.current, ev.currentTime || 0, queueRef.current);
        }
      });

      subRefill = await VibeZNative.addListener('needMoreQueue', () => {
        if (currentRef.current) refillQueueInBackground(currentRef.current);
      });

      subErr = await VibeZNative.addListener('playbackError', (ev) => {
        setPlayError(ev?.message || "Couldn't play this track.");
      });

      // STEP 2B: Exact Android Back Priority
      subBack = await VibeZNative.addListener('backButton', () => {
        const s = uiStateRef.current;
        // 1. Close keyboard
        if (document.activeElement && document.activeElement.tagName === 'INPUT') {
          document.activeElement.blur();
          return;
        }
        // 2. Close lyrics
        if (s.lyricsOpen) {
          setLyricsOpen(false);
          stopMic();
          return;
        }
        // 3. Close player or overlays
        if (s.settingsOpen) { setSettingsOpen(false); return; }
        if (s.queueOpen) { setQueueOpen(false); return; }
        if (s.playerOpen) { setPlayerOpen(false); stopMic(); return; }
        // 4. Previous page inside current tab
        if (s.tabStacks[s.activeTab]?.length > 0) {
          popTabPage(s.activeTab);
          return;
        }
        // 5. From Search or Library root -> Home
        if (s.activeTab !== 'home') {
          setActiveTab('home');
          return;
        }
        // 6. On Home root -> Double-back-to-exit
        const now = Date.now();
        if (now - lastBackRef.current < 2000) {
          VibeZNative.exitApp();
        } else {
          lastBackRef.current = now;
          setExitToast(true);
          setTimeout(() => setExitToast(false), 2000);
        }
      });
    })();

    return () => {
      subState?.remove();
      subRefill?.remove();
      subErr?.remove();
      subBack?.remove();
    };
  }, [nativeAndroid, persistPlayback, refillQueueInBackground, popTabPage, stopMic]);

  // Hydrate restored track on cold launch (paused)
  useEffect(() => {
    if (!restored?.song?.streamUrl) return;
    if (nativeAndroid) {
      const q = restored.queue?.length ? restored.queue : [restored.song];
      const idx = Math.max(0, q.findIndex((s) => s.id === restored.song.id));
      VibeZNative.setQueue({
        tracks: q,
        startIndex: idx,
        startSec: Math.floor(restored.time || 0),
        autoPlay: false,
      }).catch(() => {});
    } else if (audioRef.current && !audioRef.current.src) {
      audioRef.current.src = restored.song.streamUrl;
      audioRef.current.preload = 'metadata';
    }
  }, [nativeAndroid]);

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
    if (nativeAndroid) VibeZNative.setModes({ shuffle, repeat }).catch(() => {});
  }, [shuffle, repeat, nativeAndroid]);

  useEffect(() => {
    const close = () => setMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  // Load Home feeds (STEP 4: deduplicated, max 1 card per album, real 90-day New releases)
  const loadHomeFeeds = useCallback(async (currentBrain = brain) => {
    setHomeLoading(true);
    const scorer = makeTasteScorer(currentBrain);
    const sum = getTasteSummary(currentBrain);
    try {
      const [trendRes, seedRes] = await Promise.all([
        apiMusic('trending', { lang: sum.topLanguage || 'hindi' }),
        sum.topArtist ? apiMusic('search', { q: sum.topArtist, n: 15 }) : Promise.resolve({ songs: [] }),
      ]);
      const allTrend = rankSongs(trendRes?.songs || [], '', scorer);

      // Real 90-day new releases (max 1 card per album, newest first)
      const fresh90 = dedupeOnePerAlbum(filterFresh90Days(allTrend));
      setNewReleases(fresh90);

      const recentIds = new Set((sum.recentSongs || []).slice(0, 5).map((s) => s.id));
      const familiar = rankSongs(seedRes?.songs || [], '', scorer).filter((s) => !recentIds.has(s.id));
      const discovery = allTrend.filter((s) => !recentIds.has(s.id) && !familiar.some((f) => f.id === s.id));
      const mixed = dedupeOnePerAlbum(enforceDiversity([...familiar.slice(0, 10), ...discovery.slice(0, 8)]));
      setMadeForYou(mixed.length ? mixed : dedupeOnePerAlbum(allTrend).slice(0, 10));
    } catch {}
    setHomeLoading(false);
  }, []);

  useEffect(() => {
    loadHomeFeeds(brain);
  }, []);

  useEffect(() => {
    if (activeTab !== 'search' || Object.keys(genreArt).length) return;
    GENRES.forEach((g) => {
      apiMusic('search', { q: g.query, n: 2 }).then((res) => {
        if (res?.songs?.[0]?.image) setGenreArt((prev) => ({ ...prev, [g.name]: res.songs[0].image }));
      }).catch(() => {});
    });
  }, [activeTab]);

  // 400ms debounced Search inside Search tab only
  useEffect(() => {
    if (activeTab !== 'search') return;
    const q = query.trim();
    if (q.length < 2) {
      setSearchData({ artist: null, originalSongs: [], artistSongs: [], mixedSongs: [], albums: [], fanPlaylists: [], hasOriginal: true });
      setSearchLoading(false);
      return;
    }
    const reqId = ++searchReqRef.current;
    setSearchLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await searchMusic(q, tasteScorer);
        if (reqId !== searchReqRef.current) return;
        setSearchData(res);
      } catch {}
      if (reqId === searchReqRef.current) setSearchLoading(false);
    }, 400);
    return () => clearTimeout(timer);
  }, [query, activeTab]);

  // Fetch synced lyrics whenever current track changes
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
  }, [activeLyricIdx, playerOpen, lyricsOpen]);

  // STEP 1: Play song + load full prepared queue into Native ExoPlayer (Android) or persistent <audio> (Windows/Web)
  const playSong = useCallback((song, list = null, opts = {}) => {
    if (!song?.streamUrl) return;
    setPlayError('');
    pendingSeekRef.current = 0;

    if (opts.fromSearch && query.trim()) saveRecentSearch(query.trim());

    const isSame = currentRef.current?.id === song.id;
    if (isSame && !opts.forceRestart) {
      if (!playing) {
        if (nativeAndroid) VibeZNative.play();
        else if (audioRef.current) { enforceAudioVolume(); audioRef.current.play().catch(() => {}); }
      } else {
        setPlayerOpen(true);
      }
      return;
    }

    const isReplay = prevTrackRef.current.song?.id === song.id;
    if (prevTrackRef.current.song && !isReplay) {
      recordInteraction(prevTrackRef.current.song, prevTrackRef.current.time, prevTrackRef.current.dur);
    }

    let nextQueue = list?.length
      ? enforceDiversity(rankSongs(list, '', tasteScorer))
      : queueRef.current.length
        ? queueRef.current
        : [song];

    if (opts.fromSearch) {
      nextQueue = [song];
    } else if (!nextQueue.some((x) => x.id === song.id)) {
      nextQueue = [song, ...nextQueue];
    }

    const startIdx = Math.max(0, nextQueue.findIndex((x) => x.id === song.id));
    setQueue(nextQueue);
    setCurrent(song);
    setCurrentTime(0);
    setDuration(song.duration || 0);
    setBrain(recordPlay(song, { fromSearch: Boolean(opts.fromSearch), isReplay }));
    prevTrackRef.current = { song, time: 0, dur: song.duration || 0 };
    persistPlayback(song, 0, nextQueue);

    if (nativeAndroid) {
      VibeZNative.setQueue({ tracks: nextQueue, startIndex: startIdx, startSec: 0, autoPlay: true }).catch(() => {});
    } else if (audioRef.current) {
      const a = audioRef.current;
      enforceAudioVolume();
      a.src = song.streamUrl;
      a.load();
      enforceAudioVolume();
      a.play()
        .then(() => { enforceAudioVolume(); setPlaying(true); })
        .catch(() => { setPlaying(false); setPlayError("Couldn't play this track."); });
    }

    // Proactively prepare similar songs in advance so transitions never wait on network
    if (opts.fromSearch || nextQueue.length - startIdx <= 4) {
      refillQueueInBackground(song);
    }
  }, [nativeAndroid, playing, query, saveRecentSearch, tasteScorer, persistPlayback, enforceAudioVolume, refillQueueInBackground]);

  const togglePlay = useCallback(() => {
    if (!currentRef.current) return;
    if (nativeAndroid) {
      if (playing) VibeZNative.pause();
      else VibeZNative.play();
      return;
    }
    const a = audioRef.current;
    if (!a) return;
    if (!a.paused) {
      a.pause();
      setPlaying(false);
      persistPlayback(currentRef.current, a.currentTime, queueRef.current);
    } else {
      if (!a.src && currentRef.current.streamUrl) a.src = currentRef.current.streamUrl;
      enforceAudioVolume();
      a.play().then(() => { enforceAudioVolume(); setPlaying(true); setPlayError(''); }).catch(() => setPlayError("Couldn't play this track."));
    }
  }, [nativeAndroid, playing, persistPlayback, enforceAudioVolume]);

  const playNext = useCallback(() => {
    if (nativeAndroid) {
      VibeZNative.next();
      return;
    }
    const list = queueRef.current.length ? queueRef.current : madeForYou;
    if (!list.length || !currentRef.current) return;
    if (shuffle) {
      playSong(list[Math.floor(Math.random() * list.length)], list, { forceRestart: true });
      return;
    }
    const idx = list.findIndex((s) => s.id === currentRef.current.id);
    const nextIdx = (idx + 1) % list.length;
    playSong(list[nextIdx], list, { forceRestart: true });
  }, [nativeAndroid, madeForYou, shuffle, playSong]);

  const playPrev = useCallback(() => {
    if (nativeAndroid) {
      VibeZNative.prev();
      return;
    }
    const a = audioRef.current;
    if (a && a.currentTime > 3) {
      a.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const list = queueRef.current.length ? queueRef.current : madeForYou;
    if (!list.length || !currentRef.current) return;
    const idx = list.findIndex((s) => s.id === currentRef.current.id);
    playSong(list[(idx - 1 + list.length) % list.length], list, { forceRestart: true });
  }, [nativeAndroid, madeForYou, playSong]);

  const seekTo = (sec) => {
    setCurrentTime(sec);
    if (nativeAndroid) VibeZNative.seekTo({ seconds: sec });
    else if (audioRef.current) audioRef.current.currentTime = sec;
  };

  // Laptop Keyboard Shortcuts (Windows/Desktop only)
  useEffect(() => {
    if (nativeAndroid) return;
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
        setActiveTab('search');
        setTimeout(() => searchInputRef.current?.focus(), 60);
      } else if (e.key === 'ArrowRight') {
        seekTo(Math.min(duration || 0, currentTime + 5));
      } else if (e.key === 'ArrowLeft') {
        seekTo(Math.max(0, currentTime - 5));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nativeAndroid, togglePlay, duration, currentTime]);

  // Web / Desktop Media Session API (Android uses Native MediaSession inside VibeZAudioService)
  useEffect(() => {
    if (nativeAndroid || !('mediaSession' in navigator) || !current) return;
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
        if (d.seekTime != null) seekTo(d.seekTime);
      });
    } catch {}
  }, [nativeAndroid, current, playing, togglePlay, playPrev, playNext]);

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

  const heroTrack = madeForYou[0] || newReleases[0];

  const SongRow = ({ song, list, fromSearch = false }) => (
    <div
      onClick={() => playSong(song, list, { fromSearch })}
      onContextMenu={(e) => openContextMenu(e, song)}
      className={
        'song-row group flex items-center gap-3.5 px-3 min-h-[58px] cursor-pointer transition ' +
        (current?.id === song.id ? 'border-[#1ed760]/40 bg-[#1ed760]/12' : 'hover:bg-white/[0.06]')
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

  const renderTabSubPage = (tabName) => {
    const stack = tabStacks[tabName];
    if (!stack.length) return null;
    const page = stack[stack.length - 1];
    return (
      <div className="px-4 md:px-8 py-4 space-y-5">
        <div className="flex items-center gap-3">
          <button
            onClick={() => popTabPage(tabName)}
            className="min-h-[44px] px-4 rounded-full bg-white/10 text-xs font-semibold hover:bg-white/20"
          >
            &larr; Back
          </button>
          <div className="min-w-0">
            <h2 className="text-xl font-bold truncate">{page.title}</h2>
            {page.subtitle && <p className="text-xs text-[#8f9b94] truncate">{page.subtitle}</p>}
          </div>
        </div>
        {page.loading ? (
          <div className="space-y-2">{[1, 2, 3, 4, 5].map((n) => <SongRowSkeleton key={n} />)}</div>
        ) : page.songs.length === 0 ? (
          <p className="text-sm text-[#8f9b94]">No playable tracks found here.</p>
        ) : (
          <div className="song-stack">
            {page.songs.map((s) => <SongRow key={s.id} song={s} list={page.songs} />)}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#090b0a] text-[#eef3f0] text-[15px]">
      {/* SINGLE PERSISTENT WEB/DESKTOP AUDIO ELEMENT (Android uses Native ExoPlayer Service) */}
      {!nativeAndroid && (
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
            if (current && audioRef.current) persistPlayback(current, audioRef.current.currentTime, queue);
          }}
          onError={() => {
            setPlaying(false);
            if (queueRef.current.length > 1) playNext();
            else if (current) setPlayError("Couldn't play this track.");
          }}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            setCurrentTime(t);
            prevTrackRef.current.time = t;
            prevTrackRef.current.dur = e.currentTarget.duration || current?.duration || 0;
            if (current && Date.now() - lastSaveRef.current > 2000) {
              lastSaveRef.current = Date.now();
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
      )}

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
              onClick={() => setActiveTab(id)}
              className={
                'flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[15px] font-medium transition ' +
                (activeTab === id ? 'bg-white/10 text-[#1ed760]' : 'text-[#8f9b94] hover:text-white hover:bg-white/5')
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

      {/* STEP 3A: Top Header on Home/Library ONLY (Logo + Search Icon, NEVER Search Input) */}
      {activeTab !== 'search' && (
        <header className="app-header">
          <div className="flex items-center gap-2.5">
            <img src="/logo.svg" alt="VibeZ" className="w-8 h-8 rounded-lg md:hidden" />
            <span className="font-bold text-lg tracking-tight">
              {activeTab === 'home' ? 'VibeZ' : 'Your Library'}
            </span>
          </div>
          {activeTab === 'home' ? (
            <button
              onClick={() => {
                setActiveTab('search');
                setTimeout(() => searchInputRef.current?.focus(), 100);
              }}
              aria-label="Open Search"
              className="min-w-[44px] min-h-[44px] rounded-full bg-white/[0.07] border border-white/10 flex items-center justify-center text-white hover:border-[#1ed760]/50"
            >
              <IconSearch className="w-5 h-5" />
            </button>
          ) : (
            <button
              onClick={() => setSettingsOpen(true)}
              className="min-h-[44px] px-4 rounded-full bg-white/[0.07] border border-white/10 text-sm font-medium flex items-center gap-2 hover:bg-white/15"
            >
              <IconSettings className="w-4 h-4" /> Settings
            </button>
          )}
        </header>
      )}

      {/* TAB 1: HOME (Mounted permanently — preserves scroll & sub-page history) */}
      <section className={`page ${activeTab === 'home' ? 'show' : ''}`}>
        {tabStacks.home.length > 0 ? renderTabSubPage('home') : (
          <div className="px-4 md:px-8 py-4 space-y-8">
            {playError && current && (
              <div className="px-4 py-3 rounded-xl bg-red-950/60 border border-red-500/30 flex items-center justify-between text-sm">
                <span className="text-red-200">{playError}</span>
                <button onClick={() => playSong(current, queue, { forceRestart: true })} className="px-3.5 py-1.5 rounded-full bg-white text-black text-xs font-bold">
                  Retry
                </button>
              </div>
            )}

            {homeLoading && !heroTrack ? (
              <div className="space-y-2">{[1, 2, 3, 4, 5].map((n) => <SongRowSkeleton key={n} />)}</div>
            ) : heroTrack && (
              <section className="rounded-3xl border border-white/10 bg-gradient-to-br from-[#131d17] via-[#0e1310] to-[#0a0c0b] p-5 md:p-7">
                <div className="flex flex-col sm:flex-row gap-5 items-center sm:items-end">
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
                <div className="song-stack">
                  {summary.recentSongs.slice(0, 6).map((s) => (
                    <SongRow key={s.id} song={s} list={summary.recentSongs} />
                  ))}
                </div>
              </section>
            )}

            {/* Made for you: deduplicated, max 1 card per album */}
            <section>
              <div className="mb-3">
                <h2 className="text-xl font-bold">Made for you</h2>
                <p className="text-xs text-[#8f9b94] mt-0.5">{summary.reason}</p>
              </div>
              {homeLoading && !madeForYou.length ? (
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

            {/* STEP 4C: New Releases — ONLY shown when real 90-day releases exist (never empty container) */}
            {newReleases.length > 0 && (
              <section>
                <div className="mb-3">
                  <h2 className="text-xl font-bold">New releases</h2>
                  <p className="text-xs text-[#8f9b94] mt-0.5">Last 90 days &bull; Newest first</p>
                </div>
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
              </section>
            )}
          </div>
        )}
      </section>

      {/* TAB 2: SEARCH (Dedicated Search Input, Full-Page Recent Searches, Ordered Results + Fan Playlists) */}
      <section className={`page search-page ${activeTab === 'search' ? 'show' : ''}`}>
        {tabStacks.search.length > 0 ? renderTabSubPage('search') : (
          <div className="px-4 md:px-8 py-2 space-y-6">
            {/* Search Input lives ONLY inside Search Tab */}
            <div className="sticky top-0 z-20 bg-[#090b0a]/95 backdrop-blur-md py-2 flex items-center gap-2">
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && query.trim()) {
                    saveRecentSearch(query.trim());
                    e.currentTarget.blur();
                  }
                }}
                placeholder="Search movies, songs, artists, albums..."
                className="search-input"
              />
              {query && (
                <button
                  onClick={() => { setQuery(''); searchInputRef.current?.focus(); }}
                  aria-label="Clear search"
                  className="min-w-[44px] min-h-[44px] rounded-full bg-white/10 flex items-center justify-center text-[#8f9b94] hover:text-white"
                >
                  <IconClose />
                </button>
              )}
            </div>

            {query.trim().length < 2 ? (
              <div className="space-y-7">
                {/* STEP 3B: Persistent Recent Searches */}
                {recentSearches.length > 0 && (
                  <section>
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="text-base font-bold">Recent searches</h2>
                      <button onClick={clearRecentSearches} className="text-xs font-semibold text-[#1ed760]">
                        Clear all
                      </button>
                    </div>
                    <div className="space-y-1">
                      {recentSearches.map((term) => (
                        <div key={term} className="flex items-center justify-between px-3 min-h-[48px] rounded-xl bg-white/[0.03] hover:bg-white/[0.06]">
                          <button
                            onClick={() => setQuery(term)}
                            className="flex-1 text-left text-sm text-[#eef3f0] truncate py-2"
                          >
                            {term}
                          </button>
                          <button
                            onClick={() => removeRecentSearch(term)}
                            aria-label={`Remove ${term}`}
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#8f9b94] hover:text-white"
                          >
                            <IconClose />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Browse Genres */}
                <section>
                  <h2 className="text-lg font-bold mb-3">Browse genres</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                    {GENRES.map((g) => (
                      <button
                        key={g.name}
                        onClick={() =>
                          openCollectionPage('search', g.name, 'Genre mix', async () => {
                            const res = await apiMusic('search', { q: g.query, n: 25 });
                            return enforceDiversity(rankSongs(res?.songs || [], g.name, tasteScorer));
                          })
                        }
                        className={`relative overflow-hidden h-28 rounded-2xl p-4 text-left border border-white/5 hover:border-[#1ed760]/40 transition ${g.tone}`}
                      >
                        <span className="font-semibold text-[15px] text-white relative z-10">{g.name}</span>
                        {genreArt[g.name] && (
                          <img src={genreArt[g.name]} alt="" className="w-16 h-16 rounded-lg object-cover absolute -bottom-2 -right-2 rotate-12 shadow-lg opacity-85" />
                        )}
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            ) : searchLoading ? (
              <div className="space-y-2">{[1, 2, 3, 4, 5, 6].map((n) => <SongRowSkeleton key={n} />)}</div>
            ) : (
              <div className="space-y-7">
                {!searchData.hasOriginal && searchData.mixedSongs.length > 0 && (
                  <div className="px-4 py-3 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-[#8f9b94]">
                    No original release found for &quot;{query}&quot; — showing mixed results.
                  </div>
                )}

                {!searchData.hasOriginal && searchData.mixedSongs.length === 0 && searchData.albums.length === 0 && searchData.fanPlaylists.length === 0 && (
                  <div className="text-center py-14 text-[#8f9b94]">
                    <p className="text-lg font-semibold text-white">No results for &quot;{query}&quot;</p>
                    <p className="text-sm mt-1">Try another movie, song, or artist name.</p>
                  </div>
                )}

                {/* 1. Original Movie / Album Songs */}
                {searchData.originalSongs.length > 0 && (
                  <section>
                    <h2 className="text-lg font-bold mb-2.5">Original movie &amp; album songs</h2>
                    <div className="song-stack">
                      {searchData.originalSongs.slice(0, 8).map((s) => (
                        <SongRow key={s.id} song={s} list={searchData.originalSongs} fromSearch />
                      ))}
                    </div>
                  </section>
                )}

                {/* 2. Original Artist & Top Songs */}
                {searchData.artist && searchData.artistSongs.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="text-lg font-bold">Original artist songs</h2>
                    <div
                      onClick={() => playSong(searchData.artistSongs[0], searchData.artistSongs, { fromSearch: true })}
                      className="flex items-center gap-3.5 p-3 rounded-2xl bg-white/[0.06] border border-white/10 cursor-pointer"
                    >
                      <img src={searchData.artist.image || searchData.artistSongs[0]?.image} alt={searchData.artist.name} className="w-14 h-14 rounded-full object-cover shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-base font-bold truncate">{searchData.artist.name}</p>
                        <p className="text-xs text-[#8f9b94]">Verified Artist</p>
                      </div>
                      <span className="px-4 py-2 rounded-full bg-[#1ed760] text-[#06140b] text-xs font-bold shrink-0">Play</span>
                    </div>
                    <div className="song-stack">
                      {searchData.artistSongs.slice(0, 8).map((s) => (
                        <SongRow key={s.id} song={s} list={searchData.artistSongs} fromSearch />
                      ))}
                    </div>
                  </section>
                )}

                {/* Fallback Mixed Results */}
                {!searchData.hasOriginal && searchData.mixedSongs.length > 0 && (
                  <section>
                    <h2 className="text-lg font-bold mb-2.5">Mixed results</h2>
                    <div className="song-stack">
                      {searchData.mixedSongs.slice(0, 10).map((s) => (
                        <SongRow key={s.id} song={s} list={searchData.mixedSongs} fromSearch />
                      ))}
                    </div>
                  </section>
                )}

                {/* 3. Albums */}
                {searchData.albums.length > 0 && (
                  <section>
                    <h2 className="text-lg font-bold mb-3">Albums</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
                      {searchData.albums.map((alb) => (
                        <div
                          key={alb.id}
                          onClick={() => {
                            saveRecentSearch(query);
                            openCollectionPage('search', alb.title, alb.artist || 'Album', async () => {
                              const res = await apiMusic('albumSongs', { albumId: alb.id });
                              if (res?.songs?.length) return res.songs;
                              const fb = await apiMusic('search', { q: alb.title, n: 15 });
                              return rankSongs(fb?.songs || [], alb.title, tasteScorer);
                            });
                          }}
                          className="bg-white/[0.03] hover:bg-white/[0.07] p-3 rounded-2xl cursor-pointer transition border border-white/5"
                        >
                          <img src={alb.image} alt="" className="w-full aspect-square rounded-xl object-cover mb-2 bg-[#141916]" />
                          <p className="text-sm font-semibold truncate">{alb.title}</p>
                          <p className="text-xs text-[#8f9b94] truncate">{alb.artist || alb.year}</p>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* 4. Fan Playlists (clearly labelled) */}
                {searchData.fanPlaylists.length > 0 && (
                  <section>
                    <div className="mb-3">
                      <h2 className="text-lg font-bold">Fan playlists</h2>
                      <p className="text-xs text-[#8f9b94]">User-curated mixes &amp; playlists</p>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
                      {searchData.fanPlaylists.map((pl) => (
                        <div
                          key={pl.id}
                          onClick={() => {
                            saveRecentSearch(query);
                            openCollectionPage('search', pl.title, 'Fan playlist', async () => {
                              const res = await apiMusic('playlistSongs', { playlistId: pl.id });
                              return res?.songs || [];
                            });
                          }}
                          className="bg-white/[0.03] hover:bg-white/[0.07] p-3 rounded-2xl cursor-pointer transition border border-white/5"
                        >
                          <img src={pl.image} alt="" className="w-full aspect-square rounded-xl object-cover mb-2 bg-[#141916]" />
                          <p className="text-sm font-semibold truncate">{pl.title}</p>
                          <p className="text-[11px] text-[#1ed760] truncate">Fan playlist</p>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* TAB 3: LIBRARY (Liked Songs live ONLY here + Playlists + Recently Played) */}
      <section className={`page ${activeTab === 'library' ? 'show' : ''}`}>
        {tabStacks.library.length > 0 ? renderTabSubPage('library') : (
          <div className="px-4 md:px-8 py-4 space-y-8">
            <section>
              <h2 className="text-lg font-bold mb-3">Liked Songs ({summary.likedSongs.length})</h2>
              {summary.likedSongs.length === 0 ? (
                <p className="text-sm text-[#8f9b94]">Tap the heart on any song to save it here.</p>
              ) : (
                <div className="song-stack">{summary.likedSongs.map((s) => <SongRow key={s.id} song={s} list={summary.likedSongs} />)}</div>
              )}
            </section>

            {summary.playlists.length > 0 && (
              <section>
                <h2 className="text-lg font-bold mb-3">Playlists</h2>
                <div className="space-y-3">
                  {summary.playlists.map((pl) => (
                    <div
                      key={pl.id}
                      onClick={() => pushTabPage('library', { id: pl.id, title: pl.name, subtitle: `${pl.songs.length} songs`, songs: pl.songs, loading: false })}
                      className="p-4 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/5 cursor-pointer flex items-center justify-between"
                    >
                      <span className="font-semibold">{pl.name}</span>
                      <span className="text-xs text-[#8f9b94]">{pl.songs.length} songs &rarr;</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section>
              <h2 className="text-lg font-bold mb-3">Recently Played</h2>
              <div className="song-stack">{summary.recentSongs.map((s) => <SongRow key={s.id} song={s} list={summary.recentSongs} />)}</div>
            </section>
          </div>
        )}
      </section>

      {/* LAPTOP / WINDOWS: Full-Width Bottom Player */}
      {current && (
        <footer className="hidden md:grid grid-cols-12 items-center fixed bottom-0 left-0 right-0 z-30 h-[84px] bg-[#0c0f0d]/95 backdrop-blur-2xl border-t border-white/10 px-5 gap-4">
          <div onClick={() => setPlayerOpen(true)} className="col-span-3 flex items-center gap-3 min-w-0 cursor-pointer">
            <img src={current.image} alt="" className="w-13 h-13 rounded-lg object-cover shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate hover:underline">{current.title}</p>
              <p className="text-xs text-[#8f9b94] truncate">{current.artist}</p>
            </div>
            <button onClick={(e) => handleLike(current, e)} className={'p-2 ' + (isLiked(current.id) ? 'text-[#1ed760]' : 'text-[#7c8780] hover:text-white')}>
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
                onChange={(e) => seekTo(parseFloat(e.target.value))}
                className="flex-1 accent-[#1ed760] h-1 bg-white/20 rounded-lg cursor-pointer"
              />
              <span className="w-9">{fmt(duration)}</span>
            </div>
          </div>

          <div className="col-span-3 flex items-center justify-end gap-3">
            <button onClick={() => { setPlayerOpen(true); setLyricsOpen(true); }} title="Lyrics & Sing Mic" className="p-2 text-[#8f9b94] hover:text-white"><IconMic /></button>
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

      {/* ANDROID / MOBILE: Mini Player & Bottom Tabs (hidden while keyboard is open) */}
      {current && !playerOpen && !keyboardOpen && (
        <div className="mini-player md:hidden" onClick={() => setPlayerOpen(true)}>
          <img src={current.image} alt="" className="w-11 h-11 rounded-xl object-cover shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate">{current.title}</p>
            <p className="text-xs text-[#8f9b94] truncate">{current.artist}</p>
          </div>
          <button onClick={(e) => handleLike(current, e)} aria-label="Like" className={'min-w-[44px] min-h-[44px] flex items-center justify-center ' + (isLiked(current.id) ? 'text-[#1ed760]' : 'text-[#8f9b94]')}>
            <IconHeart filled={isLiked(current.id)} className="w-5 h-5" />
          </button>
          <button onClick={(e) => { e.stopPropagation(); togglePlay(); }} aria-label={playing ? 'Pause' : 'Play'} className="min-w-[44px] min-h-[44px] rounded-full bg-[#1ed760] text-[#06140b] flex items-center justify-center shrink-0">
            {playing ? <IconPause className="w-5 h-5" /> : <IconPlay className="w-5 h-5" />}
          </button>
          <button onClick={(e) => { e.stopPropagation(); playNext(); }} aria-label="Next" className="min-w-[40px] min-h-[44px] flex items-center justify-center text-white">
            <IconNext className="w-5 h-5" />
          </button>
        </div>
      )}

      {!keyboardOpen && (
        <nav className="tabs md:hidden">
          {[
            { id: 'home', label: 'Home', Icon: IconHome },
            { id: 'search', label: 'Search', Icon: IconSearch },
            { id: 'library', label: 'Library', Icon: IconLibrary },
          ].map(({ id, label, Icon }) => (
            <button key={id} onClick={() => setActiveTab(id)} className={activeTab === id ? 'active' : ''}>
              <Icon className="w-5 h-5" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      )}

      {/* Double-back-to-exit toast on Home root */}
      {exitToast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full bg-[#151c18] border border-[#1ed760]/40 text-xs font-semibold text-white shadow-2xl">
          Press back again to exit
        </div>
      )}

      {/* QUEUE DRAWER */}
      {queueOpen && (
        <div className="fixed right-0 top-0 bottom-[84px] w-80 bg-[#0f1411] border-l border-white/10 z-40 p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold">Up Next ({queue.length})</h3>
            <button onClick={() => setQueueOpen(false)} className="text-xs text-[#8f9b94] hover:text-white">Close</button>
          </div>
          <div className="flex-1 overflow-y-auto song-stack">
            {queue.map((s) => <SongRow key={s.id} song={s} list={queue} />)}
          </div>
        </div>
      )}

      {/* CONTEXT MENU */}
      {menu && (
        <div style={{ left: menu.x, top: menu.y }} onClick={(e) => e.stopPropagation()} className="fixed z-50 w-52 bg-[#141a16] border border-white/10 rounded-xl shadow-2xl py-1.5 text-sm">
          <button
            onClick={() => {
              setQueue((q) => {
                const rest = q.filter((x) => x.id !== menu.song.id);
                const idx = rest.findIndex((x) => x.id === current?.id);
                rest.splice(idx >= 0 ? idx + 1 : 0, 0, menu.song);
                return rest;
              });
              if (nativeAndroid) VibeZNative.appendTracks({ tracks: [menu.song] }).catch(() => {});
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
              setActiveTab('search');
              setQuery(menu.song.album || menu.song.title);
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

      {/* SETTINGS MODAL */}
      {settingsOpen && (
        <div onClick={() => setSettingsOpen(false)} className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-[#121714] border border-white/10 rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Settings</h2>
              <button onClick={() => setSettingsOpen(false)} className="text-sm text-[#8f9b94] hover:text-white">Done</button>
            </div>
            <div className="py-2 border-b border-white/5">
              <p className="text-xs uppercase tracking-wider text-[#8f9b94] mb-1">About</p>
              <p className="text-sm text-[#eef3f0]">Enjoy and chill 💚 An app by Vansh Raval</p>
            </div>
            <div className="pt-1">
              <a href="mailto:varshaners.1628@gmail.com" className="block w-full text-center py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-[#1ed760]">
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
                    <button key={l} onClick={() => setPickLangs((p) => active ? p.filter((x) => x !== l) : [...p, l].slice(-3))} className={'px-3.5 py-2 rounded-full text-sm font-medium transition ' + (active ? 'bg-[#1ed760] text-[#06140b]' : 'bg-white/10 text-[#eef3f0]')}>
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
                    <button key={a} onClick={() => setPickArtists((p) => active ? p.filter((x) => x !== a) : [...p, a].slice(-3))} className={'px-3.5 py-2 rounded-full text-sm font-medium transition ' + (active ? 'bg-[#1ed760] text-[#06140b]' : 'bg-white/10 text-[#eef3f0]')}>
                      {a}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button onClick={() => { setBrain(saveOnboarding(pickLangs, pickArtists)); setShowOnboarding(false); }} className="px-4 py-2.5 text-sm text-[#8f9b94] hover:text-white">Skip</button>
              <button onClick={() => { const b = saveOnboarding(pickLangs, pickArtists); setBrain(b); setShowOnboarding(false); loadHomeFeeds(b); }} className="px-6 py-2.5 rounded-full bg-[#1ed760] text-[#06140b] font-bold text-sm">
                Start listening
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 5: FULL-SCREEN PLAYER (Near-black ambient green glow, sharp cover, frosted glass controls, readable lyrics) */}
      {current && playerOpen && (
        <div className="player">
          {/* Top Bar */}
          <div className="w-full flex items-center justify-between gap-2 shrink-0">
            <button onClick={() => { setPlayerOpen(false); setLyricsOpen(false); stopMic(); }} aria-label="Close player" className="min-w-[48px] min-h-[48px] rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20">
              <IconChevronDown />
            </button>
            <div className="text-center min-w-0 flex-1">
              <p className="text-[10px] uppercase tracking-widest text-[#8f9b94]">Playing From</p>
              <p className="text-xs font-semibold text-white truncate">{current.album || 'VibeZ'}</p>
            </div>
            <button onClick={(e) => handleLike(current, e)} aria-label="Like" className={'min-w-[48px] min-h-[48px] rounded-full bg-white/10 flex items-center justify-center ' + (isLiked(current.id) ? 'text-[#1ed760]' : 'text-[#8f9b94]')}>
              <IconHeart filled={isLiked(current.id)} className="w-5 h-5" />
            </button>
          </div>

          {/* Middle Flexible Area (Sharp Square Cover + Dedicated Scrolling Lyrics above controls) */}
          <div className="flex-1 min-h-0 w-full max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-6 items-center my-2 overflow-hidden">
            <div className={'md:col-span-6 w-full flex flex-col items-center justify-center ' + (lyricsOpen ? 'hidden md:flex' : 'flex')}>
              <img src={current.image} alt={current.title} className="player-art mb-4" />
              <h2 className="song-title text-xl md:text-2xl font-bold">{current.title}</h2>
              <p className="song-artists text-sm text-[#8f9b94] mt-1">{current.artist}</p>

              <p
                onClick={() => setLyricsOpen(true)}
                className="md:hidden mt-3 text-center text-sm font-semibold text-white/90 min-h-[40px] px-2 line-clamp-2 cursor-pointer"
              >
                {lyricsLoading ? 'Loading lyrics...' : activeLyricIdx >= 0 ? lyrics.synced[activeLyricIdx].text : ''}
              </p>
            </div>

            <div className={'md:col-span-6 h-full min-h-0 flex flex-col overflow-hidden ' + (lyricsOpen ? 'flex' : 'hidden md:flex')}>
              {micError && (
                <div className="mb-2 px-3.5 py-2 rounded-xl bg-red-950/75 border border-red-500/30 text-xs text-red-200 shrink-0">
                  {micError}
                </div>
              )}

              {singing && (
                <div className="mb-3 p-3 rounded-2xl bg-[#101713] border border-[#1ed760]/35 space-y-2 shrink-0">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#1ed760] flex items-center gap-1.5"><IconMic /> Mic Live — Sing Along</span>
                    <span className="text-[#8f9b94]">{micLevel}%</span>
                  </div>
                  <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
                    <div className="h-full bg-[#1ed760] transition-all duration-75" style={{ width: `${Math.max(4, micLevel)}%` }} />
                  </div>
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-y-auto px-3 py-4 space-y-4 text-center md:text-left">
                {lyricsLoading && <p className="text-[#8f9b94]">Loading synced lyrics...</p>}
                {!lyricsLoading && lyrics.synced.length > 0 && lyrics.synced.map((line, idx) => (
                  <p
                    key={idx}
                    ref={idx === activeLyricIdx ? activeLyricRef : null}
                    onClick={() => seekTo(line.time)}
                    className={
                      'cursor-pointer transition-all duration-300 ' +
                      (idx === activeLyricIdx
                        ? 'text-2xl md:text-3xl font-extrabold text-white'
                        : 'text-base md:text-lg font-medium text-white/40 hover:text-white/80')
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

          {/* Dark Frosted-Glass Controls Panel (always anchored cleanly below lyrics & cover) */}
          <div className="controls-glass w-full max-w-md mx-auto space-y-3 shrink-0">
            {micError && !lyricsOpen && (
              <div className="px-3 py-2 rounded-xl bg-red-950/75 border border-red-500/30 text-xs text-red-200 text-center">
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
                onChange={(e) => seekTo(parseFloat(e.target.value))}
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
                className={'min-h-[42px] px-4 rounded-full text-xs font-bold flex items-center gap-2 transition ' + (singing ? 'bg-[#1ed760] text-[#06140b]' : 'bg-white/10 text-white hover:bg-white/20')}
              >
                <IconMic /> {singing ? 'Stop Mic' : 'Sing Mic'}
              </button>
              <button
                onClick={() => setLyricsOpen((v) => !v)}
                className={'md:hidden min-h-[42px] px-4 rounded-full text-xs font-semibold flex items-center gap-2 ' + (lyricsOpen ? 'bg-[#1ed760]/20 text-[#1ed760]' : 'bg-white/10 text-white')}
              >
                <IconLyrics /> {lyricsOpen ? 'Cover' : 'Lyrics'}
              </button>
            </div>

            {!nativeAndroid && (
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
            )}
          </div>
        </div>
      )}
    </div>
  );
}
