import React, { useEffect, useMemo, useRef, useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";
import { StatusBar, Style as StatusBarStyle } from "@capacitor/status-bar";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { apiMusic, inferMoodFromLyrics } from "./api.js";
import { searchMusic } from "./utils/searchMusic.js";
import { fetchLyrics } from "./lyrics.js";
import { isAndroidNative, VibeZNative } from "./utils/nativeAudio.js";
import {
  loadOfflineTracksMeta,
  importLocalAudioFile,
  downloadAuthorizedTrack,
  resolveOfflineBlobUrl,
  removeOfflineTrack,
} from "./utils/offlineStore.js";
import {
  resolveSongArtwork,
  isCompilationAlbum,
  isUnofficialTrack,
  songIdentityKey,
  sanitizeFeedArtwork,
} from "./utils/artwork.js";
import {
  VIBE_LIST,
  loadBrain,
  saveOnboarding,
  recordPlay,
  recordInteraction,
  recordTransition,
  recordQueueAdd,
  recordSearchIntent,
  recordVibeSelection,
  toggleLikeSong,
  addToPlaylist,
  makeTasteScorer,
  curateVibeBatch,
  getTasteSummary,
  rankPersonalizedFeed,
  matchesVibeStrict,
  saveSongMood,
  removeRecentSong,
} from "./brain.js";

// Expanded multi-era query pools so repeated Tune Vibe batches always have 8-10 fresh candidates
const VibeZMedia = registerPlugin("VibeZMedia");

const VIBE_QUERY_POOLS = {
  Party: [
    "bollywood party dance hits",
    "punjabi party bhangra hits",
    "bollywood club dance classics",
    "indian wedding dance hits",
    "badshah honey singh party",
    "bollywood dj dance songs 2024 2025",
  ],
  Energy: [
    "bollywood workout gym songs",
    "punjabi hype hits",
    "motivational bollywood anthem",
    "high energy hindi rock",
    "bollywood action movie songs",
    "indian hip hop rap hits",
  ],
  Romantic: [
    "bollywood romantic love songs",
    "arijit singh romantic hits",
    "classic hindi love songs",
    "shreya ghoshal romantic",
    "bollywood love ballads 2024 2025",
    "evergreen hindi romantic songs",
  ],
  Relax: [
    "hindi unplugged acoustic",
    "sufi chill bollywood",
    "soft monsoon hindi songs",
    "calm indie hindi acoustic",
    "bollywood ghazal peaceful",
    "soft night hindi songs",
  ],
  Focus: [
    "indian classical flute instrumental",
    "calm piano instrumental",
    "acoustic guitar instrumental study",
    "ambient meditation instrumental",
    "sitar santoor classical instrumental",
    "soft violin cello instrumental",
  ],
};

const LANG_OPTIONS = ["hindi", "punjabi", "english", "tamil", "telugu", "gujarati"];
const ARTIST_OPTIONS = [
  "Arijit Singh", "Pritam", "Diljit Dosanjh", "Shreya Ghoshal",
  "Anirudh Ravichander", "The Weeknd", "AP Dhillon", "Atif Aslam",
];
const HOME_CACHE_KEY = "vibez_home_cache_v6";
const SEARCH_HIST_KEY = "vibez_search_history_v1";
const TASTE_DISMISS_KEY = "vibez_taste_dismissed";
const RESUME_KEY = "vibez_resume_v1";

const loadSavedSession = () => {
  try {
    const raw = localStorage.getItem(RESUME_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data?.currentTrack?.id || !data?.currentTrack?.streamUrl) return null;
    return data;
  } catch {
    return null;
  }
};

let qidSeq = 1;
const withQid = (song, extra = {}) => ({
  ...song,
  ...extra,
  _qid: song._qid || `${song.id}_${qidSeq++}`,
});

const haptic = (style = "light") => {
  try {
    Haptics.impact({ style: style === "medium" ? ImpactStyle.Medium : ImpactStyle.Light });
  } catch {
    if (navigator.vibrate) navigator.vibrate(style === "medium" ? 18 : 9);
  }
};

const dedupeSongs = (list = []) => {
  const seenIds = new Set();
  const seenCanons = new Set();
  return list.filter((s) => {
    if (!s?.id || !s?.streamUrl) return false;
    const canon = songIdentityKey(s);
    if (seenIds.has(s.id) || seenCanons.has(canon)) return false;
    seenIds.add(s.id);
    seenCanons.add(canon);
    return true;
  });
};

const pickObjectiveTrending = (songs = []) => {
  const curYear = new Date().getFullYear();
  const clean = sanitizeFeedArtwork(songs).filter((s) => !isCompilationAlbum(s.album) && !isUnofficialTrack(s));
  const recent = clean
    .filter((s) => {
      const y = parseInt(s.year || (s.releaseDate || "").slice(0, 4), 10);
      return y >= curYear - 1;
    })
    .sort((a, b) => {
      const ya = parseInt(a.year || (a.releaseDate || "").slice(0, 4), 10) || 0;
      const yb = parseInt(b.year || (b.releaseDate || "").slice(0, 4), 10) || 0;
      if (yb !== ya) return yb - ya;
      return (Number(b.playCount) || 0) - (Number(a.playCount) || 0);
    });
  if (recent.length >= 8) return recent.slice(0, 14);
  const used = new Set(recent.map((r) => r.id));
  return [...recent, ...clean.filter((s) => !used.has(s.id))].slice(0, 14);
};

const fmtTime = (sec) => {
  if (!sec || !isFinite(sec)) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
};

const fmtTotalDuration = (songs = []) => {
  const totalSec = songs.reduce((sum, s) => sum + (Number(s.duration) || 0), 0);
  if (!totalSec) return "";
  const mins = Math.round(totalSec / 60);
  return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} hr ${mins % 60} min`;
};

const syncNativeService = (method, payload = {}) => {
  if (!isAndroidNative()) return;
  try {
    if (VibeZNative && typeof VibeZNative[method] === "function") {
      Promise.resolve(VibeZNative[method](payload)).catch(() => {});
    }
  } catch {}
};

function ActionBtn({ label, onClick, className = "icon-btn", children, onHint }) {
  const timerRef = useRef(null);
  const longFiredRef = useRef(false);

  const startPress = () => {
    longFiredRef.current = false;
    timerRef.current = setTimeout(() => {
      longFiredRef.current = true;
      haptic("light");
      if (onHint && label) onHint(label);
    }, 480);
  };
  const cancelPress = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  return (
    <button
      className={className}
      aria-label={label}
      onTouchStart={startPress}
      onTouchEnd={cancelPress}
      onTouchCancel={cancelPress}
      onMouseDown={startPress}
      onMouseUp={cancelPress}
      onMouseLeave={cancelPress}
      onClick={(e) => {
        if (longFiredRef.current) {
          e.preventDefault();
          e.stopPropagation();
          longFiredRef.current = false;
          return;
        }
        onClick?.(e);
      }}
    >
      {children}
    </button>
  );
}

/* --- Icons --- */
const I = ({ d, size = 22, fill = "none", sw = 2, children }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor"
    strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d ? <path d={d} /> : children}
  </svg>
);
const HomeI = (p) => <I {...p} d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" />;
const SearchI = (p) => <I {...p}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></I>;
const LibI = (p) => <I {...p}><path d="M5 4v16M10 4v16" /><path d="M15 5l5 14" /></I>;
const HeartI = ({ on, ...p }) => <I {...p} fill={on ? "#1ed760" : "none"} stroke={on ? "none" : "currentColor"} d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 22l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" />;
const MoreI = (p) => <I {...p} fill="currentColor" sw={0}><circle cx="12" cy="5" r="1.75" /><circle cx="12" cy="12" r="1.75" /><circle cx="12" cy="19" r="1.75" /></I>;
const XI = (p) => <I {...p} d="M18 6L6 18M6 6l12 12" />;
const ChevI = (p) => <I {...p} d="M6 9l6 6 6-6" />;
const BackI = (p) => <I {...p} d="M15 18l-6-6 6-6" />;
const NoteI = (p) => <I {...p}><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></I>;
const PlayI = (p) => <I {...p} fill="currentColor" sw={0} d="M7 4v16l13-8z" />;
const PauseI = (p) => <I {...p} fill="currentColor" sw={0}><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></I>;
const NextI = (p) => <I {...p} fill="currentColor" sw={0}><path d="M5 4l10 8-10 8z" /><rect x="17" y="4" width="3" height="16" rx="1" /></I>;
const PrevI = (p) => <I {...p} fill="currentColor" sw={0}><path d="M19 4L9 12l10 8z" /><rect x="4" y="4" width="3" height="16" rx="1" /></I>;
const ShuffleI = (p) => <I {...p}><path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" /></I>;
const RepeatI = (p) => <I {...p}><path d="M17 2l4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3" /></I>;
const QueueI = (p) => <I {...p}><path d="M4 6h16M4 12h12M4 18h8M17 15v6M14 18h6" /></I>;
const DiscI = (p) => <I {...p}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2.5" /></I>;
const UserI = (p) => <I {...p}><circle cx="12" cy="8" r="4" /><path d="M5 20a7 7 0 0 1 14 0" /></I>;
const InfoI = (p) => <I {...p}><circle cx="12" cy="12" r="9" /><path d="M12 16v-4M12 8h.01" /></I>;
const DownloadI = (p) => <I {...p}><path d="M12 3v12m0 0l-4-4m4 4l4-4" /><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /></I>;
const ClockI = (p) => <I {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></I>;
const GripI = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    {[8, 16].map((x) => [5, 12, 19].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" />))}
  </svg>
);

function Art({ item, size, radius = 8, large = false, round = false, style }) {
  const [broken, setBroken] = useState(false);
  const src = resolveSongArtwork(item, large);
  useEffect(() => { setBroken(false); }, [src]);
  const px = typeof size === "number" ? size : null;
  const iconSize = px ? Math.max(16, Math.round(px * 0.4)) : 32;
  return (
    <div
      className="art"
      style={{
        width: size,
        height: px ? size : undefined,
        aspectRatio: px ? undefined : "1/1",
        borderRadius: round ? "50%" : radius,
        ...style,
      }}
    >
      {src && !broken ? (
        <img src={src} alt="" decoding="async" loading={large ? "eager" : "lazy"} draggable={false} onError={() => setBroken(true)} />
      ) : (
        <div className="art-fallback"><NoteI size={iconSize} /></div>
      )}
    </div>
  );
}

export default function App() {
  const audioRef = useRef(null);
  const screenRef = useRef(null);
  const fileInputRef = useRef(null);
  const playedAtRef = useRef({ song: null });
  const queueReqRef = useRef(0);
  const vibeCacheRef = useRef({});
  const tuneCursorRef = useRef({});
  const tuneRecentIdsRef = useRef([]); // Rolling window of last 24 recommended IDs
  const sessionPersonalRef = useRef({ at: 0, version: -1, byVibe: {} });

  const [brain, setBrain] = useState(() => loadBrain());
  const [tab, setTab] = useState("home");
  const [homeVibe, setHomeVibe] = useState("All vibes");
  const [activeVibeContext, setActiveVibeContext] = useState("All vibes");
  const [showTaste, setShowTaste] = useState(false);
  const [toast, setToast] = useState("");
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [offlineTracks, setOfflineTracks] = useState(() => loadOfflineTracksMeta());
  const [dlProgress, setDlProgress] = useState(null);
  const [tasteDismissed, setTasteDismissed] = useState(() => {
    try { return localStorage.getItem(TASTE_DISMISS_KEY) === "1" || loadBrain().onboarded; } catch { return false; }
  });

  // Home feeds
  const [trending, setTrending] = useState(() => {
    try { return JSON.parse(localStorage.getItem(HOME_CACHE_KEY) || "{}").trending || []; } catch { return []; }
  });
  const [globalHits, setGlobalHits] = useState(() => {
    try { return JSON.parse(localStorage.getItem(HOME_CACHE_KEY) || "{}").globalHits || []; } catch { return []; }
  });
  const [personalPool, setPersonalPool] = useState([]);
  const [vibeTracks, setVibeTracks] = useState([]);
  const [loadingVibe, setLoadingVibe] = useState(false);
  const [loadingHome, setLoadingHome] = useState(false);

  // Search & persistent search history
  const [query, setQuery] = useState("");
  const [searchHistory, setSearchHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem(SEARCH_HIST_KEY) || "[]"); } catch { return []; }
  });
  const [searchRes, setSearchRes] = useState(null);
  const [searching, setSearching] = useState(false);
  const [subPage, setSubPage] = useState(null);

  // Contextual sheets
  const [menuSong, setMenuSong] = useState(null);
  const [playlistModalSong, setPlaylistModalSong] = useState(null);
  const [infoSong, setInfoSong] = useState(null);

  // Separated Current Track + History + Upcoming Queue (hydrated from last session)
  const savedInitRef = useRef(loadSavedSession());
  const pendingResumeTimeRef = useRef(savedInitRef.current?.currentTime || 0);
  const [currentTrack, setCurrentTrack] = useState(() =>
    savedInitRef.current?.currentTrack ? withQid(savedInitRef.current.currentTrack) : null
  );
  const [upcoming, setUpcoming] = useState(() =>
    (savedInitRef.current?.upcoming || []).map((s) => withQid(s))
  );
  const [playHistory, setPlayHistory] = useState(() => savedInitRef.current?.playHistory || []);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => savedInitRef.current?.currentTime || 0);
  const [duration, setDuration] = useState(() =>
    savedInitRef.current?.duration || savedInitRef.current?.currentTrack?.duration || 0
  );
  const [showPlayer, setShowPlayer] = useState(false);
  const [playerView, setPlayerView] = useState("now"); // "now" | "lyrics" | "queue"
  const [shuffle, setShuffle] = useState(() => Boolean(savedInitRef.current?.shuffle));
  const [repeatMode, setRepeatMode] = useState(() => savedInitRef.current?.repeatMode || "all"); // "off" | "all" | "one"
  const [tuning, setTuning] = useState(false);

  const engineRef = useRef({
    currentTrack: null,
    upcoming: [],
    playHistory: [],
    activeVibeContext: "All vibes",
    shuffle: false,
    repeatMode: "all",
    consecutiveErrors: 0,
    playInstance: 0,
    endedInstance: -1,
    tuningInFlight: false,
  });

  // Block 16: Unified Tab History Stack & Scroll Restoration Refs
  const tabStackRef = useRef([]);
  const scrollPosRef = useRef({ home: 0, search: 0, library: 0 });
  const keyboardOpenRef = useRef(false);
  const lastBackAtRef = useRef(0);
  const toastTimerRef = useRef(null);
  const navRef = useRef({});

  useEffect(() => { engineRef.current.currentTrack = currentTrack; }, [currentTrack]);
  useEffect(() => { engineRef.current.upcoming = upcoming; }, [upcoming]);
  useEffect(() => { engineRef.current.playHistory = playHistory; }, [playHistory]);
  useEffect(() => { engineRef.current.activeVibeContext = activeVibeContext; }, [activeVibeContext]);
  useEffect(() => { engineRef.current.shuffle = shuffle; }, [shuffle]);
  useEffect(() => { engineRef.current.repeatMode = repeatMode; }, [repeatMode]);
  useEffect(() => { keyboardOpenRef.current = keyboardOpen; }, [keyboardOpen]);
  useEffect(() => {
    navRef.current = { tab, showPlayer, playerView, subPage, showTaste, menuSong, playlistModalSong, infoSong };
  }, [tab, showPlayer, playerView, subPage, showTaste, menuSong, playlistModalSong, infoSong]);

    const savePlaybackSession = () => {
    const cur = engineRef.current.currentTrack;
    if (!cur?.id || !cur?.streamUrl) return;
    const a = audioRef.current;
    const pos = a && a.src ? (a.currentTime || 0) : pendingResumeTimeRef.current;
    const dur = a && a.duration && isFinite(a.duration) ? a.duration : (cur.duration || 0);
    try {
      localStorage.setItem(
        RESUME_KEY,
        JSON.stringify({
          currentTrack: cur,
          upcoming: (engineRef.current.upcoming || []).slice(0, 20),
          playHistory: (engineRef.current.playHistory || []).slice(0, 10),
          currentTime: Math.max(0, Number(pos.toFixed(1))),
          duration: Math.max(0, Math.round(dur)),
          activeVibeContext: engineRef.current.activeVibeContext || "All vibes",
          shuffle: engineRef.current.shuffle,
          repeatMode: engineRef.current.repeatMode,
          savedAt: Date.now(),
        })
      );
    } catch {}
  };

  useEffect(() => {
    savePlaybackSession();
  }, [currentTrack?.id, upcoming.length, shuffle, repeatMode, activeVibeContext]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (audioRef.current && !audioRef.current.paused) savePlaybackSession();
    }, 2500);
    const onHide = () => savePlaybackSession();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    window.addEventListener("beforeunload", onHide);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("beforeunload", onHide);
    };
  }, []);
  const summary = useMemo(() => getTasteSummary(brain), [brain]);
  const likedIds = useMemo(() => new Set(Object.keys(brain.liked || {})), [brain]);

  const showToast = (msg) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(""), 2100);
  };

  const selectHomeVibe = (vibe) => {
    setHomeVibe(vibe);
    recordVibeSelection(vibe);
  };

  // --- Search History ---
  const saveSearchHistoryItem = (term) => {
    const clean = String(term || "").trim();
    if (clean.length < 2) return;
    setSearchHistory((prev) => {
      const next = [clean, ...prev.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 12);
      try { localStorage.setItem(SEARCH_HIST_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  };
  const removeSearchHistoryItem = (term) => {
    setSearchHistory((prev) => {
      const next = prev.filter((x) => x !== term);
      try { localStorage.setItem(SEARCH_HIST_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  };
  const clearAllSearchHistory = () => {
    setSearchHistory([]);
    try { localStorage.removeItem(SEARCH_HIST_KEY); } catch {}
  };

  // --- StatusBar, Long-Press Guard & Keyboard Viewport ---
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
      StatusBar.setBackgroundColor({ color: "#090c0b" }).catch(() => {});
      StatusBar.setStyle({ style: StatusBarStyle.Dark }).catch(() => {});
    }

    const onContextMenu = (e) => {
      if (e.target && e.target.closest("input, textarea, [contenteditable='true']")) return;
      e.preventDefault();
    };
    document.addEventListener("contextmenu", onContextMenu);

    const vv = window.visualViewport;
    const updateViewport = () => {
      if (!vv) return;
      const diff = Math.max(0, window.innerHeight - vv.height);
      const isKb = diff > 120;
      setKeyboardOpen(isKb);
      keyboardOpenRef.current = isKb;
      document.documentElement.style.setProperty("--kb-height", isKb ? `${Math.round(diff)}px` : "0px");
    };
    if (vv) {
      vv.addEventListener("resize", updateViewport);
      vv.addEventListener("scroll", updateViewport);
    }
    return () => {
      document.removeEventListener("contextmenu", onContextMenu);
      if (vv) {
        vv.removeEventListener("resize", updateViewport);
        vv.removeEventListener("scroll", updateViewport);
      }
    };
  }, []);

  // --- Block 16: Architectural Android Back Button & Tab History ---
  const restoreScroll = (targetTab) => {
    const y = scrollPosRef.current[targetTab] || 0;
    requestAnimationFrame(() => {
      if (screenRef.current) screenRef.current.scrollTop = y;
    });
  };

  const switchTab = (nextTab) => {
    if (nextTab === tab) {
      if (subPage) { setSubPage(null); restoreScroll(tab); }
      return;
    }
    if (screenRef.current) scrollPosRef.current[tab] = screenRef.current.scrollTop;
    if (nextTab === "home") {
      tabStackRef.current = [];
    } else {
      const stack = tabStackRef.current.filter((t) => t !== nextTab);
      if (stack[stack.length - 1] !== tab) stack.push(tab);
      tabStackRef.current = stack.slice(-2);
    }
    setSubPage(null);
    setTab(nextTab);
    restoreScroll(nextTab);
  };

  const lastBackProcessedRef = useRef(0);

  const handleSystemBack = () => {
    // Debounce to prevent double-firing if both native MainActivity and Capacitor App fire
    const nowMs = Date.now();
    if (nowMs - lastBackProcessedRef.current < 180) return "HANDLED";
    lastBackProcessedRef.current = nowMs;

    // 1. Dismiss Android keyboard first (keep Search screen & results visible)
    const activeEl = document.activeElement;
    const isInputFocused = Boolean(
      activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA")
    );
    if (keyboardOpenRef.current || isInputFocused) {
      if (isInputFocused) activeEl.blur();
      setKeyboardOpen(false);
      keyboardOpenRef.current = false;
      return "HANDLED";
    }

    const s = navRef.current;
    // 2. Close any open sheet, popup or modal
    if (s.infoSong) { setInfoSong(null); return "HANDLED"; }
    if (s.playlistModalSong) { setPlaylistModalSong(null); return "HANDLED"; }
    if (s.menuSong) { setMenuSong(null); return "HANDLED"; }
    if (s.showTaste) { setShowTaste(false); return "HANDLED"; }

    // 3. Full-screen player: Lyrics / Up Next -> Player -> Minimize Player
    if (s.showPlayer) {
      if (s.playerView !== "now") {
        setPlayerView("now");
        return "HANDLED";
      }
      setShowPlayer(false);
      return "HANDLED";
    }

    // 4. Close nested Album / Artist / Playlist sub-page & restore scroll
    if (s.subPage) {
      setSubPage(null);
      restoreScroll(s.tab);
      return "HANDLED";
    }

    // 5. Navigate to previously visited tab (e.g., Search -> Library -> Home)
    if (tabStackRef.current.length > 0) {
      if (screenRef.current) scrollPosRef.current[s.tab] = screenRef.current.scrollTop;
      const prevTab = tabStackRef.current[tabStackRef.current.length - 1];
      tabStackRef.current = tabStackRef.current.slice(0, -1);
      setTab(prevTab);
      restoreScroll(prevTab);
      return "HANDLED";
    }

    // 6. If on Search or Library with no remaining stack, return to Home
    if (s.tab !== "home") {
      if (screenRef.current) scrollPosRef.current[s.tab] = screenRef.current.scrollTop;
      setTab("home");
      restoreScroll("home");
      return "HANDLED";
    }

    // 7. On Home: double-back within 2s to exit
    if (nowMs - lastBackAtRef.current < 2000) {
      return "EXIT";
    }
    lastBackAtRef.current = nowMs;
    showToast("Press back again to exit");
    return "HANDLED";
  };

    // Unified Android Back Handler: Capacitor App plugin + MainActivity bridge + DOM backbutton + Desktop popstate
  useEffect(() => {
    let mounted = true;
    let capHandle = null;

    const triggerBack = () => {
      const res = handleSystemBack();
      if (res === "EXIT" && Capacitor.isNativePlatform()) {
        CapApp.exitApp().catch(() => {});
      }
      return res;
    };

    window.__vibezBack = () => triggerBack();

    const isNative = Capacitor.isNativePlatform();
    if (isNative) {
      CapApp.addListener("backButton", () => {
        triggerBack();
      }).then((h) => {
        if (!mounted) { h.remove(); return; }
        capHandle = h;
      }).catch(() => {});
    } else {
      try {
        window.history.replaceState({ vibezRoot: true }, "");
        window.history.pushState({ vibezGuard: true }, "");
      } catch {}
    }

    const onDomBack = (e) => {
      e.preventDefault();
      triggerBack();
    };

    const onPopState = () => {
      if (isNative) return;
      const res = handleSystemBack();
      if (res === "HANDLED") {
        try { window.history.pushState({ vibezGuard: true }, ""); } catch {}
      }
    };

    document.addEventListener("backbutton", onDomBack);
    window.addEventListener("popstate", onPopState);
    return () => {
      mounted = false;
      delete window.__vibezBack;
      document.removeEventListener("backbutton", onDomBack);
      window.removeEventListener("popstate", onPopState);
      if (capHandle && typeof capHandle.remove === "function") capHandle.remove();
    };
  }, []);

  // --- Objective Charts & Personalization Pool ---
  useEffect(() => {
    let alive = true;
    const ctrl = new AbortController();
    if (!trending.length) setLoadingHome(true);
    const lang = summary.topLanguage || "hindi";

    Promise.all([
      apiMusic("newReleases", {}, { signal: ctrl.signal }).catch(() => ({ songs: [] })),
      apiMusic("trendingRegional", { lang }, { signal: ctrl.signal }).catch(() => ({ songs: [] })),
    ]).then(([fresh, reg]) => {
      if (!alive) return;
      const merged = pickObjectiveTrending([...(fresh.songs || []), ...(reg.songs || [])]);
      if (merged.length) {
        setTrending(merged);
        try {
          const prev = JSON.parse(localStorage.getItem(HOME_CACHE_KEY) || "{}");
          localStorage.setItem(HOME_CACHE_KEY, JSON.stringify({ ...prev, trending: merged.slice(0, 12) }));
        } catch {}
      }
      setLoadingHome(false);
    });

    apiMusic("trendingGlobal", {}, { signal: ctrl.signal })
      .then((glob) => {
        if (!alive) return;
        const freshGlob = pickObjectiveTrending(glob.songs || []);
        if (freshGlob.length) {
          setGlobalHits(freshGlob);
          try {
            const prev = JSON.parse(localStorage.getItem(HOME_CACHE_KEY) || "{}");
            localStorage.setItem(HOME_CACHE_KEY, JSON.stringify({ ...prev, globalHits: freshGlob.slice(0, 8) }));
          } catch {}
        }
      })
      .catch(() => {});

    return () => { alive = false; ctrl.abort(); };
  }, [summary.topLanguage]);

  useEffect(() => {
    const seedArtists = Array.from(
      new Set([...(summary.topArtists || []), ...(brain.prefs?.artists || [])])
    ).slice(0, 3);
    if (!seedArtists.length) return;
    let alive = true;
    const ctrl = new AbortController();
    Promise.all(
      seedArtists.map((a) => apiMusic("search", { q: a, n: 12 }, { signal: ctrl.signal }).catch(() => ({ songs: [] })))
    ).then((results) => {
      if (!alive) return;
      setPersonalPool(sanitizeFeedArtwork(results.flatMap((r) => r.songs || [])));
    });
    return () => { alive = false; ctrl.abort(); };
  }, [summary.topArtist, (brain.prefs?.artists || []).join(",")]);

  // Strict Dynamic Vibe Loader (Block 5)
  useEffect(() => {
    if (homeVibe === "All vibes") return;
    if (vibeCacheRef.current[homeVibe]?.length) {
      setVibeTracks(vibeCacheRef.current[homeVibe]);
      setLoadingVibe(false);
      return;
    }
    let alive = true;
    const ctrl = new AbortController();
    setLoadingVibe(true);
    setVibeTracks([]);

    const queries = (VIBE_QUERY_POOLS[homeVibe] || [homeVibe]).slice(0, 3);
    Promise.all(
      queries.map((q) => apiMusic("search", { q, n: 18 }, { signal: ctrl.signal }).catch(() => ({ songs: [] })))
    ).then((results) => {
      if (!alive) return;
      const tagged = results.flatMap((r) => (r.songs || []).map((s) => ({ ...s, _vibeHint: homeVibe })));
      const strict = sanitizeFeedArtwork(dedupeSongs(tagged)).filter(
        (s) => !isCompilationAlbum(s.album) && !isUnofficialTrack(s) && matchesVibeStrict(s, homeVibe, loadBrain(), 0.58)
      );
      vibeCacheRef.current[homeVibe] = strict.slice(0, 22);
      setVibeTracks(vibeCacheRef.current[homeVibe]);
      setLoadingVibe(false);
    });
    return () => { alive = false; ctrl.abort(); };
  }, [homeVibe]);

  // Session-stable Personalized Home Picks (Block 4)
  const personalizedForVibe = useMemo(() => {
    if (!summary.hasProfileSignals) return [];
    const snap = sessionPersonalRef.current;
    const stale = Date.now() - snap.at > 15 * 60 * 1000 || Math.abs(summary.signalVersion - snap.version) >= 4;
    if (!stale && snap.byVibe[homeVibe]?.length) return snap.byVibe[homeVibe];

    const combined = [
      ...personalPool,
      ...summary.likedSongs,
      ...summary.recentSongs,
      ...(homeVibe === "All vibes" ? trending : vibeTracks),
    ];
    const ranked = rankPersonalizedFeed(combined, { vibe: homeVibe, b: brain, limit: 10 });
    if (ranked.length) {
      snap.at = Date.now();
      snap.version = summary.signalVersion;
      snap.byVibe[homeVibe] = ranked;
    }
    return ranked;
  }, [personalPool, trending, vibeTracks, homeVibe, summary.hasProfileSignals, summary.signalVersion]);

  // Debounced Search
  useEffect(() => {
    const q = query.trim();
    if (!q) { setSearchRes(null); setSearching(false); return; }
    const ctrl = new AbortController();
    setSearching(true);
    const timer = setTimeout(() => {
      searchMusic(q, makeTasteScorer(loadBrain()), { signal: ctrl.signal })
        .then((res) => {
          setSearchRes(res);
          setSearching(false);
          if (res.subject && (res.primarySongs.length || res.artist)) {
            recordSearchIntent(res.artist?.name || res.subject);
          }
        })
        .catch(() => setSearching(false));
    }, 260);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [query]);

  // --- Playback & Auto-Next Engine (Block 2) ---
  const flushInteraction = () => {
    const prev = playedAtRef.current.song;
    const a = audioRef.current;
    if (prev && a && !prev._isLocal) {
      const listened = a.currentTime || 0;
      const total = a.duration || prev.duration || 0;
      if (listened > 2 && total > 0) setBrain(recordInteraction(prev, listened, total));
    }
  };

  const syncMediaSession = (song, stateStr = "playing") => {
    if (!song) return;
    const artUrl = resolveSongArtwork(song, true);
    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: song.title,
          artist: song.artist,
          album: song.album || "VibeZ",
          artwork: artUrl ? [{ src: artUrl, sizes: "500x500", type: "image/jpeg" }] : [],
        });
        navigator.mediaSession.playbackState = stateStr;
      } catch {}
    }
    syncNativeService("updateMetadata", {
      id: song.id,
      title: song.title,
      artist: song.artist,
      album: song.album || "VibeZ",
      artwork: artUrl || "",
      isPlaying: stateStr === "playing",
    });
    if (Capacitor.isNativePlatform()) {
      const a = audioRef.current;
      VibeZMedia.update({
        title: song.title,
        artist: song.artist,
        album: song.album || "VibeZ",
        artwork: artUrl || "",
        isPlaying: stateStr === "playing",
        durationMs: Math.round((a?.duration || song.duration || 0) * 1000),
        positionMs: Math.round((a?.currentTime || 0) * 1000),
      }).catch(() => {});
    }
  };

  const startAudioStream = async (song, forceRestart = false, startAtSec = 0) => {
    const a = audioRef.current;
    if (!a || !song?.streamUrl) return;
    const myInstance = ++engineRef.current.playInstance;

    let playUrl = song.streamUrl;
    if (song._isLocal) {
      playUrl = await resolveOfflineBlobUrl(song.id);
      if (!playUrl || myInstance !== engineRef.current.playInstance) return;
    }

    if (a.src !== playUrl) {
      a.src = playUrl;
      a.load();
    } else if (forceRestart) {
      a.currentTime = 0;
    }

    if (startAtSec > 0) {
      const applySeek = () => {
        if (myInstance !== engineRef.current.playInstance) return;
        try {
          const cap = a.duration && isFinite(a.duration) ? Math.max(0, a.duration - 1) : startAtSec;
          a.currentTime = Math.min(startAtSec, cap);
          setCurrentTime(a.currentTime);
        } catch {}
      };
      if (a.readyState >= 1) applySeek();
      else a.addEventListener("loadedmetadata", applySeek, { once: true });
    }

    syncMediaSession(song, "playing");

    const attemptPlay = (retriesLeft) => {
      const p = a.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          if (myInstance !== engineRef.current.playInstance) return;
          engineRef.current.consecutiveErrors = 0;
          setPlaying(true);
        }).catch(() => {
          if (myInstance !== engineRef.current.playInstance) return;
          if (retriesLeft > 0) {
            setTimeout(() => {
              if (myInstance === engineRef.current.playInstance) attemptPlay(retriesLeft - 1);
            }, 450);
          } else {
            setPlaying(false);
          }
        });
      }
    };
    attemptPlay(1);
  };

  // Fetch multi-query pool for a specific vibe (Block 3)
  const fetchVibeCandidates = async (vibe, seedSong, cursor = 0) => {
    if (vibe && vibe !== "All vibes") {
      const poolQueries = VIBE_QUERY_POOLS[vibe] || [vibe];
      const qs = [0, 1, 2].map((offset) => poolQueries[(cursor + offset) % poolQueries.length]);
      const responses = await Promise.all(
        qs.map((q) => apiMusic("search", { q, n: 24 }).catch(() => ({ songs: [] })))
      );
      const combined = responses.flatMap((r) => (r.songs || []).map((s) => ({ ...s, _vibeHint: vibe })));
      return sanitizeFeedArtwork(combined);
    }
    const poolRes = await apiMusic("buildCandidatePool", { seed: seedSong }).catch(() => ({ songs: [] }));
    return poolRes.songs || [];
  };

  const pushRecentRecommended = (tracks) => {
    const ids = tracks.map((t) => t.id);
    tuneRecentIdsRef.current = [...tuneRecentIdsRef.current, ...ids].slice(-24);
  };

  const autoSeedUpcoming = (seedSong, vibeCtx) => {
    if (!seedSong || seedSong._isLocal) return;
    const reqId = ++queueReqRef.current;
    setTimeout(async () => {
      if (reqId !== queueReqRef.current) return;
      try {
        const candidates = await fetchVibeCandidates(vibeCtx, seedSong, 0);
        if (reqId !== queueReqRef.current) return;
        const manualItems = engineRef.current.upcoming.filter((x) => x._source === "manual");
        const batch = curateVibeBatch({
          candidates,
          activeVibe: vibeCtx,
          currentTrack: engineRef.current.currentTrack || seedSong,
          preservedQueue: manualItems,
          recentRecommendedIds: tuneRecentIdsRef.current,
          b: loadBrain(),
          targetCount: 10,
        });
        if (!batch.length) return;
        pushRecentRecommended(batch);
        const nextUp = [...manualItems, ...batch.map((s) => withQid(s, { _source: "auto" }))];
        engineRef.current.upcoming = nextUp;
        setUpcoming(nextUp);
      } catch {}
    }, 300);
  };

  // Block 3: Complete Batch Tune Vibe — replaces previous auto tracks, preserves manual tracks & current song
  const handleTuneVibe = async () => {
    if (engineRef.current.tuningInFlight) return;
    const cur = engineRef.current.currentTrack;
    const vibe = engineRef.current.activeVibeContext || "All vibes";
    if (!cur) return;

    engineRef.current.tuningInFlight = true;
    setTuning(true);
    haptic("light");

    try {
      const cursor = tuneCursorRef.current[vibe] || 0;
      tuneCursorRef.current[vibe] = cursor + 3;

      const candidates = await fetchVibeCandidates(vibe, cur, cursor);
      const manualItems = engineRef.current.upcoming.filter((x) => x._source === "manual");
      const batch = curateVibeBatch({
        candidates,
        activeVibe: vibe,
        currentTrack: engineRef.current.currentTrack,
        preservedQueue: manualItems,
        recentRecommendedIds: tuneRecentIdsRef.current,
        b: loadBrain(),
        targetCount: 10,
      });

      if (batch.length > 0) {
        pushRecentRecommended(batch);
        const nextUp = [...manualItems, ...batch.map((s) => withQid(s, { _source: "auto" }))];
        engineRef.current.upcoming = nextUp;
        setUpcoming(nextUp);
        const label = vibe === "All vibes" ? "recommended" : vibe;
        showToast(`${batch.length} fresh ${label} ${batch.length === 1 ? "track" : "tracks"} queued`);
      } else {
        showToast(
          vibe === "All vibes"
            ? "No additional verified matches found"
            : `Not enough verified ${vibe} tracks available right now`
        );
      }
    } catch {
      showToast("Could not refresh recommendations — check connection");
    } finally {
      engineRef.current.tuningInFlight = false;
      setTuning(false);
    }
  };

  const activateTrack = (nextSong, { fromAutoplay = false, pushCurrentToHistory = true } = {}) => {
    if (!nextSong?.streamUrl) return;
    flushInteraction();
    const prev = engineRef.current.currentTrack;
    if (prev && prev.id !== nextSong.id && !nextSong._isLocal) recordTransition(prev, nextSong);
    if (pushCurrentToHistory && prev) {
      setPlayHistory((h) => {
        const nextH = [prev, ...h].slice(0, 30);
        engineRef.current.playHistory = nextH;
        return nextH;
      });
    }
    if (!nextSong._isLocal) setBrain(recordPlay(nextSong, { fromAutoplay }));
    playedAtRef.current = { song: nextSong };
    engineRef.current.currentTrack = nextSong;
    setCurrentTrack(nextSong);
    setCurrentTime(0);
    setDuration(nextSong.duration || 0);
    startAudioStream(nextSong, true);
  };

  const playSong = (song, { fromSearch = false, open = true, list = null, autoMix = true, vibeContext = null } = {}) => {
    if (!song?.streamUrl) return;
    pendingResumeTimeRef.current = 0;
    flushInteraction();
    const prev = engineRef.current.currentTrack;
    if (prev && prev.id !== song.id && !song._isLocal) recordTransition(prev, song);
    if (prev) {
      setPlayHistory((h) => {
        const nextH = [prev, ...h].slice(0, 30);
        engineRef.current.playHistory = nextH;
        return nextH;
      });
    }
    if (!song._isLocal) setBrain(recordPlay(song, { fromSearch, fromAutoplay: false }));
    playedAtRef.current = { song };
    engineRef.current.consecutiveErrors = 0;

    const resolvedVibe = vibeContext || (tab === "home" ? homeVibe : "All vibes");
    engineRef.current.activeVibeContext = resolvedVibe;
    setActiveVibeContext(resolvedVibe);

    const activeItem = withQid(song);
    engineRef.current.currentTrack = activeItem;
    setCurrentTrack(activeItem);

    const validList = Array.isArray(list) ? dedupeSongs(list) : [];
    if (!autoMix && validList.length > 1) {
      const idx = validList.findIndex((s) => s.id === song.id);
      const after = idx >= 0 ? validList.slice(idx + 1) : validList.filter((s) => s.id !== song.id);
      const nextUp = after.map((s) => withQid(s, { _source: "manual" }));
      engineRef.current.upcoming = nextUp;
      setUpcoming(nextUp);
    } else {
      engineRef.current.upcoming = [];
      setUpcoming([]);
      autoSeedUpcoming(activeItem, resolvedVibe);
    }

    setCurrentTime(0);
    setDuration(song.duration || 0);
    startAudioStream(activeItem, true);
    if (open) {
      setPlayerView("now");
      setShowPlayer(true);
    }
  };

  const advanceNext = ({ fromAutoplay = false, isErrorSkip = false } = {}) => {
    const { currentTrack: cur, upcoming: up, playHistory: hist, shuffle: isShuf, repeatMode: rep, activeVibeContext: vibe } = engineRef.current;

    if (fromAutoplay && !isErrorSkip && rep === "one" && cur) {
      startAudioStream(cur, true);
      return;
    }

    if (up.length > 0) {
      const pickIdx = isShuf && up.length > 1 ? Math.floor(Math.random() * up.length) : 0;
      const nextSong = up[pickIdx];
      const remaining = up.filter((_, i) => i !== pickIdx);
      engineRef.current.upcoming = remaining;
      setUpcoming(remaining);
      activateTrack(nextSong, { fromAutoplay, pushCurrentToHistory: true });
      if (remaining.length <= 2 && !nextSong._isLocal) {
        autoSeedUpcoming(nextSong, vibe);
      }
      return;
    }

    if (rep === "all" && (hist.length > 0 || cur)) {
      const cycle = [...hist.slice().reverse(), ...(cur ? [cur] : [])];
      if (cycle.length > 0) {
        const [first, ...rest] = cycle;
        const nextUp = rest.map((s) => withQid(s, { _source: "auto" }));
        engineRef.current.upcoming = nextUp;
        engineRef.current.playHistory = [];
        setUpcoming(nextUp);
        setPlayHistory([]);
        activateTrack(first, { fromAutoplay, pushCurrentToHistory: false });
        return;
      }
    }

    setPlaying(false);
    if (cur) syncMediaSession(cur, "paused");
  };

  const stepPrevious = () => {
    const a = audioRef.current;
    if (a && a.currentTime > 3) {
      a.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const hist = engineRef.current.playHistory;
    if (!hist.length) {
      if (a) { a.currentTime = 0; setCurrentTime(0); }
      return;
    }
    const [prevSong, ...restHist] = hist;
    const cur = engineRef.current.currentTrack;
    engineRef.current.playHistory = restHist;
    setPlayHistory(restHist);
    if (cur) {
      const nextUp = [withQid(cur, { _source: "manual" }), ...engineRef.current.upcoming];
      engineRef.current.upcoming = nextUp;
      setUpcoming(nextUp);
    }
    activateTrack(prevSong, { fromAutoplay: false, pushCurrentToHistory: false });
  };

  const jumpToUpcomingIndex = (idx) => {
    const up = engineRef.current.upcoming;
    if (idx < 0 || idx >= up.length) return;
    const target = up[idx];
    const remaining = up.slice(idx + 1);
    engineRef.current.upcoming = remaining;
    setUpcoming(remaining);
    activateTrack(target, { fromAutoplay: false, pushCurrentToHistory: true });
  };

  const playShuffledList = (songs = []) => {
    const clean = dedupeSongs(songs);
    if (!clean.length) return;
    const shuffled = [...clean].sort(() => Math.random() - 0.5);
    setShuffle(true);
    playSong(shuffled[0], { list: shuffled, autoMix: false, open: true, vibeContext: "All vibes" });
  };

  const togglePlay = () => {
    const a = audioRef.current;
    const cur = engineRef.current.currentTrack;
    if (!a || !cur) return;
    if (!a.src) {
      const resumeAt = pendingResumeTimeRef.current || 0;
      pendingResumeTimeRef.current = 0;
      startAudioStream(cur, false, resumeAt);
      return;
    }
    if (a.paused) {
      a.play().then(() => { setPlaying(true); syncMediaSession(cur, "playing"); }).catch(() => {});
    } else {
      a.pause();
      setPlaying(false);
      syncMediaSession(cur, "paused");
      savePlaybackSession();
    }
  };

  const handleSeek = (ratio) => {
    const a = audioRef.current;
    const dur = a?.duration || duration;
    if (!a || !dur) return;
    const t = Math.max(0, Math.min(dur, ratio * dur));
    a.currentTime = t;
    setCurrentTime(t);
  };

  const handleSeekSeconds = (sec) => {
    const a = audioRef.current;
    if (!a || typeof sec !== "number" || !isFinite(sec)) return;
    const dur = a.duration || duration || 0;
    const t = Math.max(0, dur ? Math.min(dur, sec) : sec);
    a.currentTime = t;
    setCurrentTime(t);
    if (a.paused) {
      a.play().then(() => setPlaying(true)).catch(() => {});
    }
  };

  const handleRemoveRecent = (songId) => {
    haptic("light");
    setBrain(removeRecentSong(songId));
    showToast("Removed from Recently Played");
  };

  useEffect(() => {
    window.__vibezMediaAction = (act) => {
      if (act === "play" || act === "pause") togglePlay();
      else if (act === "next") advanceNext({ fromAutoplay: false });
      else if (act === "prev") stepPrevious();
    };
    return () => { delete window.__vibezMediaAction; };
  }, []);

  const cycleRepeat = () => {
    haptic("light");
    setRepeatMode((m) => (m === "off" ? "all" : m === "all" ? "one" : "off"));
  };

  const playNextInQueue = (song) => {
    if (!song?.streamUrl) return;
    if (!engineRef.current.currentTrack) {
      playSong(song, { open: false, autoMix: true });
      showToast("Playing now");
      return;
    }
    const nextUp = [withQid(song, { _queueReason: "Playing next", _source: "manual" }), ...engineRef.current.upcoming];
    engineRef.current.upcoming = nextUp;
    setUpcoming(nextUp);
    setBrain(recordQueueAdd(song));
    showToast("Will play next");
  };

  const addToEndOfQueue = (song) => {
    if (!song?.streamUrl) return;
    if (!engineRef.current.currentTrack) {
      playSong(song, { open: false, autoMix: true });
      showToast("Playing now");
      return;
    }
    const nextUp = [...engineRef.current.upcoming, withQid(song, { _queueReason: "Added to queue", _source: "manual" })];
    engineRef.current.upcoming = nextUp;
    setUpcoming(nextUp);
    setBrain(recordQueueAdd(song));
    showToast("Added to queue");
  };

  const handleToggleLike = (song) => {
    if (!song?.id) return;
    haptic("light");
    const wasLiked = likedIds.has(song.id);
    setBrain(toggleLikeSong(song));
    showToast(wasLiked ? "Removed from Liked Songs" : "Added to Liked Songs");
  };

  // Block 6: Authorized Download & Local Audio Import
  const handleAuthorizedDownload = async (song) => {
    if (!song?.downloadPermitted || !song?.downloadUrl) return;
    try {
      setDlProgress({ title: song.title, pct: 0 });
      const res = await downloadAuthorizedTrack(song, (pct) => setDlProgress({ title: song.title, pct }));
      setOfflineTracks(loadOfflineTracksMeta());
      showToast(res.duplicate ? "Already in Downloads" : `Saved "${song.title}" for offline play`);
    } catch (err) {
      showToast(err?.message || "Download failed");
    } finally {
      setDlProgress(null);
    }
  };

  const handleImportLocalAudio = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    let added = 0;
    let dups = 0;
    for (const f of files) {
      try {
        const res = await importLocalAudioFile(f);
        if (res.duplicate) dups++;
        else added++;
      } catch {
        showToast("Storage full or unsupported audio file");
      }
    }
    setOfflineTracks(loadOfflineTracksMeta());
    if (added > 0) showToast(`Saved ${added} offline ${added === 1 ? "track" : "tracks"}`);
    else if (dups > 0) showToast("Track already in Downloads");
  };

  const handleRemoveOffline = async (id) => {
    const next = await removeOfflineTrack(id);
    setOfflineTracks(next);
    showToast("Removed from Downloads");
  };

  // --- Sub-pages ---
  const openAlbumPage = async (albumMeta) => {
    const albumId = albumMeta?.id || albumMeta?.albumId;
    if (!albumId) return;
    if (screenRef.current) scrollPosRef.current[tab] = screenRef.current.scrollTop;
    setShowPlayer(false);
    setSubPage({
      type: "album",
      data: {
        id: albumId,
        title: albumMeta.title || albumMeta.album || "Album",
        artist: albumMeta.artist || "",
        artistId: albumMeta.artistIds?.[0] || "",
        year: albumMeta.year || "",
        releaseDate: albumMeta.releaseDate || "",
        image: albumMeta.image || "",
      },
      songs: [],
      loading: true,
    });
    if (screenRef.current) screenRef.current.scrollTop = 0;
    try {
      const res = await apiMusic("albumSongs", { albumId });
      setSubPage({
        type: "album",
        data: {
          id: albumId,
          title: res.albumTitle || albumMeta.title || albumMeta.album || "Album",
          artist: res.albumArtist || albumMeta.artist || "",
          artistId: res.songs?.[0]?.artistIds?.[0] || albumMeta.artistIds?.[0] || "",
          year: res.albumYear || albumMeta.year || "",
          releaseDate: res.releaseDate || "",
          image: res.albumImage || albumMeta.image || "",
        },
        songs: res.songs || [],
        loading: false,
      });
    } catch {
      setSubPage((prev) => (prev ? { ...prev, loading: false } : null));
    }
  };

  const openArtistPage = async (artistMeta) => {
    const artistId = artistMeta?.id || artistMeta?.artistIds?.[0] || artistMeta?.artistId;
    const artistName =
      artistMeta?.name || artistMeta?.primaryArtists?.[0] || String(artistMeta?.artist || "").split(",")[0].trim();
    if (!artistId && !artistName) return;
    if (screenRef.current) scrollPosRef.current[tab] = screenRef.current.scrollTop;
    setShowPlayer(false);
    setSubPage({
      type: "artist",
      data: { _kind: "artist", id: artistId || "", name: artistName || "Artist", image: artistMeta?.image || "" },
      songs: [],
      loading: true,
    });
    if (screenRef.current) screenRef.current.scrollTop = 0;
    try {
      let songs = [];
      let img = artistMeta?.image || "";
      let name = artistName;
      if (artistId) {
        const res = await apiMusic("artistSongs", { artistId });
        songs = res.songs || [];
        if (res.artistImage) img = res.artistImage;
        if (res.artistName) name = res.artistName;
      }
      if (!songs.length && artistName) {
        const res = await apiMusic("search", { q: artistName, n: 25 });
        songs = (res.songs || []).filter((s) => !isUnofficialTrack(s));
      }
      setSubPage({ type: "artist", data: { _kind: "artist", id: artistId || "", name, image: img }, songs, loading: false });
    } catch {
      setSubPage((prev) => (prev ? { ...prev, loading: false } : null));
    }
  };

  const openPlaylistPage = (pl) => {
    if (!pl) return;
    if (screenRef.current) scrollPosRef.current[tab] = screenRef.current.scrollTop;
    setSubPage({ type: "playlist", data: pl, songs: pl.songs || [], loading: false });
    if (screenRef.current) screenRef.current.scrollTop = 0;
  };

  // --- Audio & Media Session Listeners ---
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;

    const onTime = () => {
      const t = a.currentTime || 0;
      setCurrentTime(t);
      if ("mediaSession" in navigator && typeof navigator.mediaSession.setPositionState === "function" && a.duration && isFinite(a.duration)) {
        try {
          navigator.mediaSession.setPositionState({ duration: a.duration, playbackRate: a.playbackRate || 1, position: Math.min(a.duration, t) });
        } catch {}
      }
    };
    const onMeta = () => { if (a.duration && isFinite(a.duration)) setDuration(a.duration); };
    const onPlay = () => {
      engineRef.current.consecutiveErrors = 0;
      setPlaying(true);
      syncMediaSession(engineRef.current.currentTrack, "playing");
    };
    const onPause = () => {
      setPlaying(false);
      syncMediaSession(engineRef.current.currentTrack, "paused");
    };
    const onEnded = () => {
      if (engineRef.current.endedInstance === engineRef.current.playInstance) return;
      engineRef.current.endedInstance = engineRef.current.playInstance;
      advanceNext({ fromAutoplay: true, isErrorSkip: false });
    };
    const onError = () => {
      if (!a.src) return;
      engineRef.current.consecutiveErrors += 1;
      if (engineRef.current.consecutiveErrors <= 3 && engineRef.current.upcoming.length > 0) {
        showToast("Track unavailable — skipping to next");
        advanceNext({ fromAutoplay: true, isErrorSkip: true });
      } else {
        setPlaying(false);
        showToast("Unable to play audio stream");
      }
    };

    a.addEventListener("timeupdate", onTime);
    a.addEventListener("loadedmetadata", onMeta);
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onPause);
    a.addEventListener("ended", onEnded);
    a.addEventListener("error", onError);

    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.setActionHandler("play", togglePlay);
        navigator.mediaSession.setActionHandler("pause", togglePlay);
        navigator.mediaSession.setActionHandler("previoustrack", stepPrevious);
        navigator.mediaSession.setActionHandler("nexttrack", () => advanceNext({ fromAutoplay: false }));
        navigator.mediaSession.setActionHandler("seekto", (d) => {
          if (typeof d.seekTime === "number" && a.duration && isFinite(a.duration)) {
            a.currentTime = Math.max(0, Math.min(a.duration, d.seekTime));
            setCurrentTime(a.currentTime);
          }
        });
      } catch {}
    }

    return () => {
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("loadedmetadata", onMeta);
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onPause);
      a.removeEventListener("ended", onEnded);
      a.removeEventListener("error", onError);
    };
  }, []);

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const hasMini = Boolean(currentTrack && !showPlayer && !keyboardOpen);

  return (
    <div className="shell">
      <audio ref={audioRef} playsInline preload="auto" />
      <input ref={fileInputRef} type="file" accept="audio/*" multiple style={{ display: "none" }} onChange={handleImportLocalAudio} />

      <div ref={screenRef} className={"screen" + (hasMini ? " screen--with-mini" : "") + (keyboardOpen ? " screen--kb" : "")}>
        {subPage ? (
          <CollectionPage
            subPage={subPage}
            activeTrackId={currentTrack?.id}
            onBack={() => { setSubPage(null); restoreScroll(tab); }}
            onOpenArtist={openArtistPage}
            onPlayAll={(songs) => songs.length && playSong(songs[0], { list: songs, autoMix: false, open: true, vibeContext: "All vibes" })}
            onShuffle={(songs) => playShuffledList(songs)}
            onPlayTrack={(s, list) => playSong(s, { list, autoMix: false, open: true, vibeContext: "All vibes" })}
            onOpenMenu={(s) => setMenuSong(s)}
          />
        ) : (
          <>
            {tab === "home" && (
              <HomeScreen
                mood={homeVibe}
                setMood={selectHomeVibe}
                trending={trending}
                globalHits={globalHits}
                vibeTracks={vibeTracks}
                personalized={personalizedForVibe}
                slotTitle={summary.slotTitle}
                loading={loadingHome}
                loadingVibe={loadingVibe}
                showTasteCard={!tasteDismissed}
                onOpenTaste={() => setShowTaste(true)}
                onDismissTaste={() => {
                  try { localStorage.setItem(TASTE_DISMISS_KEY, "1"); } catch {}
                  setTasteDismissed(true);
                }}
                onPlay={(s, vibeCtx) => playSong(s, { open: true, autoMix: true, vibeContext: vibeCtx })}
                onOpenMenu={(s) => setMenuSong(s)}
              />
            )}
            {tab === "search" && (
              <SearchScreen
                query={query}
                setQuery={setQuery}
                history={searchHistory}
                onSelectHistory={(term) => setQuery(term)}
                onRemoveHistory={removeSearchHistoryItem}
                onClearHistory={clearAllSearchHistory}
                res={searchRes}
                searching={searching}
                activeTrackId={currentTrack?.id}
                onOpenAlbum={(a) => { saveSearchHistoryItem(query || a.title); openAlbumPage(a); }}
                onOpenArtist={(a) => { saveSearchHistoryItem(query || a.name); openArtistPage(a); }}
                onPlay={(s) => { saveSearchHistoryItem(query || s.title); playSong(s, { fromSearch: true, open: true, autoMix: true, vibeContext: "All vibes" }); }}
                onOpenMenu={(s) => setMenuSong(s)}
              />
            )}
            {tab === "library" && (
              <LibraryScreen
                likedSongs={summary.likedSongs}
                recentSongs={summary.recentSongs}
                playlists={summary.playlists}
                offlineTracks={offlineTracks}
                dlProgress={dlProgress}
                activeTrackId={currentTrack?.id}
                onImportOffline={() => fileInputRef.current?.click()}
                onRemoveOffline={handleRemoveOffline}
                onOpenPlaylist={openPlaylistPage}
                onShuffleList={playShuffledList}
                onRemoveRecent={handleRemoveRecent}
                onPlay={(s, list, keepList) => playSong(s, { open: true, list, autoMix: !keepList, vibeContext: "All vibes" })}
                onOpenMenu={(s) => setMenuSong(s)}
              />
            )}
          </>
        )}
      </div>

      {hasMini && (
        <div className="mini" onClick={() => { setPlayerView("now"); setShowPlayer(true); }}>
          <Art item={currentTrack} size={42} radius={6} />
          <div className="mini-t">
            <b>{currentTrack.title}</b>
            <small>{currentTrack.artist}</small>
          </div>
          <ActionBtn label={playing ? "Pause" : "Play"} onHint={showToast} onClick={(e) => { e.stopPropagation(); togglePlay(); }}>
            {playing ? <PauseI size={20} /> : <PlayI size={20} />}
          </ActionBtn>
          <div className="mini-bar"><i style={{ width: `${progress * 100}%` }} /></div>
        </div>
      )}

      {!keyboardOpen && (
        <nav className="nav">
          {[["home", "Home", HomeI], ["search", "Search", SearchI], ["library", "Library", LibI]].map(([k, l, Ic]) => (
            <button key={k} className={tab === k ? "on" : ""} onClick={() => switchTab(k)}>
              <Ic size={20} /><span>{l}</span>
            </button>
          ))}
        </nav>
      )}

      {showPlayer && currentTrack && (
        <Player
          track={currentTrack}
          upcoming={upcoming}
          setUpcoming={(nextUp) => { engineRef.current.upcoming = nextUp; setUpcoming(nextUp); }}
          activeVibeContext={activeVibeContext}
          jumpToUpcoming={jumpToUpcomingIndex}
          playerView={playerView}
          setPlayerView={setPlayerView}
          playing={playing}
          togglePlay={togglePlay}
          currentTime={currentTime}
          duration={duration}
          progress={progress}
          onSeek={handleSeek}
          onSeekSeconds={handleSeekSeconds}
          onClose={() => setShowPlayer(false)}
          onPrev={stepPrevious}
          onNext={() => advanceNext({ fromAutoplay: false })}
          shuffle={shuffle}
          setShuffle={setShuffle}
          repeatMode={repeatMode}
          onCycleRepeat={cycleRepeat}
          liked={likedIds.has(currentTrack.id)}
          toggleLike={() => handleToggleLike(currentTrack)}
          onTune={handleTuneVibe}
          tuning={tuning}
          onOpenMenu={() => setMenuSong(currentTrack)}
          onHint={showToast}
        />
      )}

      {menuSong && (
        <SongOptionsSheet
          song={menuSong}
          isLiked={likedIds.has(menuSong.id)}
          onClose={() => setMenuSong(null)}
          onPlayNext={() => { playNextInQueue(menuSong); setMenuSong(null); }}
          onAddToQueue={() => { addToEndOfQueue(menuSong); setMenuSong(null); }}
          onAddToPlaylist={() => { setPlaylistModalSong(menuSong); setMenuSong(null); }}
          onDownload={menuSong.downloadPermitted && menuSong.downloadUrl ? () => { const s = menuSong; setMenuSong(null); handleAuthorizedDownload(s); } : null}
          onToggleLike={() => { handleToggleLike(menuSong); setMenuSong(null); }}
          onGoToAlbum={menuSong.albumId ? () => { const s = menuSong; setMenuSong(null); openAlbumPage(s); } : null}
          onGoToArtist={(menuSong.artistIds?.[0] || menuSong.artist) && !menuSong._isLocal ? () => { const s = menuSong; setMenuSong(null); openArtistPage(s); } : null}
          onViewInfo={() => { setInfoSong(menuSong); setMenuSong(null); }}
        />
      )}

      {playlistModalSong && (
        <PlaylistPickerModal
          playlists={summary.playlists}
          onClose={() => setPlaylistModalSong(null)}
          onSelect={(name) => {
            setBrain(addToPlaylist(name, playlistModalSong));
            showToast(`Added to ${name}`);
            setPlaylistModalSong(null);
          }}
        />
      )}

      {infoSong && <SongInfoModal song={infoSong} onClose={() => setInfoSong(null)} />}

      {showTaste && (
        <TasteModal
          prefs={brain.prefs}
          onClose={() => setShowTaste(false)}
          onLater={() => {
            try { localStorage.setItem(TASTE_DISMISS_KEY, "1"); } catch {}
            setTasteDismissed(true);
            setShowTaste(false);
          }}
          onSave={(langs, artists) => {
            setBrain(saveOnboarding(langs, artists));
            try { localStorage.setItem(TASTE_DISMISS_KEY, "1"); } catch {}
            setTasteDismissed(true);
            setShowTaste(false);
          }}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

/* ==================== HOME SCREEN ==================== */
function HomeScreen({
  mood, setMood, trending, globalHits, vibeTracks, personalized, slotTitle,
  loading, loadingVibe, showTasteCard, onOpenTaste, onDismissTaste, onPlay, onOpenMenu,
}) {
  const heroTrack = vibeTracks[0];
  return (
    <>
      <header className="top">
        <div className="logo">
          <svg width="22" height="22" viewBox="0 0 26 26" fill="#1ed760" aria-hidden="true">
            {[[3, 10, 6], [8, 5, 16], [13, 8, 10], [18, 3, 20], [23, 9, 8]].map(([x, y, h], i) => (
              <rect key={i} x={x - 1} y={y} width="2.4" height={h} rx="1.2" />
            ))}
          </svg>
          <h1>VibeZ</h1>
        </div>
      </header>

      <div className="chips">
        {VIBE_LIST.map((m) => (
          <button key={m} className={m === mood ? "chip on" : "chip"} onClick={() => setMood(m)}>{m}</button>
        ))}
      </div>

      {showTasteCard && mood === "All vibes" && (
        <div className="surface taste">
          <h3>Tune VibeZ to your taste</h3>
          <p>Optional: pick favourite languages and artists to personalise your Home feed.</p>
          <div className="taste-btns">
            <button className="btn-green" style={{ flex: 1 }} onClick={onOpenTaste}>Choose favourites</button>
            <button className="btn-ghost" onClick={onDismissTaste}>Later</button>
          </div>
        </div>
      )}

      {mood === "All vibes" ? (
        <>
          {personalized.length > 0 && (
            <section className="section">
              <div className="sec-head">
                <h2>{slotTitle}</h2>
                <p className="sub">Based on your listening history</p>
              </div>
              <div className="hscroll">
                {personalized.slice(0, 10).map((t) => (
                  <div key={`p-${t.id}`} className="hcard" onClick={() => onPlay(t, "All vibes")}>
                    <Art item={t} radius={8} />
                    <b>{t.title}</b>
                    <small>{t.artist}</small>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="section">
            <div className="sec-head">
              <h2>Trending in India</h2>
              <p className="sub">Current official regional releases</p>
            </div>
            {loading && !trending.length ? (
              <div className="note">Loading charts...</div>
            ) : (
              <div className="grid2">
                {trending.slice(0, 8).map((t) => (
                  <div key={`tr-${t.id}`} className="tile" onClick={() => onPlay(t, "All vibes")}>
                    <Art item={t} radius={8} />
                    <b>{t.title}</b>
                    <small>{t.artist}</small>
                  </div>
                ))}
              </div>
            )}
          </section>

          {globalHits.length > 0 && (
            <section className="section">
              <div className="sec-head">
                <h2>Global Hits</h2>
                <p className="sub">International chart tracks</p>
              </div>
              <div className="track-list">
                {globalHits.slice(0, 6).map((t) => (
                  <div key={`gl-${t.id}`} className="trow" onClick={() => onPlay(t, "All vibes")}>
                    <Art item={t} size={46} radius={6} />
                    <div className="grow"><b>{t.title}</b><small>{t.artist}</small></div>
                    <button className="icon-btn dim" aria-label="Song options" onClick={(e) => { e.stopPropagation(); onOpenMenu(t); }}>
                      <MoreI size={18} />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      ) : (
        <>
          {personalized.length > 0 && (
            <section className="section">
              <div className="sec-head">
                <h2>Your {mood} Mix</h2>
                <p className="sub">Matched to {mood.toLowerCase()} vibes and your taste</p>
              </div>
              <div className="hscroll">
                {personalized.slice(0, 8).map((t) => (
                  <div key={`vp-${t.id}`} className="hcard" onClick={() => onPlay(t, mood)}>
                    <Art item={t} radius={8} />
                    <b>{t.title}</b>
                    <small>{t.artist}</small>
                  </div>
                ))}
              </div>
            </section>
          )}

          {loadingVibe && !heroTrack ? (
            <div className="note">Loading {mood.toLowerCase()} picks...</div>
          ) : !heroTrack ? (
            <div className="note">No high-confidence {mood.toLowerCase()} tracks available right now.</div>
          ) : (
            <>
              <div className="surface hero">
                <Art item={heroTrack} size={86} radius={8} />
                <div className="grow">
                  <em>{mood.toUpperCase()}</em>
                  <h2>{heroTrack.title}</h2>
                  <small>{heroTrack.artist}</small>
                  <button className="btn-green" style={{ marginTop: 10 }} onClick={() => onPlay(heroTrack, mood)}>
                    <PlayI size={14} /> Play
                  </button>
                </div>
              </div>

              <section className="section">
                <div className="sec-head">
                  <h2>{mood} Picks</h2>
                  <p className="sub">Strictly filtered for {mood.toLowerCase()} listening</p>
                </div>
                <div className="track-list">
                  {vibeTracks.slice(1, 16).map((t) => (
                    <div key={`vt-${t.id}`} className="trow" onClick={() => onPlay(t, mood)}>
                      <Art item={t} size={46} radius={6} />
                      <div className="grow"><b>{t.title}</b><small>{t.artist}</small></div>
                      <button className="icon-btn dim" aria-label="Song options" onClick={(e) => { e.stopPropagation(); onOpenMenu(t); }}>
                        <MoreI size={18} />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </>
      )}
    </>
  );
}

/* ==================== SEARCH SCREEN ==================== */
function SearchScreen({
  query, setQuery, history, onSelectHistory, onRemoveHistory, onClearHistory,
  res, searching, activeTrackId, onOpenAlbum, onOpenArtist, onPlay, onOpenMenu,
}) {
  const showHistory = !query.trim() && history.length > 0;
  const hasAny = res && (res.primarySongs.length || res.relatedSongs.length || res.albums.length || res.artists.length);

  return (
    <>
      <div className="searchbar">
        <SearchI size={18} />
        <input
          type="search"
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Songs, artists, albums"
        />
        {query && <button aria-label="Clear search" onClick={() => setQuery("")}><XI size={18} /></button>}
      </div>

      {showHistory && (
        <section className="section">
          <div className="lib-sec-head" style={{ marginBottom: 6 }}>
            <h2>Recent searches</h2>
            <button className="text-btn" onClick={onClearHistory}>Clear all</button>
          </div>
          <div className="track-list">
            {history.map((term) => (
              <div key={term} className="trow" style={{ minHeight: 50 }} onClick={() => onSelectHistory(term)}>
                <span className="dim" style={{ display: "grid", placeItems: "center", width: 28 }}><ClockI size={17} /></span>
                <div className="grow"><b>{term}</b></div>
                <button className="icon-btn dim" aria-label="Remove search" onClick={(e) => { e.stopPropagation(); onRemoveHistory(term); }}>
                  <XI size={16} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {!query.trim() && history.length === 0 && <div className="note">Search for any song, artist, or official album.</div>}
      {searching && <div className="note">Searching for &ldquo;{query}&rdquo;...</div>}

      {!searching && res && query.trim() && (
        <>
          {res.artist && (
            <div className="surface artist-banner" onClick={() => onOpenArtist(res.artist)}>
              <Art item={res.artist} size={52} round />
              <div className="grow">
                <span className="eyebrow">ARTIST</span>
                <b>{res.artist.name}</b>
                <small>View artist catalog</small>
              </div>
              <span className="dim" style={{ transform: "rotate(-90deg)", display: "grid" }}><ChevI size={18} /></span>
            </div>
          )}

          {res.primarySongs.length > 0 && (
            <section className="section">
              <div className="sec-head"><h2>{res.primaryHeading}</h2></div>
              <div className="track-list">
                {res.primarySongs.slice(0, 14).map((t) => (
                  <div key={`sp-${t.id}`} className={"trow" + (t.id === activeTrackId ? " active" : "")} onClick={() => onPlay(t)}>
                    <Art item={t} size={48} radius={6} />
                    <div className="grow">
                      <b>{t.title}</b>
                      <small>{t.artist}{t.album && !isCompilationAlbum(t.album) ? ` • ${t.album}` : ""}</small>
                    </div>
                    <button className="icon-btn dim" aria-label="Song options" onClick={(e) => { e.stopPropagation(); onOpenMenu(t); }}>
                      <MoreI size={18} />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {res.albums.length > 0 && (
            <section className="section">
              <div className="sec-head"><h2>Albums</h2></div>
              <div className="hscroll">
                {res.albums.slice(0, 8).map((a) => (
                  <div key={`sa-${a.id}`} className="hcard" onClick={() => onOpenAlbum(a)}>
                    <Art item={a} radius={8} />
                    <b>{a.title}</b>
                    <small>{a.artist}{a.year ? ` • ${a.year}` : ""}</small>
                  </div>
                ))}
              </div>
            </section>
          )}

          {res.relatedSongs.length > 0 && (
            <section className="section">
              <div className="sec-head"><h2>{res.relatedHeading || "More music you might like"}</h2></div>
              <div className="track-list">
                {res.relatedSongs.slice(0, 8).map((t) => (
                  <div key={`sr-${t.id}`} className={"trow" + (t.id === activeTrackId ? " active" : "")} onClick={() => onPlay(t)}>
                    <Art item={t} size={46} radius={6} />
                    <div className="grow"><b>{t.title}</b><small>{t.artist}</small></div>
                    <button className="icon-btn dim" aria-label="Song options" onClick={(e) => { e.stopPropagation(); onOpenMenu(t); }}>
                      <MoreI size={18} />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {!hasAny && <div className="note">No results found for &ldquo;{query}&rdquo;.</div>}
        </>
      )}
    </>
  );
}

/* ==================== ALBUM / ARTIST / PLAYLIST PAGE ==================== */
function CollectionPage({ subPage, activeTrackId, onBack, onOpenArtist, onPlayAll, onShuffle, onPlayTrack, onOpenMenu }) {
  const { type, data, songs, loading } = subPage;
  const isAlbum = type === "album";
  const isArtist = type === "artist";
  const totalDur = fmtTotalDuration(songs);
  const albumType = songs.length === 1 ? "Single" : songs.length <= 4 && songs.length > 0 ? "EP" : "Album";

  const metaParts = [];
  if (isAlbum) metaParts.push(albumType);
  if (data.year) metaParts.push(data.year);
  if (songs.length) metaParts.push(`${songs.length} ${songs.length === 1 ? "track" : "tracks"}`);
  if (totalDur) metaParts.push(totalDur);

  return (
    <div className="col-page">
      <div className="col-topbar">
        <button className="sq" aria-label="Back" onClick={onBack}><BackI size={18} /></button>
        <span className="col-top-title">{data.title || data.name}</span>
      </div>

      <div className="col-header">
        <Art item={data} size={168} radius={10} large round={isArtist} style={{ boxShadow: "0 12px 30px rgba(0,0,0,.5)" }} />
        <h2 className="col-title">{data.title || data.name}</h2>
        {data.artist && (
          <button className="col-artist-btn" onClick={() => isAlbum && onOpenArtist({ id: data.artistId, name: data.artist })}>
            {data.artist}
          </button>
        )}
        {metaParts.length > 0 && <p className="col-meta">{metaParts.join(" • ")}</p>}

        {songs.length > 0 && (
          <div className="col-actions">
            <button className="btn-green col-act-btn" onClick={() => onPlayAll(songs)}>
              <PlayI size={15} /> Play All
            </button>
            <button className="btn-ghost col-act-btn" onClick={() => onShuffle(songs)}>
              <ShuffleI size={15} /> Shuffle
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="note">Loading tracks...</div>
      ) : songs.length === 0 ? (
        <div className="note">No tracks available for this {type}.</div>
      ) : (
        <div className="album-tracklist">
          {songs.map((t, i) => (
            <div key={`ct-${t.id}-${i}`} className={"trow" + (t.id === activeTrackId ? " active" : "")} onClick={() => onPlayTrack(t, songs)}>
              {isAlbum ? <span className="tnum">{i + 1}</span> : <Art item={t} size={46} radius={6} />}
              <div className="grow">
                <b>{t.title}</b>
                <small>{t.artist}{t.duration ? ` • ${fmtTime(t.duration)}` : ""}</small>
              </div>
              <button className="icon-btn dim" aria-label="Song options" onClick={(e) => { e.stopPropagation(); onOpenMenu(t); }}>
                <MoreI size={18} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ==================== LIBRARY SCREEN WITH OFFLINE DOWNLOADS ==================== */
function LibraryScreen({
  likedSongs, recentSongs, playlists, offlineTracks, dlProgress, activeTrackId,
  onImportOffline, onRemoveOffline, onOpenPlaylist, onShuffleList, onRemoveRecent, onPlay, onOpenMenu,
}) {
  return (
    <div className="lib-page">
      <header className="top"><h1>Library</h1></header>

      <section className="lib-section">
        <div className="lib-sec-head">
          <h2>Downloads</h2>
          <button className="text-btn" onClick={onImportOffline}>+ Add local audio</button>
        </div>
        {dlProgress && (
          <div className="note">Downloading &ldquo;{dlProgress.title}&rdquo; &mdash; {dlProgress.pct}%</div>
        )}
        {offlineTracks.length === 0 ? (
          <div className="note">
            Import local audio files from your device to play them offline here. Streamed tracks require provider download licensing.
          </div>
        ) : (
          <div className="track-list">
            {offlineTracks.map((t) => (
              <div key={t.id} className={"trow" + (t.id === activeTrackId ? " active" : "")} onClick={() => onPlay(t, offlineTracks, true)}>
                <Art item={t} size={46} radius={6} />
                <div className="grow">
                  <b>{t.title}</b>
                  <small>Offline{t.duration ? ` • ${fmtTime(t.duration)}` : ""}</small>
                </div>
                <button className="icon-btn dim" aria-label="Remove offline track" onClick={(e) => { e.stopPropagation(); onRemoveOffline(t.id); }}>
                  <XI size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="lib-divider" />

      {playlists.length > 0 && (
        <>
          <section className="lib-section">
            <div className="lib-sec-head">
              <h2>Playlists</h2>
              <span className="lib-badge">{playlists.length}</span>
            </div>
            <div className="track-list">
              {playlists.map((pl) => (
                <div key={pl.id} className="trow" onClick={() => onOpenPlaylist(pl)}>
                  <Art item={pl.songs[0]} size={46} radius={6} />
                  <div className="grow">
                    <b>{pl.name}</b>
                    <small>{pl.songs.length} {pl.songs.length === 1 ? "song" : "songs"}</small>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <div className="lib-divider" />
        </>
      )}

      <section className="lib-section">
        <div className="lib-sec-head">
          <div className="lib-head-left">
            <h2>Liked Songs</h2>
            <span className="lib-badge">{likedSongs.length}</span>
          </div>
          {likedSongs.length > 1 && (
            <button className="lib-shuffle-btn" onClick={() => { haptic("light"); onShuffleList(likedSongs); }}>
              <ShuffleI size={14} /><span>Shuffle</span>
            </button>
          )}
        </div>
        {likedSongs.length === 0 ? (
          <div className="note">Songs you like will appear here.</div>
        ) : (
          <div className="track-list">
            {likedSongs.map((t) => (
              <div key={`lk-${t.id}`} className={"trow" + (t.id === activeTrackId ? " active" : "")} onClick={() => onPlay(t, likedSongs, true)}>
                <Art item={t} size={46} radius={6} />
                <div className="grow"><b>{t.title}</b><small>{t.artist}</small></div>
                <button className="icon-btn dim" aria-label="Song options" onClick={(e) => { e.stopPropagation(); onOpenMenu(t); }}>
                  <MoreI size={18} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="lib-divider" />

      <section className="lib-section">
        <div className="lib-sec-head">
          <div className="lib-head-left">
            <h2>Recently Played</h2>
            <span className="lib-badge">{recentSongs.length}</span>
          </div>
          {recentSongs.length > 1 && (
            <button className="lib-shuffle-btn" onClick={() => { haptic("light"); onShuffleList(recentSongs); }}>
              <ShuffleI size={14} /><span>Shuffle</span>
            </button>
          )}
        </div>
        {recentSongs.length === 0 ? (
          <div className="note">Your listening history will appear here.</div>
        ) : (
          <div className="track-list">
            {recentSongs.slice(0, 20).map((t) => (
              <div key={`rc-${t.id}`} className={"trow" + (t.id === activeTrackId ? " active" : "")} onClick={() => onPlay(t, null, false)}>
                <Art item={t} size={46} radius={6} />
                <div className="grow"><b>{t.title}</b><small>{t.artist}</small></div>
                <button className="icon-btn dim" aria-label="Remove from Recently Played" onClick={(e) => { e.stopPropagation(); onRemoveRecent(t.id); }}>
                  <XI size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* ==================== FULL-SCREEN PLAYER & QUEUE ==================== */
function Player({
  track, upcoming, setUpcoming, activeVibeContext, jumpToUpcoming, playerView, setPlayerView,
  playing, togglePlay, currentTime, duration, progress, onSeek, onSeekSeconds, onClose, onPrev, onNext,
  shuffle, setShuffle, repeatMode, onCycleRepeat, liked, toggleLike, onTune, tuning, onOpenMenu, onHint,
}) {
  const [lyrics, setLyrics] = useState({ loading: false, synced: [], plain: "" });
  const [dragQid, setDragQid] = useState(null);
  const [scrubRatio, setScrubRatio] = useState(null);

  const barRef = useRef(null);
  const queueListRef = useRef(null);
  const activeLyricRef = useRef(null);
  const dragRef = useRef({ activeQid: null, pointerY: 0, touchId: null, rafId: null, lastFrame: 0 });
  const suppressClickRef = useRef(false);
  const upcomingRef = useRef(upcoming);
  useEffect(() => { upcomingRef.current = upcoming; }, [upcoming]);

  useEffect(() => {
    let alive = true;
    setLyrics({ loading: true, synced: [], plain: "" });
    fetchLyrics(track).then((res) => {
      if (!alive) return;
      setLyrics({ loading: false, synced: res.synced || [], plain: res.plain || "" });
      const rawText = res.plain || (res.synced || []).map((l) => l.text).join(" ");
      if (rawText.length >= 40) saveSongMood(track.id, inferMoodFromLyrics(rawText, track.mood || "chill"));
    });
    return () => { alive = false; };
  }, [track.id]);

  // Continuous Drag-and-Drop on Upcoming Queue
  useEffect(() => {
    const reorderForY = (clientY) => {
      const activeQid = dragRef.current.activeQid;
      const container = queueListRef.current;
      if (!activeQid || !container) return;

      const list = upcomingRef.current;
      const fromIdx = list.findIndex((item) => item._qid === activeQid);
      if (fromIdx < 0) return;

      const rowEls = Array.from(container.querySelectorAll("[data-uqid]"));
      if (!rowEls.length) return;

      let targetIdx = fromIdx;
      for (let i = 0; i < rowEls.length; i++) {
        const rect = rowEls[i].getBoundingClientRect();
        if (clientY < rect.top + rect.height / 2) {
          targetIdx = i;
          break;
        }
        targetIdx = i;
      }

      if (targetIdx !== fromIdx) {
        const next = [...list];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(targetIdx, 0, { ...moved, _source: "manual" });
        upcomingRef.current = next;
        setUpcoming(next);
        haptic("light");
      }
    };

    const runAutoScroll = (ts) => {
      const { activeQid, pointerY, lastFrame } = dragRef.current;
      const container = queueListRef.current;
      if (!activeQid || !container) {
        dragRef.current.rafId = null;
        return;
      }
      const dt = lastFrame ? Math.min(32, ts - lastFrame) / 16.67 : 1;
      dragRef.current.lastFrame = ts;

      const rect = container.getBoundingClientRect();
      const edge = 60;
      let delta = 0;
      if (pointerY < rect.top + edge) delta = -((rect.top + edge - pointerY) / edge) * 9 * dt;
      else if (pointerY > rect.bottom - edge) delta = ((pointerY - (rect.bottom - edge)) / edge) * 9 * dt;
      if (Math.abs(delta) > 0.2) {
        container.scrollTop += delta;
        reorderForY(pointerY);
      }
      dragRef.current.rafId = requestAnimationFrame(runAutoScroll);
    };

    const onMoveY = (y) => {
      if (!dragRef.current.activeQid) return;
      dragRef.current.pointerY = y;
      reorderForY(y);
      if (!dragRef.current.rafId) {
        dragRef.current.lastFrame = 0;
        dragRef.current.rafId = requestAnimationFrame(runAutoScroll);
      }
    };

    const onTouchMove = (e) => {
      if (!dragRef.current.activeQid) return;
      e.preventDefault();
      const t = Array.from(e.touches).find((x) => x.identifier === dragRef.current.touchId) || e.touches[0];
      if (t) onMoveY(t.clientY);
    };
    const onMouseMove = (e) => {
      if (!dragRef.current.activeQid) return;
      e.preventDefault();
      onMoveY(e.clientY);
    };
    const endDrag = () => {
      if (!dragRef.current.activeQid) return;
      dragRef.current.activeQid = null;
      dragRef.current.touchId = null;
      if (dragRef.current.rafId) {
        cancelAnimationFrame(dragRef.current.rafId);
        dragRef.current.rafId = null;
      }
      setDragQid(null);
      suppressClickRef.current = true;
      setTimeout(() => { suppressClickRef.current = false; }, 160);
    };

    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", endDrag);
    window.addEventListener("touchcancel", endDrag);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", endDrag);
    return () => {
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", endDrag);
      window.removeEventListener("touchcancel", endDrag);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", endDrag);
      if (dragRef.current.rafId) cancelAnimationFrame(dragRef.current.rafId);
    };
  }, []);

  const startGripDrag = (e, qid) => {
    e.stopPropagation();
    const touch = e.touches ? e.touches[0] : null;
    dragRef.current.activeQid = qid;
    dragRef.current.touchId = touch ? touch.identifier : null;
    dragRef.current.pointerY = touch ? touch.clientY : e.clientY;
    setDragQid(qid);
    haptic("medium");
  };

  const ratioFromClientX = (clientX) => {
    const r = barRef.current?.getBoundingClientRect();
    if (!r || !r.width) return 0;
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
  };

  const startScrub = (e) => {
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    setScrubRatio(ratioFromClientX(clientX));
    const onMove = (ev) => setScrubRatio(ratioFromClientX(ev.touches ? ev.touches[0].clientX : ev.clientX));
    const onEnd = (ev) => {
      const cx = ev.changedTouches ? ev.changedTouches[0].clientX : ev.clientX;
      setScrubRatio(null);
      onSeek(ratioFromClientX(cx));
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onEnd);
    };
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onEnd);
  };

  const activeLyricIdx = useMemo(() => {
    if (!lyrics.synced.length) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.synced.length; i++) {
      if (currentTime >= lyrics.synced[i].time) idx = i;
      else break;
    }
    return idx;
  }, [lyrics.synced, currentTime]);

  useEffect(() => {
    if (playerView === "lyrics" && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activeLyricIdx, playerView]);

  const toggleSubView = (target) => {
    haptic("light");
    setPlayerView(playerView === target ? "now" : target);
  };

  const shownProgress = scrubRatio !== null ? scrubRatio : progress;
  const shownTime = scrubRatio !== null ? scrubRatio * duration : currentTime;
  const tuneLabel = activeVibeContext === "All vibes" ? "Tune Vibe" : `Tune ${activeVibeContext} Vibe`;
  const repeatLabel = repeatMode === "one" ? "Repeat One" : repeatMode === "all" ? "Repeat All" : "Repeat Off";
  const inSubView = playerView !== "now";
  const tabIdx = playerView === "now" ? 0 : playerView === "lyrics" ? 1 : 2;

  return (
    <div className="player">
      {/* Top Bar: Minimize | Centered Sliding Pill (Cover | Lyrics | Queue) | Options */}
      <div className="p-top">
        <button className="icon-btn" aria-label="Minimize player" onClick={inSubView ? () => setPlayerView("now") : onClose}>
          <ChevI size={22} />
        </button>

        <div className="top-pill" role="tablist">
          <span className="top-pill-thumb" style={{ transform: `translateX(${tabIdx * 100}%)` }} />
          <button className={playerView === "now" ? "on" : ""} onClick={() => setPlayerView("now")}>Cover</button>
          <button className={playerView === "lyrics" ? "on" : ""} onClick={() => setPlayerView("lyrics")}>Lyrics</button>
          <button className={playerView === "queue" ? "on" : ""} onClick={() => setPlayerView("queue")}>Queue</button>
        </div>

        <button className="icon-btn" aria-label="Song options" onClick={onOpenMenu}>
          <MoreI size={20} />
        </button>
      </div>

      {/* Tappable docked Now Playing bar when viewing Lyrics or Queue */}
      {inSubView && (
        <div className="docked-now blend-view" onClick={() => setPlayerView("now")}>
          <Art item={track} size={42} radius={6} />
          <div className="grow">
            <b>{track.title}</b>
            <small>{track.artist}</small>
          </div>
          <span className={"eq-bars" + (playing ? " live" : "")}><i /><i /><i /></span>
          <ActionBtn
            label={playing ? "Pause" : "Play"}
            className="docked-play"
            onHint={onHint}
            onClick={(e) => { e.stopPropagation(); haptic("light"); togglePlay(); }}
          >
            {playing ? <PauseI size={19} /> : <PlayI size={19} />}
          </ActionBtn>
          <div className="docked-prog"><i style={{ width: `${progress * 100}%` }} /></div>
        </div>
      )}

      {/* Smoothly Blended Views */}
      {playerView === "now" && (
        <div key="v-now" className="player-main blend-view">
          <div className="art-stage">
            <Art
              item={track}
              large
              radius={14}
              style={{ width: "min(82vw, 39dvh, 340px)", boxShadow: "0 18px 44px rgba(0,0,0,.52)" }}
            />
          </div>

          <div className="player-center-controls">
            <div className="p-info-row">
              <div className="grow">
                <h2 className="p-title">{track.title}</h2>
                <p className="p-artist">{track.artist}</p>
              </div>
              <ActionBtn
                label={liked ? "Remove from Liked Songs" : "Add to Liked Songs"}
                className={"icon-btn fav-btn" + (liked ? " liked" : "")}
                onHint={onHint}
                onClick={toggleLike}
              >
                <HeartI on={liked} size={23} />
              </ActionBtn>
            </div>

            <div className="controls">
              <div className="bar-hit" ref={barRef} onTouchStart={startScrub} onMouseDown={startScrub}>
                <div className="bar">
                  <i style={{ width: `${shownProgress * 100}%` }} />
                  <u style={{ left: `${shownProgress * 100}%` }} />
                </div>
              </div>
              <div className="times">
                <span>{fmtTime(shownTime)}</span>
                <span>{fmtTime(duration)}</span>
              </div>
              <div className="btns">
                <ActionBtn
                  label={shuffle ? "Shuffle On" : "Shuffle Off"}
                  className={"ctrl-btn" + (shuffle ? " active" : "")}
                  onHint={onHint}
                  onClick={() => { haptic("light"); setShuffle(!shuffle); }}
                >
                  <ShuffleI size={20} />
                </ActionBtn>
                <ActionBtn label="Previous track" className="ctrl-btn" onHint={onHint} onClick={() => { haptic("light"); onPrev(); }}>
                  <PrevI size={25} />
                </ActionBtn>
                <ActionBtn label={playing ? "Pause" : "Play"} className="play-main" onHint={onHint} onClick={() => { haptic("light"); togglePlay(); }}>
                  {playing ? <PauseI size={25} /> : <PlayI size={25} />}
                </ActionBtn>
                <ActionBtn label="Next track" className="ctrl-btn" onHint={onHint} onClick={() => { haptic("light"); onNext(); }}>
                  <NextI size={25} />
                </ActionBtn>
                <ActionBtn
                  label={repeatLabel}
                  className={"ctrl-btn rep-btn" + (repeatMode !== "off" ? " active" : "")}
                  onHint={onHint}
                  onClick={onCycleRepeat}
                >
                  <RepeatI size={20} />
                  {repeatMode === "one" && <span className="rep-one">1</span>}
                </ActionBtn>
              </div>
            </div>
          </div>
        </div>
      )}

      {playerView === "lyrics" && (
        <div key="v-lyrics" className="lyrics blend-view">
          {lyrics.loading && <p className="l-empty">Loading lyrics...</p>}
          {!lyrics.loading && lyrics.synced.length > 0 && lyrics.synced.map((l, i) => (
            <button
              key={`${i}-${l.time}`}
              ref={i === activeLyricIdx ? activeLyricRef : null}
              className={"lyric-line" + (i === activeLyricIdx ? " l-on" : "")}
              onClick={() => {
                haptic("light");
                onSeekSeconds(l.time);
              }}
            >
              {l.text}
            </button>
          ))}
          {!lyrics.loading && !lyrics.synced.length && lyrics.plain && <pre className="l-plain">{lyrics.plain}</pre>}
          {!lyrics.loading && !lyrics.synced.length && !lyrics.plain && <p className="l-empty">Lyrics are not available for this track.</p>}
        </div>
      )}

      {playerView === "queue" && (
        <div key="v-queue" className="queue-shell blend-view">
          <div className="q-head-row">
            <span className="q-label">NEXT UP</span>
            <button className="tune-pill" disabled={tuning} onClick={onTune}>
              <ShuffleI size={14} />
              <span>{tuning ? `Tuning ${activeVibeContext}...` : tuneLabel}</span>
            </button>
          </div>
          <div className="queue-scroll" ref={queueListRef}>
            {upcoming.length === 0 ? (
              <div className="note" style={{ marginTop: 8 }}>
                Queue is empty. Tap <b>{tuneLabel}</b> to generate a curated batch.
              </div>
            ) : (
              upcoming.map((t, i) => {
                const isDragging = dragQid === t._qid;
                return (
                  <div
                    key={t._qid}
                    data-uqid={t._qid}
                    className={"qrow" + (isDragging ? " reord" : "")}
                    onClick={() => {
                      if (suppressClickRef.current || dragRef.current.activeQid) return;
                      haptic("light");
                      jumpToUpcoming(i);
                    }}
                  >
                    <Art item={t} size={44} radius={6} />
                    <div className="grow">
                      <b>{t.title}</b>
                      <small>{t.artist}</small>
                      {t._queueReason && <small className="why">{t._queueReason}</small>}
                    </div>
                    <span
                      className={"grip" + (isDragging ? " act" : "")}
                      aria-label="Drag to reorder"
                      onTouchStart={(e) => startGripDrag(e, t._qid)}
                      onMouseDown={(e) => startGripDrag(e, t._qid)}
                    >
                      <GripI />
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ==================== CONTEXTUAL SHEETS & MODALS ==================== */
function SongOptionsSheet({
  song, isLiked, onClose, onPlayNext, onAddToQueue, onAddToPlaylist, onDownload,
  onToggleLike, onGoToAlbum, onGoToArtist, onViewInfo,
}) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-head">
          <Art item={song} size={46} radius={6} />
          <div className="grow"><b>{song.title}</b><small>{song.artist}</small></div>
        </div>
        <div className="sheet-actions">
          <button className="sheet-btn" onClick={onPlayNext}><PlayI size={18} /><span>Play next</span></button>
          <button className="sheet-btn" onClick={onAddToQueue}><QueueI size={18} /><span>Add to queue</span></button>
          <button className="sheet-btn" onClick={onAddToPlaylist}><LibI size={18} /><span>Add to playlist</span></button>
          {onDownload ? (
            <button className="sheet-btn" onClick={onDownload}><DownloadI size={18} /><span>Download for offline</span></button>
          ) : !song._isLocal ? (
            <div className="sheet-btn muted"><DownloadI size={18} /><span>Stream only &middot; offline download not licensed</span></div>
          ) : null}
          <button className="sheet-btn" onClick={onToggleLike}>
            <HeartI on={isLiked} size={18} />
            <span>{isLiked ? "Remove from Liked Songs" : "Add to Liked Songs"}</span>
          </button>
          {onGoToAlbum && <button className="sheet-btn" onClick={onGoToAlbum}><DiscI size={18} /><span>Go to album</span></button>}
          {onGoToArtist && <button className="sheet-btn" onClick={onGoToArtist}><UserI size={18} /><span>Go to artist</span></button>}
          <button className="sheet-btn" onClick={onViewInfo}><InfoI size={18} /><span>Song information</span></button>
        </div>
      </div>
    </div>
  );
}

function PlaylistPickerModal({ playlists, onClose, onSelect }) {
  const [newName, setNewName] = useState("");
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="top" style={{ marginBottom: 12 }}>
          <h3 style={{ fontSize: 16 }}>Add to playlist</h3>
          <button className="icon-btn" onClick={onClose}><XI size={18} /></button>
        </div>
        <div className="pl-create">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New playlist name" />
          <button className="btn-green" disabled={!newName.trim()} onClick={() => newName.trim() && onSelect(newName.trim())}>Create</button>
        </div>
        {playlists.length > 0 && (
          <div className="sheet-actions" style={{ marginTop: 10 }}>
            {playlists.map((pl) => (
              <button key={pl.id} className="sheet-btn" onClick={() => onSelect(pl.name)}>
                <LibI size={18} /><span>{pl.name} ({pl.songs.length})</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function SongInfoModal({ song, onClose }) {
  const rows = [
    ["Title", song.title],
    ["Artist", song.artist],
    ["Album", song.album],
    ["Year", song.year],
    ["Release Date", song.releaseDate],
    ["Language", song.language ? song.language[0].toUpperCase() + song.language.slice(1) : ""],
    ["Duration", song.duration ? fmtTime(song.duration) : ""],
    ["Label", song.label],
  ].filter(([, v]) => Boolean(v));

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="top" style={{ marginBottom: 10 }}>
          <h3 style={{ fontSize: 16 }}>Song information</h3>
          <button className="icon-btn" onClick={onClose}><XI size={18} /></button>
        </div>
        <div className="info-rows">
          {rows.map(([k, v]) => (
            <div key={k} className="info-row"><span>{k}</span><b>{v}</b></div>
          ))}
        </div>
      </div>
    </div>
  );
}

function TasteModal({ prefs, onClose, onLater, onSave }) {
  const [langs, setLangs] = useState(prefs?.languages?.length ? prefs.languages : ["hindi"]);
  const [artists, setArtists] = useState(prefs?.artists || []);
  const toggle = (list, setList, val) => setList(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="top" style={{ marginBottom: 10 }}>
          <h3 style={{ fontSize: 16 }}>Tune your taste</h3>
          <button className="icon-btn" onClick={onClose}><XI size={18} /></button>
        </div>
        <p className="sub" style={{ marginBottom: 8 }}>Languages</p>
        <div className="tag-wrap">
          {LANG_OPTIONS.map((l) => (
            <button key={l} className={langs.includes(l) ? "chip on" : "chip"} onClick={() => toggle(langs, setLangs, l)}>
              {l[0].toUpperCase() + l.slice(1)}
            </button>
          ))}
        </div>
        <p className="sub" style={{ margin: "14px 0 8px" }}>Artists</p>
        <div className="tag-wrap">
          {ARTIST_OPTIONS.map((a) => (
            <button key={a} className={artists.includes(a) ? "chip on" : "chip"} onClick={() => toggle(artists, setArtists, a)}>
              {a}
            </button>
          ))}
        </div>
        <div className="taste-btns" style={{ marginTop: 18 }}>
          <button className="btn-green" style={{ flex: 1 }} onClick={() => onSave(langs, artists)}>Save preferences</button>
          <button className="btn-ghost" onClick={onLater}>Later</button>
        </div>
      </div>
    </div>
  );
}