import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { apiMusic, inferMoodFromLyrics } from './api.js';
import { rankSongs, enforceDiversity, dedupeOnePerAlbum } from './utils/rankSongs.js';
import { searchMusic } from './utils/searchMusic.js';
import { isAndroidNative, VibeZNative } from './utils/nativeAudio.js';
import { tapHaptic } from './utils/haptics.js';
import { extractDominantColor } from './utils/extractColor.js';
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
  scoreForSession,
  getSlotCopy,
  buildSessionMix,
  recordTransition,
  saveSongMood,
  resolveSongMood,
  recordShelfEvent,
} from './brain.js';
import { fetchLyrics } from './lyrics.js';
import {
  IconHome, IconSearch, IconLibrary, IconSettings, IconClose, IconPlay,
} from './components/Icons.jsx';
import {
  SongRow, MediaCard, ArtistCard, PlaylistCard, GenreTile,
  SongRowSkeleton, CardGridSkeleton, SearchInput, ContextMenu,
} from './components/MusicCards.jsx';
import { MiniPlayer, DesktopPlayerBar, NowPlayingModal } from './components/PlayerUI.jsx';

const LAST_PLAY_KEY = 'vibez_last_playback';
const RECENT_SEARCH_KEY = 'vibez_recent_searches';

const GENRES = [
  { name: 'Bollywood', query: 'Bollywood latest hits' },
  { name: 'Hip-Hop / Rap', query: 'Hip hop rap hits' },
  { name: 'Punjabi', query: 'Punjabi top songs' },
  { name: 'Pop', query: 'Global pop hits' },
  { name: 'Lo-Fi & Chill', query: 'Lofi chill beats' },
  { name: 'Workout', query: 'Workout energy songs' },
  { name: 'Romantic', query: 'Romantic songs' },
  { name: 'Devotional', query: 'Devotional bhakti songs' },
];

const LANGUAGES = ['Hindi', 'English', 'Punjabi', 'Tamil', 'Telugu', 'Gujarati'];
const STARTER_ARTISTS = ['Arijit Singh', 'Atif Aslam', 'The Weeknd', 'Pritam', 'AP Dhillon', 'Shreya Ghoshal', 'Diljit Dosanjh', 'Billie Eilish', 'A.R. Rahman'];

const ageDays = (s) => (Date.now() - Date.parse(s.releaseDate)) / 86400000;
const filterFresh90Days = (songs = []) =>
  songs
    .filter((s) => s.releaseDate && Number.isFinite(Date.parse(s.releaseDate)) && ageDays(s) >= 0 && ageDays(s) <= 90)
    .sort((a, b) => ageDays(a) - ageDays(b));

const loadJson = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

export default function App() {
  const nativeAndroid = useMemo(() => isAndroidNative(), []);

  // Independent Tab Navigation & Per-Tab Sub-Page Stacks
  const [activeTab, setActiveTab] = useState('home');
  const [tabStacks, setTabStacks] = useState({ home: [], search: [], library: [] });
  const [playerOpen, setPlayerOpen] = useState(false);
  const [playerTab, setPlayerTab] = useState('cover'); // 'cover' | 'lyrics' | 'queue'
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [exitToast, setExitToast] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [slotCopy, setSlotCopy] = useState(() => getSlotCopy());
  const [homeMood, setHomeMood] = useState('All');
  const [appUpdate, setAppUpdate] = useState(null);
  const [updatingApk, setUpdatingApk] = useState(false);
  const [updatePct, setUpdatePct] = useState(0);
  const [updateMsg, setUpdateMsg] = useState('');
  const lastBackRef = useRef(0);

  // Search State (Strictly isolated to Search Tab)
  const [query, setQuery] = useState('');
  const [recentSearches, setRecentSearches] = useState(() => loadJson(RECENT_SEARCH_KEY, []));
  const [searchData, setSearchData] = useState({
    artist: null, artists: [], originalSongs: [], artistSongs: [],
    mixedSongs: [], albums: [], officialPlaylists: [], fanPlaylists: [], hasOriginal: true,
  });
  const [searchLoading, setSearchLoading] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  // Home Discovery Sections (Independent non-blocking fetches)
  const [madeForYou, setMadeForYou] = useState([]);
  const [trendingGlobal, setTrendingGlobal] = useState([]);
  const [trendingRegional, setTrendingRegional] = useState([]);
  const [newReleases, setNewReleases] = useState([]);
  const [popularArtists, setPopularArtists] = useState([]);
  const [genreArt, setGenreArt] = useState({});
  const [homeStatus, setHomeStatus] = useState({ global: true, regional: true, releases: true });
  const [playError, setPlayError] = useState('');

  // Taste Brain & Optional Personalisation Modal
  const [brain, setBrain] = useState(() => loadBrain());
  const tasteScorer = useMemo(() => makeTasteScorer(brain), [brain]);
  const summary = useMemo(() => getTasteSummary(brain), [brain]);
  const [tasteModalOpen, setTasteModalOpen] = useState(false);
  const [pickLangs, setPickLangs] = useState(brain.prefs?.languages || []);
  const [pickArtists, setPickArtists] = useState(brain.prefs?.artists || []);

  // Playback State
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

  // Synced Lyrics & Sing Mic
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
  const searchAbortRef = useRef(null);
  const prevTrackRef = useRef({ song: restored?.song || null, time: Number(restored?.time) || 0, dur: Number(restored?.song?.duration) || 0, wasAutoplay: false });
  const pendingSeekRef = useRef(Number(restored?.time) || 0);
  const lastSaveRef = useRef(0);

  const uiStateRef = useRef({});
  uiStateRef.current = { activeTab, tabStacks, playerOpen, playerTab, settingsOpen, queueOpen };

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

  const pushTabPage = useCallback((tabName, page) => {
    setTabStacks((prev) => ({ ...prev, [tabName]: [...prev[tabName], page] }));
  }, []);

  const popTabPage = useCallback((tabName) => {
    setTabStacks((prev) => ({ ...prev, [tabName]: prev[tabName].slice(0, -1) }));
  }, []);

  const openCollectionPage = useCallback(async (tabName, title, subtitle, fetcher) => {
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
  }, [pushTabPage]);

  // Mobile keyboard visibility detection
  useEffect(() => {
    if (!window.visualViewport) return;
    const baseHeight = window.innerHeight;
    const onResize = () => {
      setKeyboardOpen(window.innerWidth < 768 && baseHeight - window.visualViewport.height > 140);
    };
    window.visualViewport.addEventListener('resize', onResize);
    return () => window.visualViewport.removeEventListener('resize', onResize);
  }, []);

  // Sing Mic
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
    if (singing) { stopMic(); return; }
    setMicError('');
    try {
      if (nativeAndroid) {
        const perm = await VibeZNative.requestMicPermission();
        if (!perm?.granted) {
          setMicError('Microphone permission denied. Enable it in Android Settings, then tap again.');
          return;
        }
      }
      micStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      setSinging(true);
      setPlayerTab('lyrics');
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
      setMicError('Mic blocked. Allow microphone permission in settings, then tap again.');
    }
  };

  useEffect(() => () => stopMic(), [stopMic]);
  useEffect(() => {
    const t = setTimeout(() => setShowSplash(false), 850);
    const clk = setInterval(() => setSlotCopy(getSlotCopy()), 60000);
    return () => { clearTimeout(t); clearInterval(clk); };
  }, []);

  const checkForAppUpdate = useCallback(async (manual = false) => {
    if (!nativeAndroid) return;
    try {
      const cur = await VibeZNative.getAppVersion();
      const curCode = Number(cur?.versionCode) || 1;
      const res = await fetch(`https://api.github.com/repos/vansh1121314/vibez-music/releases/latest?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) return;
      const rel = await res.json();
      const tag = String(rel?.tag_name || '');
      const match = tag.match(/build\.(\d+)/i);
      const latestCode = match ? parseInt(match[1], 10) : 0;
      const apkAsset = (rel?.assets || []).find((a) => String(a?.name || '').endsWith('.apk'));
      if (apkAsset?.browser_download_url && latestCode > curCode) {
        const info = {
          versionName: rel.name || tag,
          versionCode: latestCode,
          notes: rel.body || 'New improvements and bug fixes are ready.',
          url: apkAsset.browser_download_url,
        };
        setAppUpdate(info);
        VibeZNative.notifyUpdateAvailable({ versionName: info.versionName }).catch(() => {});
      } else if (manual) {
        alert(`You are on the latest version (Build #${curCode}).`);
      }
    } catch {}
  }, [nativeAndroid]);

  // Check for new public GitHub Release automatically whenever Android app opens
  useEffect(() => {
    if (!nativeAndroid) return;
    let progSub;
    (async () => {
      try {
        progSub = await VibeZNative.addListener('updateProgress', (ev) => {
          if (typeof ev?.percent === 'number') setUpdatePct(ev.percent);
        });
      } catch {}
      checkForAppUpdate(false);
    })();
    return () => { progSub?.remove(); };
  }, [nativeAndroid, checkForAppUpdate]);

  const handleInstallUpdate = async () => {
    if (!appUpdate?.url || updatingApk) return;
    setUpdatingApk(true);
    setUpdatePct(0);
    setUpdateMsg('');
    try {
      await VibeZNative.downloadAndInstallUpdate({ url: appUpdate.url });
      setUpdatingApk(false);
    } catch (err) {
      setUpdatingApk(false);
      if (String(err?.message || err).includes('ALLOW_UNKNOWN_SOURCES')) {
        setUpdateMsg('Enable "Allow from this source" in Android Settings, then tap Update Now again.');
      } else {
        setUpdateMsg('Update download failed. Check your internet and tap Update Now again.');
      }
    }
  };

  const refillSeqRef = useRef(0);
  // 5-Source Candidate Union + Learned Session Mix Builder
  const refillQueueInBackground = useCallback(async (seedSong, { replaceUpcoming = false } = {}) => {
    if (!seedSong?.id) return;
    const seq = ++refillSeqRef.current;
    refillingRef.current = true;
    try {
      const res = await apiMusic('buildCandidatePool', { seed: seedSong });
      if (seq !== refillSeqRef.current) return;
      const latestBrain = loadBrain();
      const existingIds = replaceUpcoming ? new Set([seedSong.id]) : new Set(queueRef.current.map((s) => s.id));
      const rawPool = (res?.songs || []).filter((s) => s?.streamUrl && !existingIds.has(s.id));
      const deduped = rankSongs(rawPool, '', (s) => scoreForSession(s, seedSong, latestBrain));
      const mixed = enforceDiversity(buildSessionMix(deduped, seedSong, latestBrain), 1).slice(0, 16);
      if (mixed.length) {
        if (replaceUpcoming) {
          const nextQ = [seedSong, ...mixed];
          setQueue(nextQ);
          if (nativeAndroid) {
            VibeZNative.setQueue({ tracks: nextQ, startIndex: 0, startSec: Math.floor(currentTime || 0), autoPlay: true }).catch(() => {});
          }
        } else {
          setQueue((prev) => [...prev, ...mixed]);
          if (nativeAndroid) VibeZNative.appendTracks({ tracks: mixed }).catch(() => {});
        }
      }
    } catch {}
    refillingRef.current = false;
  }, [nativeAndroid]);

  const moveQueueTrack = useCallback((fromIdx, toIdx) => {
    setQueue((prev) => {
      if (fromIdx < 0 || toIdx < 0 || fromIdx >= prev.length || toIdx >= prev.length || fromIdx === toIdx) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  // Native Android Bridges (ExoPlayer sync + Back button priority)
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

      subBack = await VibeZNative.addListener('backButton', () => {
        const s = uiStateRef.current;
        if (document.activeElement && document.activeElement.tagName === 'INPUT') {
          document.activeElement.blur();
          return;
        }
        if (s.playerOpen && s.playerTab !== 'cover') {
          setPlayerTab('cover');
          stopMic();
          return;
        }
        if (s.settingsOpen) { setSettingsOpen(false); return; }
        if (s.queueOpen) { setQueueOpen(false); return; }
        if (s.playerOpen) { setPlayerOpen(false); stopMic(); return; }
        if (s.tabStacks[s.activeTab]?.length > 0) {
          popTabPage(s.activeTab);
          return;
        }
        if (s.activeTab !== 'home') {
          setActiveTab('home');
          return;
        }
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
      subState?.remove(); subRefill?.remove(); subErr?.remove(); subBack?.remove();
    };
  }, [nativeAndroid, persistPlayback, refillQueueInBackground, popTabPage, stopMic]);

  // Cold-start paused restoration
  useEffect(() => {
    if (!restored?.song?.streamUrl) return;
    if (nativeAndroid) {
      const q = restored.queue?.length ? restored.queue : [restored.song];
      const idx = Math.max(0, q.findIndex((s) => s.id === restored.song.id));
      VibeZNative.setQueue({ tracks: q, startIndex: idx, startSec: Math.floor(restored.time || 0), autoPlay: false }).catch(() => {});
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
    const onPress = (e) => {
      if (e.target?.closest?.('button, [role="button"], a')) tapHaptic();
    };
    window.addEventListener('click', close);
    window.addEventListener('pointerdown', onPress, { passive: true });
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('pointerdown', onPress);
    };
  }, []);

  // Update matte background glow from current album art dominant color
  useEffect(() => {
    let alive = true;
    extractDominantColor(current?.image, current?.mood || 'chill').then((rgb) => {
      if (alive && rgb) document.documentElement.style.setProperty('--dominant-rgb', rgb);
    });
    return () => { alive = false; };
  }, [current?.image, current?.mood]);

  // Stage 3 & 3.1: Non-blocking, deduplicated Home Discovery Loader
  const loadHomeSections = useCallback((currentBrain = brain) => {
    const scorer = makeTasteScorer(currentBrain);
    const sum = getTasteSummary(currentBrain);
    const seenAcrossHome = new Set();

    // 1. Trending Worldwide (independent)
    apiMusic('trendingGlobal').then((res) => {
      const globalList = dedupeOnePerAlbum(rankSongs(res?.songs || [], '', scorer)).slice(0, 10);
      globalList.forEach((s) => seenAcrossHome.add(s.id));
      setTrendingGlobal(globalList);
      setHomeStatus((st) => ({ ...st, global: false }));
    }).catch(() => setHomeStatus((st) => ({ ...st, global: false })));

    // 2. Trending in Region (independent)
    apiMusic('trendingRegional', { lang: sum.topLanguage || 'hindi' }).then((res) => {
      const regionalRanked = rankSongs(res?.songs || [], '', scorer);
      const regionalList = dedupeOnePerAlbum(regionalRanked).slice(0, 10);
      setTrendingRegional(regionalList);
      setHomeStatus((st) => ({ ...st, regional: false }));

      // Extract verified-looking Popular Artists from trending charts (no fabricated rankings)
      const artMap = new Map();
      regionalRanked.forEach((s) => {
        const name = s.primaryArtists?.[0];
        const id = s.artistIds?.[0];
        if (name && id && !artMap.has(id)) {
          artMap.set(id, { id, name, image: s.image });
        }
      });
      setPopularArtists(Array.from(artMap.values()).slice(0, 6));

      // Personalised Recommendations when taste signal exists
      if (sum.topArtist) {
        apiMusic('search', { q: sum.topArtist, n: 18 }).then((seedRes) => {
          const recentIds = new Set((sum.recentSongs || []).slice(0, 5).map((s) => s.id));
          const familiar = rankSongs(seedRes?.songs || [], '', scorer).filter((s) => !recentIds.has(s.id));
          const discovery = regionalRanked.filter((s) => !recentIds.has(s.id) && !familiar.some((f) => f.id === s.id));
          setMadeForYou(dedupeOnePerAlbum(enforceDiversity([...familiar.slice(0, 7), ...discovery.slice(0, 5)])).slice(0, 10));
        }).catch(() => {});
      }
    }).catch(() => setHomeStatus((st) => ({ ...st, regional: false })));

    // 3. New Releases (real 90-day releaseDate only, newest first)
    apiMusic('newReleases').then((res) => {
      const fresh90 = dedupeOnePerAlbum(filterFresh90Days(rankSongs(res?.songs || [], '', scorer)));
      setNewReleases(fresh90.slice(0, 10));
      setHomeStatus((st) => ({ ...st, releases: false }));
    }).catch(() => setHomeStatus((st) => ({ ...st, releases: false })));
  }, []);

  useEffect(() => {
    loadHomeSections(brain);
  }, []);

  // Lazy load genre tile thumbnails once
  useEffect(() => {
    if (Object.keys(genreArt).length) return;
    GENRES.slice(0, 8).forEach((g) => {
      apiMusic('search', { q: g.query, n: 2 }).then((res) => {
        if (res?.songs?.[0]?.image) setGenreArt((prev) => ({ ...prev, [g.name]: res.songs[0].image }));
      }).catch(() => {});
    });
  }, []);

  // Debounced Search with AbortController cancellation
  useEffect(() => {
    if (activeTab !== 'search') return;
    const q = query.trim();
    if (q.length < 2) {
      searchAbortRef.current?.abort();
      setSearchData({
        artist: null, artists: [], originalSongs: [], artistSongs: [],
        mixedSongs: [], albums: [], officialPlaylists: [], fanPlaylists: [], hasOriginal: true,
      });
      setSearchLoading(false);
      return;
    }

    setSearchLoading(true);
    const timer = setTimeout(async () => {
      searchAbortRef.current?.abort();
      const ctrl = new AbortController();
      searchAbortRef.current = ctrl;
      try {
        const res = await searchMusic(q, tasteScorer, { signal: ctrl.signal });
        if (!ctrl.signal.aborted) {
          setSearchData(res);
          setSearchLoading(false);
        }
      } catch (err) {
        if (err?.name !== 'AbortError' && !ctrl.signal.aborted) setSearchLoading(false);
      }
    }, 360);

    return () => clearTimeout(timer);
  }, [query, activeTab]);

  // Synced Lyrics Fetch
  useEffect(() => {
    if (!current?.id) return;
    let alive = true;
    setLyrics({ synced: [], plain: '' });
    setLyricsLoading(true);
    fetchLyrics(current).then((res) => {
      if (!alive) return;
      setLyrics(res);
      setLyricsLoading(false);
      const text = res.synced.length ? res.synced.map((l) => l.text).join(' ') : res.plain;
      if (text) {
        const refined = inferMoodFromLyrics(text, current.mood || 'chill');
        if (refined && refined !== current.mood) {
          saveSongMood(current.id, refined, current);
          setCurrent((c) => (c?.id === current.id ? { ...c, mood: refined } : c));
        }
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
    const prevSong = prevTrackRef.current.song;
    let skippedAutoplayEarly = false;
    if (prevSong && !isReplay) {
      const listened = prevTrackRef.current.time || 0;
      const tot = prevTrackRef.current.dur || 0;
      recordInteraction(prevSong, listened, tot, {
        wasAutoplay: Boolean(prevTrackRef.current.wasAutoplay),
        wasExplore: Boolean(prevSong._isExplore),
        features: prevSong._features || null,
      });
      if (prevTrackRef.current.shelf && tot > 0 && listened / tot >= 0.65) {
        recordShelfEvent(prevTrackRef.current.shelf, 'complete');
      }
      if (prevTrackRef.current.wasAutoplay && listened > 1.5 && listened < 25) {
        skippedAutoplayEarly = true;
      }
      if (!opts.fromAutoplay) recordTransition(prevSong, song);
    }
    if (opts.shelf) recordShelfEvent(opts.shelf, 'click');

    // If user picked a song from Home/Search/Library (not inside active Up Next), build a fresh mix for THAT song
    const keepExistingQueue = Boolean(opts.fromQueue || opts.fromAutoplay);
    let nextQueue = keepExistingQueue && queueRef.current.length
      ? queueRef.current
      : [song];

    if (!nextQueue.some((x) => x.id === song.id)) nextQueue = [song, ...nextQueue];

    const startIdx = Math.max(0, nextQueue.findIndex((x) => x.id === song.id));
    setQueue(nextQueue);
    setCurrent(song);
    setCurrentTime(0);
    setDuration(song.duration || 0);
    setBrain(recordPlay(song, { fromSearch: Boolean(opts.fromSearch), isReplay, fromAutoplay: Boolean(opts.fromAutoplay) }));
    prevTrackRef.current = { song, time: 0, dur: song.duration || 0, wasAutoplay: Boolean(opts.fromAutoplay), shelf: opts.shelf || null };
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

    if (!keepExistingQueue || skippedAutoplayEarly) {
      refillQueueInBackground(song, { replaceUpcoming: true });
    } else if (nextQueue.length - startIdx <= 4) {
      refillQueueInBackground(song, { replaceUpcoming: false });
    }
  }, [nativeAndroid, playing, query, saveRecentSearch, tasteScorer, persistPlayback, enforceAudioVolume, refillQueueInBackground]);

  const togglePlay = useCallback(() => {
    if (!currentRef.current) return;
    if (nativeAndroid) {
      playing ? VibeZNative.pause() : VibeZNative.play();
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
    if (nativeAndroid) { VibeZNative.next(); return; }
    const list = queueRef.current.length ? queueRef.current : trendingRegional;
    if (!list.length || !currentRef.current) return;
    if (shuffle) {
      playSong(list[Math.floor(Math.random() * list.length)], list, { forceRestart: true });
      return;
    }
    const idx = list.findIndex((s) => s.id === currentRef.current.id);
    playSong(list[(idx + 1) % list.length], list, { forceRestart: true, fromAutoplay: true });
  }, [nativeAndroid, trendingRegional, shuffle, playSong]);

  const playPrev = useCallback(() => {
    if (nativeAndroid) { VibeZNative.prev(); return; }
    const a = audioRef.current;
    if (a && a.currentTime > 3) { a.currentTime = 0; setCurrentTime(0); return; }
    const list = queueRef.current.length ? queueRef.current : trendingRegional;
    if (!list.length || !currentRef.current) return;
    const idx = list.findIndex((s) => s.id === currentRef.current.id);
    playSong(list[(idx - 1 + list.length) % list.length], list, { forceRestart: true });
  }, [nativeAndroid, trendingRegional, playSong]);

  const seekTo = useCallback((sec) => {
    setCurrentTime(sec);
    if (nativeAndroid) VibeZNative.seekTo({ seconds: sec });
    else if (audioRef.current) audioRef.current.currentTime = sec;
  }, [nativeAndroid]);

  // Desktop Keyboard Shortcuts
  useEffect(() => {
    if (nativeAndroid) return;
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') e.target.blur();
        return;
      }
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      else if (e.key === '/') { e.preventDefault(); setActiveTab('search'); setTimeout(() => searchInputRef.current?.focus(), 60); }
      else if (e.key === 'ArrowRight') seekTo(Math.min(duration || 0, currentTime + 5));
      else if (e.key === 'ArrowLeft') seekTo(Math.max(0, currentTime - 5));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nativeAndroid, togglePlay, seekTo, duration, currentTime]);

  // Desktop / Web Media Session API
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
      navigator.mediaSession.setActionHandler('seekto', (d) => { if (d.seekTime != null) seekTo(d.seekTime); });
    } catch {}
  }, [nativeAndroid, current, playing, togglePlay, playPrev, playNext, seekTo]);

  const handleLike = useCallback((song, e) => {
    e?.stopPropagation();
    setBrain(toggleLikeSong(song));
  }, []);

  const openContextMenu = useCallback((e, song, inQueue = false) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(e.clientX || 120, window.innerWidth - 220);
    const y = Math.min(e.clientY || 120, window.innerHeight - 230);
    setMenu({ song, x, y, inQueue });
  }, []);

  const openArtistPage = useCallback((tabName, artist) => {
    openCollectionPage(tabName, artist.name, 'Artist', async () => {
      const res = await apiMusic('artistSongs', { artistId: artist.id });
      return rankSongs(res?.songs || [], '', tasteScorer);
    });
  }, [openCollectionPage, tasteScorer]);

  const openAlbumPage = useCallback((tabName, alb) => {
    openCollectionPage(tabName, alb.title, alb.artist || 'Album', async () => {
      const res = await apiMusic('albumSongs', { albumId: alb.id });
      if (res?.songs?.length) return res.songs;
      const fb = await apiMusic('search', { q: alb.title, n: 15 });
      return rankSongs(fb?.songs || [], alb.title, tasteScorer);
    });
  }, [openCollectionPage, tasteScorer]);

  const openPlaylistPage = useCallback((tabName, pl) => {
    openCollectionPage(tabName, pl.title, pl.isOfficial ? 'Official playlist' : 'Fan playlist', async () => {
      const res = await apiMusic('playlistSongs', { playlistId: pl.id });
      return res?.songs || [];
    });
  }, [openCollectionPage]);

  const renderSubPage = (tabName) => {
    const stack = tabStacks[tabName];
    if (!stack.length) return null;
    const page = stack[stack.length - 1];
    return (
      <div className="px-5 md:px-7 py-5 space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => popTabPage(tabName)}
            className="pressable surface-btn px-4 text-[14px] font-semibold text-[#f2f5f3]"
          >
            &larr; Back
          </button>
          <div className="min-w-0">
            <h2 className="text-[20px] font-bold truncate">{page.title}</h2>
            {page.subtitle && <p className="text-[14px] leading-[1.3] text-[#f2f5f3]/60 truncate">{page.subtitle}</p>}
          </div>
        </div>
        {page.loading ? (
          <div className="space-y-1.5">{[1, 2, 3, 4, 5].map((n) => <SongRowSkeleton key={n} />)}</div>
        ) : page.songs.length === 0 ? (
          <p className="text-sm text-[#98a49d]">No playable tracks found.</p>
        ) : (
          <div className="song-stack animated">
            {page.songs.map((s) => (
              <SongRow
                key={s.id}
                song={s}
                isCurrent={current?.id === s.id}
                isLiked={Boolean(brain.liked?.[s.id])}
                onPlay={() => playSong(s, page.songs)}
                onToggleLike={(e) => handleLike(s, e)}
                onContextMenu={(e) => openContextMenu(e, s)}
              />
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#080a09] text-[#f2f5f3]">
      <div className="app-bg-glow" aria-hidden="true" />
      <div className={'vibez-splash' + (showSplash ? '' : ' hide')}>
        <img src="/logo.svg" alt="VibeZ" className="vibez-splash-logo" />
        <div className="vibez-splash-name">VibeZ</div>
        <div className="vibez-splash-tag">Feel the rhythm</div>
      </div>
      {/* Persistent Desktop/Web Audio Element (Android uses Native ExoPlayer Service) */}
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
          onPlay={() => { enforceAudioVolume(); setPlaying(true); setPlayError(''); }}
          onPause={() => { setPlaying(false); if (current && audioRef.current) persistPlayback(current, audioRef.current.currentTime, queue); }}
          onError={() => { setPlaying(false); if (queueRef.current.length > 1) playNext(); else if (current) setPlayError("Couldn't play this track."); }}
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
            if (repeat && audioRef.current) { audioRef.current.currentTime = 0; audioRef.current.play().catch(() => {}); }
            else playNext();
          }}
        />
      )}

      {/* Desktop Sidebar */}
      <aside className="desktop-sidebar">
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-2.5">
            <img src="/logo.svg" alt="VibeZ" className="w-7 h-7 rounded-md" />
            <span className="text-[23px] font-bold leading-[1.3] tracking-[-0.02em] tracking-tight">VibeZ</span>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Settings"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#98a49d] hover:text-white hover:bg-white/[0.06]"
          >
            <IconSettings />
          </button>
        </div>

        <nav className="flex flex-col gap-1">
          {[
            { id: 'home', label: 'Home', Icon: IconHome },
            { id: 'search', label: 'Search', Icon: IconSearch },
            { id: 'library', label: 'Library', Icon: IconLibrary },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={
                'pressable flex items-center gap-3 px-4 min-h-[48px] rounded-[20px] text-[15px] font-semibold ' +
                (activeTab === id ? 'bg-[#1ed760]/12 text-[#1ed760]' : 'text-[#98a49d] hover:text-white hover:bg-white/[0.05]')
              }
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </nav>

        {summary.playlists.length > 0 && (
          <div className="border-t border-white/[0.06] pt-4 flex-1 overflow-y-auto">
            <p className="text-[11px] uppercase tracking-wider text-[#6c7771] px-2 mb-2">Playlists</p>
            <div className="space-y-0.5">
              {summary.playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    setActiveTab('library');
                    pushTabPage('library', { id: pl.id, title: pl.name, subtitle: `${pl.songs.length} songs`, songs: pl.songs, loading: false });
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-[13px] text-[#98a49d] hover:text-white hover:bg-white/[0.05] truncate"
                >
                  {pl.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-auto p-3 rounded-xl bg-[#141916] border border-white/[0.06]">
          <p className="text-[12px] font-semibold uppercase tracking-wider text-[#f2f5f3]/60">Your taste</p>
          <p className="text-[13px] text-[#eef3f0] mt-1 truncate">{summary.topArtist || 'Exploring'}</p>
          <p className="text-[11px] text-[#98a49d] mt-0.5">{slotCopy.title}</p>
        </div>
      </aside>

      {/* Top Header (Home & Library ONLY — Search has its own dedicated bar) */}
      {activeTab !== 'search' && (
        <header className="app-header">
          <div className="flex items-center gap-2.5">
            <img src="/logo.svg" alt="VibeZ" className="w-7 h-7 rounded-md md:hidden" />
            <span className="text-[17px] font-bold tracking-tight">
              {activeTab === 'home' ? 'VibeZ' : 'Library'}
            </span>
          </div>
          {activeTab === 'home' ? (
            <button
              type="button"
              onClick={() => { setActiveTab('search'); setTimeout(() => searchInputRef.current?.focus(), 80); }}
              aria-label="Open Search"
              className="pressable surface-btn w-12 h-12 flex items-center justify-center text-[#f2f5f3]"
            >
              <IconSearch className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="pressable surface-btn px-4 text-[14px] font-semibold flex items-center gap-2 text-[#f2f5f3]"
            >
              <IconSettings /> Settings
            </button>
          )}
        </header>
      )}

      {/* TAB 1: HOME — Structured Music Discovery Hierarchy */}
      <section className={`page ${activeTab === 'home' ? 'show' : ''}`}>
        {tabStacks.home.length > 0 ? renderSubPage('home') : (
          <div className="px-5 md:px-7 py-5 space-y-8 max-w-6xl">
            {playError && current && (
              <div className="px-4 py-3 rounded-xl bg-red-950/60 border border-red-500/30 flex items-center justify-between text-[13px]">
                <span className="text-red-200">{playError}</span>
                <button type="button" onClick={() => playSong(current, queue, { forceRestart: true })} className="px-3 py-1 rounded-lg bg-white text-black text-[12px] font-semibold">
                  Retry
                </button>
              </div>
            )}

            {/* Top Mood Chips (YT Music style — filters all Home shelves) */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
              {[
                { id: 'All', label: 'All vibes' },
                { id: 'Relax', label: 'Relax' },
                { id: 'Focus', label: 'Focus' },
                { id: 'Romantic', label: 'Romantic' },
                { id: 'Energize', label: 'Energize' },
                { id: 'Party', label: 'Party' },
                { id: 'Sad', label: 'Sad / Late night' },
              ].map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setHomeMood(chip.id)}
                  className={
                    'pressable min-h-[48px] px-5 rounded-full text-[14px] font-semibold shrink-0 ' +
                    (homeMood === chip.id
                      ? 'bg-[#1ed760] text-[#05140a] shadow-md'
                      : 'surface-tile text-[#f2f5f3]')
                  }
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* 1. Listen Again & Quick Picks */}
            {summary.recentSongs.length > 0 ? (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h2 className="text-[23px] font-bold leading-[1.3] tracking-[-0.02em]">Listen again &bull; {slotCopy.title}</h2>
                    <p className="text-[14px] leading-[1.3] text-[#f2f5f3]/60">{slotCopy.subtitle}</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
                  {(homeMood === 'All'
                    ? summary.recentSongs
                    : summary.recentSongs.filter((s) => (s.mood || 'chill') === homeMood.toLowerCase() || (homeMood === 'Relax' && s.mood === 'chill') || (homeMood === 'Energize' && s.mood === 'action'))
                  ).slice(0, 6).map((s) => (
                    <div
                      key={s.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => playSong(s, summary.recentSongs)}
                      onKeyDown={(e) => { if (e.key === 'Enter') playSong(s, summary.recentSongs); }}
                      onContextMenu={(e) => openContextMenu(e, s)}
                      className="pressable group flex items-center gap-3.5 min-h-[68px] p-2 pr-3.5 rounded-[24px] surface-tile overflow-hidden cursor-pointer"
                    >
                      <img src={s.image} alt="" className="w-13 h-13 rounded-[16px] object-cover shrink-0 bg-white/[0.06]" />
                      <div className="flex-1 min-w-0">
                        <p className={'text-[17px] font-semibold leading-[1.3] truncate ' + (current?.id === s.id ? 'text-[#1ed760]' : 'text-[#f2f5f3]')}>{s.title}</p>
                        <p className="text-[14px] leading-[1.3] text-[#f2f5f3]/60 truncate mt-0.5">{s.artist}</p>
                      </div>
                      <span className="opacity-0 group-hover:opacity-100 w-10 h-10 rounded-full bg-[#1ed760] text-[#05140a] flex items-center justify-center shrink-0 transition">
                        <IconPlay className="w-4 h-4" />
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            ) : !brain.onboarded && (
              <section className="p-4 rounded-xl bg-[#141916] border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold">Tune VibeZ to your taste</h2>
                  <p className="text-[13px] text-[#98a49d] mt-0.5">Optional: pick favourite languages and artists to personalise your Home feed.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setTasteModalOpen(true)}
                  className="h-9 px-4 rounded-lg bg-[#1ed760] text-[#05140a] text-[13px] font-semibold shrink-0"
                >
                  Choose favourites
                </button>
              </section>
            )}

            {(() => {
              const matchesMood = (s) => {
                if (homeMood === 'All') return true;
                const m = resolveSongMood(s, brain);
                if (homeMood === 'Relax' || homeMood === 'Focus') return m === 'chill';
                if (homeMood === 'Energize') return m === 'action' || m === 'party';
                return m === homeMood.toLowerCase();
              };
              const mfyList = madeForYou.filter(matchesMood);
              const regList = trendingRegional.filter(matchesMood);
              const newList = newReleases.filter(matchesMood);
              const globList = trendingGlobal.filter(matchesMood);

              return (
                <>
                  {/* 2. Personalised Recommendations */}
                  {mfyList.length > 0 && (
                    <section>
                      <div className="mb-3">
                        <h2 className="text-[23px] font-bold leading-[1.3] tracking-[-0.02em]">Made for you</h2>
                        <p className="text-[14px] leading-[1.3] text-[#f2f5f3]/60">{summary.reason}</p>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4">
                        {mfyList.slice(0, 5).map((s) => (
                          <MediaCard
                            key={s.id}
                            title={s.title}
                            subtitle={s.artist}
                            image={s.image}
                            onClick={() => playSong(s, mfyList, { shelf: 'made_for_you' })}
                            onContextMenu={(e) => openContextMenu(e, s)}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* 3. Trending in Your Region */}
                  <section>
                    <div className="mb-3">
                      <h2 className="text-[23px] font-bold leading-[1.3] tracking-[-0.02em]">Trending in India</h2>
                      <p className="text-[14px] leading-[1.3] text-[#f2f5f3]/60">Top regional charts tuned to your taste</p>
                    </div>
                    {homeStatus.regional ? (
                      <CardGridSkeleton count={5} />
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4">
                        {(regList.length ? regList : trendingRegional).slice(0, 5).map((s) => (
                          <MediaCard
                            key={s.id}
                            title={s.title}
                            subtitle={s.artist}
                            image={s.image}
                            onClick={() => playSong(s, trendingRegional, { shelf: 'trending_regional' })}
                            onContextMenu={(e) => openContextMenu(e, s)}
                          />
                        ))}
                      </div>
                    )}
                  </section>

                  {/* 4. New Releases (Last 90 days) */}
                  {newList.length > 0 && (
                    <section>
                      <div className="mb-3">
                        <h2 className="text-[23px] font-bold leading-[1.3] tracking-[-0.02em]">New releases</h2>
                        <p className="text-[14px] leading-[1.3] text-[#f2f5f3]/60">Fresh drops from the last 90 days</p>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4">
                        {newList.slice(0, 5).map((s) => (
                          <MediaCard
                            key={s.id}
                            title={s.title}
                            subtitle={s.artist}
                            meta={s.releaseDate}
                            image={s.image}
                            onClick={() => playSong(s, newList, { shelf: 'new_releases' })}
                            onContextMenu={(e) => openContextMenu(e, s)}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* 5. Global Hits & Mood Explorer */}
                  <section>
                    <div className="mb-3">
                      <h2 className="text-[23px] font-bold leading-[1.3] tracking-[-0.02em]">Global hits</h2>
                      <p className="text-[14px] leading-[1.3] text-[#f2f5f3]/60">International chart toppers</p>
                    </div>
                    {homeStatus.global ? (
                      <CardGridSkeleton count={5} />
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4">
                        {(globList.length ? globList : trendingGlobal).slice(0, 5).map((s) => (
                          <MediaCard
                            key={s.id}
                            title={s.title}
                            subtitle={s.artist}
                            image={s.image}
                            onClick={() => playSong(s, trendingGlobal, { shelf: 'trending_global' })}
                            onContextMenu={(e) => openContextMenu(e, s)}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                </>
              );
            })()}

            {/* 8. User Playlists & Collections */}
            {summary.playlists.length > 0 && (
              <section>
                <h2 className="text-[23px] font-bold leading-[1.3] tracking-[-0.02em] mb-3">Your collections</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4">
                  {summary.playlists.map((pl) => (
                    <MediaCard
                      key={pl.id}
                      title={pl.name}
                      subtitle={`${pl.songs.length} tracks`}
                      image={pl.songs[0]?.image || '/logo.svg'}
                      onClick={() =>
                        pushTabPage('home', { id: pl.id, title: pl.name, subtitle: `${pl.songs.length} songs`, songs: pl.songs, loading: false })
                      }
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </section>

      {/* TAB 2: SEARCH */}
      <section className={`page search-page ${activeTab === 'search' ? 'show' : ''}`}>
        {tabStacks.search.length > 0 ? renderSubPage('search') : (
          <div className="px-5 md:px-7 py-4 space-y-6 max-w-6xl">
            <div className="sticky top-0 z-20 bg-[#090b0a]/95 backdrop-blur-md py-2">
              <SearchInput
                inputRef={searchInputRef}
                value={query}
                onChange={setQuery}
                onSubmit={() => saveRecentSearch(query)}
                onClear={() => { setQuery(''); searchInputRef.current?.focus(); }}
              />
            </div>

            {query.trim().length < 2 ? (
              <div className="space-y-6">
                {recentSearches.length > 0 && (
                  <section>
                    <div className="flex items-center justify-between mb-2.5">
                      <h2 className="text-[15px] font-semibold">Recent searches</h2>
                      <button type="button" onClick={clearRecentSearches} className="text-[12px] font-medium text-[#1ed760] hover:underline">
                        Clear all
                      </button>
                    </div>
                    <div className="space-y-1">
                      {recentSearches.map((term) => (
                        <div key={term} className="flex items-center justify-between px-3 h-11 rounded-lg bg-[#141916] hover:bg-[#1b221e]">
                          <button type="button" onClick={() => setQuery(term)} className="flex-1 text-left text-[14px] truncate py-2">
                            {term}
                          </button>
                          <button type="button" onClick={() => removeRecentSearch(term)} aria-label={`Remove ${term}`} className="w-9 h-9 flex items-center justify-center text-[#98a49d] hover:text-white">
                            <IconClose />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                <section>
                  <h2 className="text-[22px] font-bold leading-[1.3] tracking-[-0.02em] mb-3">Browse genres</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 sm:gap-4">
                    {GENRES.map((g) => (
                      <GenreTile
                        key={g.name}
                        genre={g}
                        image={genreArt[g.name]}
                        onClick={() =>
                          openCollectionPage('search', g.name, 'Genre discovery', async () => {
                            const res = await apiMusic('search', { q: g.query, n: 25 });
                            return enforceDiversity(rankSongs(res?.songs || [], g.name, tasteScorer));
                          })
                        }
                      />
                    ))}
                  </div>
                </section>
              </div>
            ) : searchLoading ? (
              <div className="space-y-1.5">{[1, 2, 3, 4, 5, 6].map((n) => <SongRowSkeleton key={n} />)}</div>
            ) : (
              <div className="space-y-7">
                {!searchData.hasOriginal && searchData.mixedSongs.length > 0 && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-[#141916] border border-white/[0.08] text-[14px] leading-[1.3] text-[#f2f5f3]/60">
                    No original release matched &quot;{query}&quot; — showing best available mixed results.
                  </div>
                )}

                {!searchData.hasOriginal && searchData.mixedSongs.length === 0 && searchData.albums.length === 0 && searchData.officialPlaylists.length === 0 && searchData.fanPlaylists.length === 0 && (
                  <div className="text-center py-12 text-[#98a49d]">
                    <p className="text-[16px] font-semibold text-[#eef3f0]">No results for &quot;{query}&quot;</p>
                    <p className="text-[13px] mt-1">Try checking the spelling or searching another song or artist.</p>
                  </div>
                )}

                {/* 1. Official Original Songs */}
                {searchData.originalSongs.length > 0 && (
                  <section>
                    <h2 className="text-[22px] font-bold leading-[1.3] tracking-[-0.02em] mb-2.5">Songs</h2>
                    <div className="song-stack animated">
                      {searchData.originalSongs.slice(0, 8).map((s) => (
                        <SongRow
                          key={s.id}
                          song={s}
                          isCurrent={current?.id === s.id}
                          isLiked={Boolean(brain.liked?.[s.id])}
                          onPlay={() => playSong(s, searchData.originalSongs, { fromSearch: true })}
                          onToggleLike={(e) => handleLike(s, e)}
                          onContextMenu={(e) => openContextMenu(e, s)}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {/* 2. Verified Artist & Top Official Releases */}
                {searchData.artist && searchData.artistSongs.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="text-[22px] font-bold leading-[1.3] tracking-[-0.02em]">Artist</h2>
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => openArtistPage('search', searchData.artist)}
                      onKeyDown={(e) => { if (e.key === 'Enter') openArtistPage('search', searchData.artist); }}
                      className="flex items-center gap-3.5 p-3 rounded-xl bg-[#141916] hover:bg-[#1b221e] border border-white/[0.08] cursor-pointer"
                    >
                      <img src={searchData.artist.image || searchData.artistSongs[0]?.image} alt={searchData.artist.name} className="w-14 h-14 rounded-full object-cover shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-[15px] font-bold truncate">{searchData.artist.name}</p>
                        <p className="text-[14px] leading-[1.3] text-[#f2f5f3]/60">Official Artist Profile</p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); playSong(searchData.artistSongs[0], searchData.artistSongs, { fromSearch: true }); }}
                        className="h-9 px-4 rounded-lg bg-[#1ed760] text-[#05140a] text-[12px] font-semibold shrink-0"
                      >
                        Play top
                      </button>
                    </div>
                    <div className="song-stack animated">
                      {searchData.artistSongs.slice(0, 6).map((s) => (
                        <SongRow
                          key={s.id}
                          song={s}
                          isCurrent={current?.id === s.id}
                          isLiked={Boolean(brain.liked?.[s.id])}
                          onPlay={() => playSong(s, searchData.artistSongs, { fromSearch: true })}
                          onToggleLike={(e) => handleLike(s, e)}
                          onContextMenu={(e) => openContextMenu(e, s)}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {/* Fallback Mixed Songs */}
                {!searchData.hasOriginal && searchData.mixedSongs.length > 0 && (
                  <section>
                    <h2 className="text-[22px] font-bold leading-[1.3] tracking-[-0.02em] mb-2.5">Mixed results</h2>
                    <div className="song-stack animated">
                      {searchData.mixedSongs.slice(0, 10).map((s) => (
                        <SongRow
                          key={s.id}
                          song={s}
                          isCurrent={current?.id === s.id}
                          isLiked={Boolean(brain.liked?.[s.id])}
                          onPlay={() => playSong(s, searchData.mixedSongs, { fromSearch: true })}
                          onToggleLike={(e) => handleLike(s, e)}
                          onContextMenu={(e) => openContextMenu(e, s)}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {/* 3. Official Albums */}
                {searchData.albums.length > 0 && (
                  <section>
                    <h2 className="text-[22px] font-bold leading-[1.3] tracking-[-0.02em] mb-3">Albums</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 sm:gap-4">
                      {searchData.albums.map((alb) => (
                        <MediaCard
                          key={alb.id}
                          title={alb.title}
                          subtitle={alb.artist || alb.year || 'Album'}
                          image={alb.image}
                          onClick={() => { saveRecentSearch(query); openAlbumPage('search', alb); }}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {/* 4. Official Editorial Playlists */}
                {searchData.officialPlaylists.length > 0 && (
                  <section>
                    <h2 className="text-[22px] font-bold leading-[1.3] tracking-[-0.02em] mb-3">Official playlists</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 sm:gap-4">
                      {searchData.officialPlaylists.map((pl) => (
                        <PlaylistCard key={pl.id} playlist={pl} onClick={() => { saveRecentSearch(query); openPlaylistPage('search', pl); }} />
                      ))}
                    </div>
                  </section>
                )}

                {/* 5. Fan Playlists (Clearly Labelled) */}
                {searchData.fanPlaylists.length > 0 && (
                  <section>
                    <div className="mb-3">
                      <h2 className="text-[22px] font-bold leading-[1.3] tracking-[-0.02em]">Fan playlists</h2>
                      <p className="text-[14px] leading-[1.3] text-[#f2f5f3]/60">Unofficial &amp; listener-curated playlists</p>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 sm:gap-4">
                      {searchData.fanPlaylists.map((pl) => (
                        <PlaylistCard key={pl.id} playlist={pl} onClick={() => { saveRecentSearch(query); openPlaylistPage('search', pl); }} />
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* TAB 3: LIBRARY (Liked Songs live ONLY here) */}
      <section className={`page ${activeTab === 'library' ? 'show' : ''}`}>
        {tabStacks.library.length > 0 ? renderSubPage('library') : (
          <div className="library-page px-5 md:px-7 py-5 space-y-8 max-w-6xl">
            <section className="library-overview" aria-label="Your music collection">
              <div className="library-intro">
                <p className="library-eyebrow">Your collection</p>
                <h1>Made for your listening.</h1>
                <p>Saved music, playlists and the tracks you keep coming back to.</p>
              </div>
              <div className="library-stat-row" aria-label="Library totals">
                <span><b>{summary.likedSongs.length}</b> liked</span>
                <span><b>{summary.playlists.length}</b> playlists</span>
                <span><b>{summary.recentSongs.length}</b> recent</span>
              </div>
            </section>

            <section>
              <div className="library-section-heading">
                <div>
                  <p className="library-eyebrow">Quick access</p>
                  <h2>Start here</h2>
                </div>
              </div>
              <div className="library-shortcuts">
                <button
                  type="button"
                  className="library-shortcut library-liked pressable"
                  onClick={() => summary.likedSongs[0] && playSong(summary.likedSongs[0], summary.likedSongs)}
                >
                  <span className="library-shortcut-mark">♥</span>
                  <span className="min-w-0 text-left">
                    <strong>Liked Songs</strong>
                    <small>{summary.likedSongs.length ? `${summary.likedSongs.length} saved tracks` : 'Your favourite tracks live here'}</small>
                  </span>
                  <IconPlay className="library-shortcut-play" />
                </button>
                <button
                  type="button"
                  className="library-shortcut library-recent pressable"
                  onClick={() => summary.recentSongs[0] && playSong(summary.recentSongs[0], summary.recentSongs)}
                >
                  <span className="library-shortcut-mark">↺</span>
                  <span className="min-w-0 text-left">
                    <strong>Resume a vibe</strong>
                    <small>{summary.recentSongs.length ? `${summary.recentSongs.length} tracks in history` : 'Play something and it appears here'}</small>
                  </span>
                  <IconPlay className="library-shortcut-play" />
                </button>
              </div>
            </section>

            {summary.playlists.length > 0 && (
              <section>
                <div className="library-section-heading">
                  <div>
                    <p className="library-eyebrow">Curated by you</p>
                    <h2>Your playlists</h2>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4">
                  {summary.playlists.map((pl) => (
                    <MediaCard
                      key={pl.id}
                      title={pl.name}
                      subtitle={`${pl.songs.length} songs`}
                      image={pl.songs[0]?.image || '/logo.svg'}
                      onClick={() => pushTabPage('library', { id: pl.id, title: pl.name, subtitle: `${pl.songs.length} songs`, songs: pl.songs, loading: false })}
                    />
                  ))}
                </div>
              </section>
            )}

            {summary.likedSongs.length > 0 && (
              <section>
                <div className="library-section-heading">
                  <div>
                    <p className="library-eyebrow">Saved for later</p>
                    <h2>Liked songs</h2>
                  </div>
                  <button type="button" className="library-text-action" onClick={() => playSong(summary.likedSongs[0], summary.likedSongs)}>Play all</button>
                </div>
                <div className="song-stack animated">
                  {summary.likedSongs.map((s) => (
                    <SongRow
                      key={s.id}
                      song={s}
                      isCurrent={current?.id === s.id}
                      isLiked={true}
                      onPlay={() => playSong(s, summary.likedSongs)}
                      onToggleLike={(e) => handleLike(s, e)}
                      onContextMenu={(e) => openContextMenu(e, s)}
                    />
                  ))}
                </div>
              </section>
            )}

            {summary.recentSongs.length > 0 && (
              <section>
                <div className="library-section-heading">
                  <div>
                    <p className="library-eyebrow">Keep exploring</p>
                    <h2>Recently played</h2>
                  </div>
                </div>
                <div className="library-recent-strip no-scrollbar">
                  {summary.recentSongs.map((s) => (
                    <button key={s.id} type="button" className="library-recent-card pressable" onClick={() => playSong(s, summary.recentSongs)}>
                      <img src={s.image} alt="" />
                      <span>{s.title}</span>
                      <small>{s.artist}</small>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {summary.likedSongs.length === 0 && summary.playlists.length === 0 && summary.recentSongs.length === 0 && (
              <section className="library-empty">
                <span>♪</span>
                <h2>Your library will grow with you.</h2>
                <p>Save a song, make a playlist, or play something you love.</p>
              </section>
            )}
          </div>
        )}
      </section>

      {/* Desktop Bottom Bar */}
      <DesktopPlayerBar
        current={current}
        playing={playing}
        isLiked={Boolean(current && brain.liked?.[current.id])}
        currentTime={currentTime}
        duration={duration}
        shuffle={shuffle}
        repeat={repeat}
        volume={volume}
        muted={muted}
        queueOpen={queueOpen}
        onOpenPlayer={() => { setPlayerTab('cover'); setPlayerOpen(true); }}
        onOpenLyrics={() => { setPlayerTab('lyrics'); setPlayerOpen(true); }}
        onToggleLike={() => current && handleLike(current)}
        onTogglePlay={togglePlay}
        onPrev={playPrev}
        onNext={playNext}
        onToggleShuffle={() => setShuffle((s) => !s)}
        onToggleRepeat={() => setRepeat((r) => !r)}
        onSeek={seekTo}
        onVolumeChange={(v) => { setMuted(false); setVolume(v); }}
        onToggleMute={() => setMuted((m) => !m)}
        onToggleQueue={() => setQueueOpen((q) => !q)}
      />

      {/* Mobile Mini Player & Bottom Tabs (hidden while keyboard is open) */}
      {!playerOpen && !keyboardOpen && (
        <MiniPlayer
          current={current}
          playing={playing}
          isLiked={Boolean(current && brain.liked?.[current.id])}
          currentTime={currentTime}
          duration={duration}
          onOpen={() => { setPlayerTab('cover'); setPlayerOpen(true); }}
          onToggleLike={() => current && handleLike(current)}
          onTogglePlay={togglePlay}
          onNext={playNext}
        />
      )}

      {!keyboardOpen && (
        <nav className="tabs md:hidden" aria-label="Main navigation">
          {[
            { id: 'home', label: 'Home', Icon: IconHome },
            { id: 'search', label: 'Search', Icon: IconSearch },
            { id: 'library', label: 'Library', Icon: IconLibrary },
          ].map(({ id, label, Icon }) => (
            <button key={id} type="button" onClick={() => setActiveTab(id)} className={activeTab === id ? 'active' : ''} aria-current={activeTab === id ? 'page' : undefined}>
              <span className="tab-icon"><Icon className="w-5 h-5" /></span>
              <span>{label}</span>
            </button>
          ))}
        </nav>
      )}

      {/* Double-back-to-exit toast */}
      {exitToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-[#141916] border border-[#1ed760]/40 text-[12px] font-medium text-white shadow-xl">
          Press back again to exit
        </div>
      )}

      {/* Desktop Up Next Queue Drawer */}
      {queueOpen && (
        <div className="hidden md:flex fixed right-0 top-0 bottom-[88px] w-96 glass-sheet z-40 p-5 flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[15px] font-bold">Up Next ({queue.length})</h3>
            <button type="button" onClick={() => setQueueOpen(false)} className="text-[14px] leading-[1.3] text-[#f2f5f3]/60 hover:text-white">Close</button>
          </div>
          <div className="flex-1 overflow-y-auto song-stack">
            {queue.map((s) => (
              <SongRow
                key={s.id}
                song={s}
                isCurrent={current?.id === s.id}
                isLiked={Boolean(brain.liked?.[s.id])}
                onPlay={() => playSong(s, queue)}
                onToggleLike={(e) => handleLike(s, e)}
                onContextMenu={(e) => openContextMenu(e, s, true)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Context Menu */}
      <ContextMenu
        menu={menu}
        onPlayNext={() => {
          setQueue((q) => {
            const rest = q.filter((x) => x.id !== menu.song.id);
            const idx = rest.findIndex((x) => x.id === current?.id);
            rest.splice(idx >= 0 ? idx + 1 : 0, 0, menu.song);
            return rest;
          });
          if (nativeAndroid) VibeZNative.appendTracks({ tracks: [menu.song] }).catch(() => {});
          setMenu(null);
        }}
        onMoveTop={() => {
          setQueue((q) => {
            const rest = q.filter((x) => x.id !== menu.song.id);
            return [menu.song, ...rest];
          });
          setMenu(null);
        }}
        onRemoveFromQueue={() => {
          setQueue((q) => q.filter((x) => x.id !== menu.song.id));
          setMenu(null);
        }}
        onAddPlaylist={() => {
          const name = window.prompt('Playlist name:', 'My Favorites');
          if (name?.trim()) setBrain(addToPlaylist(name.trim(), menu.song));
          setMenu(null);
        }}
        onGoAlbum={() => {
          openAlbumPage(activeTab, { id: menu.song.albumId, title: menu.song.album || menu.song.title, artist: menu.song.artist });
          setMenu(null);
        }}
        onNotInterested={() => {
          setBrain(markNotInterested(menu.song));
          setMadeForYou((m) => m.filter((x) => x.id !== menu.song.id));
          setQueue((q) => q.filter((x) => x.id !== menu.song.id));
          setMenu(null);
        }}
        onPlayLess={() => {
          const art = menu.song.primaryArtists?.[0] || menu.song.artist;
          setBrain(markPlayLessArtist(art));
          setMadeForYou((m) => m.filter((x) => !x.artist.toLowerCase().includes(art.toLowerCase())));
          setQueue((q) => q.filter((x) => x.id === current?.id || !x.artist.toLowerCase().includes(art.toLowerCase())));
          setMenu(null);
        }}
      />

      {/* Automatic In-App Update Popup when opening VibeZ on Android */}
      {appUpdate && (
        <div className="fixed inset-0 z-[95] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm glass-sheet rounded-[28px] p-6 space-y-5">
            <div className="flex items-center gap-3">
              <img src="/logo.svg" alt="VibeZ" className="w-11 h-11 rounded-xl shrink-0" />
              <div>
                <p className="text-[12px] uppercase tracking-wider text-[#f2f5f3]/60 font-semibold">Update available</p>
                <h2 className="text-[17px] font-bold text-[#eef3f0]">{appUpdate.versionName}</h2>
              </div>
            </div>
            <p className="text-[13px] text-[#98a49d] whitespace-pre-line leading-relaxed">
              {appUpdate.notes}
            </p>
            {updatingApk && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-[11px] text-[#98a49d]">
                  <span>Downloading latest VibeZ...</span>
                  <span>{updatePct}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full bg-[#1ed760] transition-all duration-150" style={{ width: `${Math.max(4, updatePct)}%` }} />
                </div>
              </div>
            )}
            {updateMsg && (
              <p className="text-[12px] text-amber-300 bg-amber-950/50 border border-amber-500/30 rounded-lg p-2.5">
                {updateMsg}
              </p>
            )}
            <div className="flex items-center justify-end gap-2 pt-1">
              {!updatingApk && (
                <button
                  type="button"
                  onClick={() => setAppUpdate(null)}
                  className="px-3.5 py-2 text-[13px] text-[#98a49d] hover:text-white"
                >
                  Later
                </button>
              )}
              <button
                type="button"
                disabled={updatingApk}
                onClick={handleInstallUpdate}
                className="px-5 py-2.5 rounded-xl bg-[#1ed760] text-[#05140a] text-[13px] font-bold hover:bg-[#2ce06b]"
              >
                {updatingApk ? `Downloading ${updatePct}%` : 'Update Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {settingsOpen && (
        <div onClick={() => setSettingsOpen(false)} className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md glass-sheet rounded-[28px] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[22px] font-bold leading-[1.3] tracking-[-0.02em]">Settings</h2>
              <button type="button" onClick={() => setSettingsOpen(false)} className="text-[13px] text-[#98a49d] hover:text-white">Done</button>
            </div>
            <button
              type="button"
              onClick={() => { setSettingsOpen(false); setTasteModalOpen(true); }}
              className="w-full text-left px-3.5 py-2.5 rounded-lg bg-[#141916] hover:bg-[#1b221e] border border-white/[0.06] text-[13px] font-medium"
            >
              Edit favourite languages &amp; artists
            </button>
            <div className="p-3 rounded-xl bg-[#141916] border border-white/[0.06] space-y-1.5">
              <p className="text-[12px] uppercase tracking-wider text-[#f2f5f3]/60 font-semibold">On-Device Queue Algorithm</p>
              <div className="grid grid-cols-3 gap-2 text-center pt-1">
                <div className="p-2 rounded-lg bg-black/30">
                  <p className="text-[15px] font-bold">{summary.upNextPlayed}</p>
                  <p className="text-[10px] text-[#98a49d]">Up Next plays</p>
                </div>
                <div className="p-2 rounded-lg bg-black/30">
                  <p className="text-[15px] font-bold">{summary.skipRate !== null ? `${summary.skipRate}%` : '—'}</p>
                  <p className="text-[10px] text-[#98a49d]">30s skip rate</p>
                </div>
                <div className="p-2 rounded-lg bg-black/30">
                  <p className="text-[15px] font-bold">{summary.exploreRate !== null ? `${summary.exploreRate}%` : '—'}</p>
                  <p className="text-[10px] text-[#98a49d]">Explore kept</p>
                </div>
              </div>
            </div>
            {nativeAndroid && (
              <button
                type="button"
                onClick={() => checkForAppUpdate(true)}
                className="pressable surface-btn w-full px-4 text-[14px] font-semibold text-[#f2f5f3] flex items-center justify-between"
              >
                <span>Check for app updates</span>
                <span className="text-[12px] text-[#1ed760]">GitHub Releases</span>
              </button>
            )}
            <div className="py-2 border-t border-white/[0.06]">
              <p className="text-[12px] uppercase tracking-wider text-[#f2f5f3]/60 mb-1">About</p>
              <p className="text-[14px] text-[#f2f5f3]">Enjoy and chill 💚 An app by Vansh Raval</p>
            </div>
            <a href="mailto:varshaners.1628@gmail.com" className="block w-full text-center py-2.5 rounded-lg bg-[#1ed760]/12 hover:bg-[#1ed760]/20 text-[13px] font-semibold text-[#1ed760]">
              Send feedback
            </a>
          </div>
        </div>
      )}

      {/* Optional Taste Personalisation Modal */}
      {tasteModalOpen && (
        <div onClick={() => setTasteModalOpen(false)} className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg glass-sheet rounded-[28px] p-6 space-y-5 max-h-[88vh] overflow-y-auto">
            <div>
              <h2 className="text-[23px] font-bold leading-[1.3] tracking-[-0.02em]">Personalise your Home feed</h2>
              <p className="text-[13px] text-[#98a49d] mt-0.5">Pick up to 3 languages and artists.</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#98a49d] mb-2">Languages</p>
              <div className="flex flex-wrap gap-2">
                {LANGUAGES.map((l) => {
                  const active = pickLangs.includes(l);
                  return (
                    <button key={l} type="button" onClick={() => setPickLangs((p) => active ? p.filter((x) => x !== l) : [...p, l].slice(-3))} className={'px-3 py-1.5 rounded-lg text-[13px] font-medium transition ' + (active ? 'bg-[#1ed760] text-[#05140a]' : 'bg-[#141916] border border-white/[0.08] text-[#eef3f0]')}>
                      {l}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#98a49d] mb-2">Artists</p>
              <div className="flex flex-wrap gap-2">
                {STARTER_ARTISTS.map((a) => {
                  const active = pickArtists.includes(a);
                  return (
                    <button key={a} type="button" onClick={() => setPickArtists((p) => active ? p.filter((x) => x !== a) : [...p, a].slice(-3))} className={'px-3 py-1.5 rounded-lg text-[13px] font-medium transition ' + (active ? 'bg-[#1ed760] text-[#05140a]' : 'bg-[#141916] border border-white/[0.08] text-[#eef3f0]')}>
                      {a}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button type="button" onClick={() => setTasteModalOpen(false)} className="px-3.5 py-2 text-[13px] text-[#98a49d] hover:text-white">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  const b = saveOnboarding(pickLangs, pickArtists);
                  setBrain(b);
                  setTasteModalOpen(false);
                  loadHomeSections(b);
                }}
                className="px-5 py-2 rounded-lg bg-[#1ed760] text-[#05140a] font-semibold text-[13px]"
              >
                Save preferences
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Balanced Now Playing Modal */}
      {playerOpen && (
        <NowPlayingModal
          current={current}
          playing={playing}
          isLiked={Boolean(current && brain.liked?.[current.id])}
          currentTime={currentTime}
          duration={duration}
          shuffle={shuffle}
          repeat={repeat}
          volume={volume}
          muted={muted}
          nativeAndroid={nativeAndroid}
          playerTab={playerTab}
          setPlayerTab={setPlayerTab}
          lyrics={lyrics}
          lyricsLoading={lyricsLoading}
          activeLyricIdx={activeLyricIdx}
          singing={singing}
          micLevel={micLevel}
          micError={micError}
          queue={queue}
          likedMap={brain.liked}
          onClose={() => { setPlayerOpen(false); setPlayerTab('cover'); stopMic(); }}
          onToggleLike={() => current && handleLike(current)}
          onTogglePlay={togglePlay}
          onPrev={playPrev}
          onNext={playNext}
          onToggleShuffle={() => setShuffle((s) => !s)}
          onToggleRepeat={() => setRepeat((r) => !r)}
          onSeek={seekTo}
          onVolumeChange={(v) => { setMuted(false); setVolume(v); }}
          onToggleMute={() => setMuted((m) => !m)}
          onSingMicTap={handleSingMicTap}
          onPlayQueueTrack={(s) => playSong(s, queue, { fromQueue: true })}
          onMoveQueueTrack={moveQueueTrack}
          onRefreshQueueVibe={() => current && refillQueueInBackground(current, { replaceUpcoming: true })}
          onLikeTrack={handleLike}
          onContextMenuTrack={openContextMenu}
        />
      )}
    </div>
  );
}




