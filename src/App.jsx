import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Search, Home, Heart, ListMusic, Play, Pause, SkipBack, SkipForward,
  Volume2, VolumeX, Sliders, ShieldCheck, Sparkles, Download, X,
  Radio, Disc3, CheckCircle2, Repeat, Shuffle, RefreshCw, Smartphone
} from 'lucide-react';

const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
const EQ_FREQS = [60, 230, 910, 3600, 14000];
const EQ_LABELS = ['60Hz', '230Hz', '910Hz', '3.6k', '14k'];
const EQ_PRESETS = {
  bypass: { name: 'Direct Bit-Exact (Bypass EQ)', gains: [0, 0, 0, 0, 0] },
  kz1100: { name: 'KZ Castor 1100 (Clean Air)', gains: [-1, 0, 1, 2, 2.5] },
  vocal: { name: 'Bollywood Vocal Clarity', gains: [-1.5, 0, 2.5, 3, 1.5] },
  sub: { name: 'Sub-Bass Club', gains: [4.5, 2, -0.5, 1, 2] },
};

const fmt = (sec) => {
  if (!sec || Number.isNaN(sec)) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
};

export default function App() {
  const [tab, setTab] = useState('home');
  const [query, setQuery] = useState('');
  const [lang, setLang] = useState('hindi');
  const [trending, setTrending] = useState([]);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);

  const [liked, setLiked] = useState(() => {
    try { return JSON.parse(localStorage.getItem('vibez_liked') || '[]'); } catch { return []; }
  });

  const [queue, setQueue] = useState([]);
  const [idx, setIdx] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [vol, setVol] = useState(0.9);
  const [muted, setMuted] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [shuffle, setShuffle] = useState(false);

  const [eqMode, setEqMode] = useState('bypass');
  const [gains, setGains] = useState(EQ_PRESETS.bypass.gains);

  const [inspectOpen, setInspectOpen] = useState(false);
  const [inspectData, setInspectData] = useState(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  // Auto-Update & App Install States
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateMsg, setUpdateMsg] = useState('');
  const [installPrompt, setInstallPrompt] = useState(null);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  const audioRef = useRef(null);
  const ctxRef = useRef(null);
  const filtersRef = useRef([]);
  const song = idx >= 0 ? queue[idx] : null;

  // Detect installed mode & Android install prompt
  useEffect(() => {
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    setIsStandalone(standalone);

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  // Check for latest deployed version
  const checkForUpdates = useCallback(async (manual = false) => {
    if (manual) { setCheckingUpdate(true); setUpdateMsg(''); }
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.version && data.version !== APP_VERSION) {
          setUpdateAvailable(true);
          setUpdateMsg('New version ready!');
        } else if (manual) {
          setUpdateMsg('Already on latest version');
          setTimeout(() => setUpdateMsg(''), 3000);
        }
      }
    } catch {
      if (manual) setUpdateMsg('Offline / could not check');
    } finally {
      if (manual) setCheckingUpdate(false);
    }
  }, []);

  // Auto-check on launch & when returning to the app on phone
  useEffect(() => {
    checkForUpdates(false);
    const onVisible = () => { if (document.visibilityState === 'visible') checkForUpdates(false); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [checkForUpdates]);

  // Force-install latest version (clears caches + updates SW on both iOS & Android)
  const installLatestUpdate = async () => {
    setCheckingUpdate(true);
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const reg of regs) {
          if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          await reg.update().catch(() => {});
          await reg.unregister().catch(() => {});
        }
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch { /* ignore */ }
    window.location.replace(`${window.location.pathname}?updated=${Date.now()}`);
  };

  const handleInstallApp = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      await installPrompt.userChoice;
      setInstallPrompt(null);
    } else {
      setIosGuideOpen(true);
    }
  };

  useEffect(() => { localStorage.setItem('vibez_liked', JSON.stringify(liked)); }, [liked]);

  useEffect(() => {
    let ok = true;
    setLoading(true);
    fetch(`/api/music?action=trending&lang=${lang}`)
      .then((r) => r.json())
      .then((d) => {
        if (ok && d.ok) {
          setTrending(d.songs);
          if (queue.length === 0 && d.songs.length) setQueue(d.songs);
        }
      })
      .finally(() => ok && setLoading(false));
    return () => { ok = false; };
  }, [lang]);

  useEffect(() => {
    if (!query.trim()) { setResults([]); return; }
    const t = setTimeout(() => {
      setLoading(true);
      fetch(`/api/music?action=search&q=${encodeURIComponent(query)}`)
        .then((r) => r.json())
        .then((d) => { if (d.ok) setResults(d.songs); })
        .finally(() => setLoading(false));
    }, 350);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (eqMode === 'bypass' || !audioRef.current) return;
    if (!ctxRef.current) {
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      const src = ctx.createMediaElementSource(audioRef.current);
      const filters = EQ_FREQS.map((f, i) => {
        const b = ctx.createBiquadFilter();
        b.type = i === 0 ? 'lowshelf' : i === 4 ? 'highshelf' : 'peaking';
        b.frequency.value = f;
        b.Q.value = 1.1;
        b.gain.value = gains[i];
        return b;
      });
      src.connect(filters[0]);
      for (let i = 0; i < filters.length - 1; i++) filters[i].connect(filters[i + 1]);
      filters[filters.length - 1].connect(ctx.destination);
      ctxRef.current = ctx;
      filtersRef.current = filters;
    }
    if (ctxRef.current.state === 'suspended') ctxRef.current.resume();
  }, [eqMode]);

  useEffect(() => {
    filtersRef.current.forEach((f, i) => { if (f) f.gain.value = eqMode === 'bypass' ? 0 : gains[i]; });
  }, [gains, eqMode]);

  const playFrom = useCallback((list, i) => { setQueue(list); setIdx(i); setPlaying(true); }, []);
  const nextTrack = useCallback(() => {
    if (!queue.length) return;
    setIdx((p) => (shuffle ? Math.floor(Math.random() * queue.length) : (p + 1) % queue.length));
    setPlaying(true);
  }, [queue.length, shuffle]);
  const prevTrack = useCallback(() => {
    if (!queue.length) return;
    if (audioRef.current && audioRef.current.currentTime > 3) { audioRef.current.currentTime = 0; return; }
    setIdx((p) => (p - 1 + queue.length) % queue.length);
    setPlaying(true);
  }, [queue.length]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a || !song) return;
    const src = eqMode === 'bypass' ? song.streamUrl : `/api/music?action=stream&url=${encodeURIComponent(song.streamUrl)}`;
    if (a.dataset.sid !== `${song.id}_${eqMode}`) {
      const keep = a.dataset.sid?.startsWith(song.id) ? a.currentTime : 0;
      a.src = src;
      a.dataset.sid = `${song.id}_${eqMode}`;
      if (keep > 0) a.currentTime = keep;
    }
    if (playing) a.play().catch(() => setPlaying(false));
    else a.pause();

    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: song.title, artist: song.artist, album: song.album,
        artwork: [{ src: song.image, sizes: '500x500', type: 'image/jpeg' }],
      });
      navigator.mediaSession.setActionHandler('play', () => setPlaying(true));
      navigator.mediaSession.setActionHandler('pause', () => setPlaying(false));
      navigator.mediaSession.setActionHandler('previoustrack', prevTrack);
      navigator.mediaSession.setActionHandler('nexttrack', nextTrack);
    }
  }, [song, playing, eqMode, nextTrack, prevTrack]);

  useEffect(() => { if (audioRef.current) audioRef.current.volume = muted ? 0 : vol; }, [vol, muted]);

  const toggleLike = (s, e) => {
    e?.stopPropagation();
    setLiked((p) => (p.some((x) => x.id === s.id) ? p.filter((x) => x.id !== s.id) : [s, ...p]));
  };

  const inspectStream = async () => {
    if (!song) return;
    setInspectOpen(true);
    setInspectLoading(true);
    try {
      const r = await fetch(`/api/music?action=inspect&url=${encodeURIComponent(song.streamUrl)}&duration=${song.duration}`);
      setInspectData(await r.json());
    } catch {
      setInspectData({ ok: false, error: 'Could not probe CDN headers' });
    } finally {
      setInspectLoading(false);
    }
  };

  const list = tab === 'search' ? results : tab === 'liked' ? liked : tab === 'queue' ? queue : trending;

  return (
    <div className="min-h-screen bg-[#040d0a] text-emerald-50 relative flex flex-col md:flex-row pb-40 md:pb-28">
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-32 -left-24 w-96 h-96 rounded-full bg-emerald-500/15 blur-[130px]" />
        <div className="absolute top-1/3 right-0 w-[28rem] h-[28rem] rounded-full bg-teal-500/10 blur-[150px]" />
      </div>

      <audio
        ref={audioRef}
        playsInline
        crossOrigin={eqMode === 'bypass' ? undefined : 'anonymous'}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDur(e.currentTarget.duration)}
        onEnded={() => {
          if (repeat && audioRef.current) { audioRef.current.currentTime = 0; audioRef.current.play(); }
          else nextTrack();
        }}
      />

      {/* DESKTOP SIDEBAR */}
      <aside className="hidden md:flex md:w-64 lg:w-72 flex-col justify-between p-4 z-10 shrink-0">
        <div className="glass-panel rounded-3xl p-5 flex flex-col gap-5 h-full">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-500/30">
              <Radio className="w-5 h-5 text-slate-950 stroke-[2.5]" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold bg-gradient-to-r from-emerald-200 to-teal-400 bg-clip-text text-transparent">VibeZ</h1>
              <p className="text-[11px] font-mono text-emerald-400/70">320KBPS DIRECT AAC</p>
            </div>
          </div>

          <nav className="flex flex-col gap-1.5">
            {[
              { id: 'home', label: 'Discover', icon: Home },
              { id: 'search', label: 'Search', icon: Search },
              { id: 'liked', label: `Liked (${liked.length})`, icon: Heart },
              { id: 'queue', label: `Queue (${queue.length})`, icon: ListMusic },
            ].map((it) => {
              const Icon = it.icon;
              return (
                <button
                  key={it.id}
                  onClick={() => setTab(it.id)}
                  className={`flex items-center gap-3.5 px-4 py-3 rounded-2xl text-sm font-semibold transition-all cursor-pointer ${
                    tab === it.id ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30' : 'text-emerald-100/60 hover:text-emerald-100 hover:bg-emerald-500/10'
                  }`}
                >
                  <Icon className="w-4 h-4 text-emerald-400" />
                  {it.label}
                </button>
              );
            })}
          </nav>

          {/* Update & Install Buttons */}
          <div className="flex flex-col gap-2">
            <button
              onClick={updateAvailable ? installLatestUpdate : () => checkForUpdates(true)}
              className={`w-full py-2.5 px-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                updateAvailable
                  ? 'bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-400/40 animate-pulse'
                  : 'bg-emerald-950/80 border border-emerald-500/25 text-emerald-200 hover:bg-emerald-900/60'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
              {updateAvailable ? 'Install New Update' : 'Check for Updates'}
            </button>
            {updateMsg && <p className="text-[10px] font-mono text-center text-emerald-300">{updateMsg}</p>}
            {!isStandalone && (
              <button
                onClick={handleInstallApp}
                className="w-full py-2 px-3 rounded-2xl text-xs font-semibold bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 hover:bg-emerald-500/25 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Smartphone className="w-3.5 h-3.5" /> Install App
              </button>
            )}
          </div>

          <div className="mt-auto glass-card rounded-2xl p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5" /> IEM Audio Engine
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                {eqMode === 'bypass' ? 'RAW' : 'EQ ON'}
              </span>
            </div>
            <select
              value={eqMode}
              onChange={(e) => {
                const m = e.target.value;
                setEqMode(m);
                if (EQ_PRESETS[m]) setGains([...EQ_PRESETS[m].gains]);
              }}
              className="w-full bg-[#061812] border border-emerald-500/25 rounded-xl px-2.5 py-2 text-xs text-emerald-100 mb-3 outline-none"
            >
              {Object.entries(EQ_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}
            </select>
            <div className="grid grid-cols-5 gap-1.5 pt-1">
              {EQ_FREQS.map((f, i) => (
                <div key={f} className="flex flex-col items-center gap-1">
                  <span className="text-[10px] font-mono text-emerald-300/80">{gains[i] > 0 ? `+${gains[i]}` : gains[i]}</span>
                  <input
                    type="range" min="-6" max="6" step="0.5" value={gains[i]}
                    onChange={(e) => {
                      const n = [...gains]; n[i] = Number(e.target.value); setGains(n);
                      if (eqMode === 'bypass') setEqMode('kz1100');
                    }}
                    className="emerald-slider w-12 -rotate-90 my-5"
                  />
                  <span className="text-[9px] font-mono text-emerald-100/50">{EQ_LABELS[i]}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="flex-1 p-4 md:p-6 z-10 max-w-6xl mx-auto w-full">
        {/* AUTO-UPDATE BANNER (Shows automatically when you deploy new code!) */}
        {updateAvailable && (
          <div className="mb-4 glass-panel border-emerald-400/60 bg-emerald-500/20 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-emerald-100">
              <Sparkles className="w-4 h-4 text-emerald-300 shrink-0" />
              New VibeZ update is ready!
            </div>
            <button
              onClick={installLatestUpdate}
              className="px-4 py-1.5 rounded-xl bg-emerald-400 text-slate-950 font-extrabold text-xs shrink-0 cursor-pointer shadow-md"
            >
              Update Now
            </button>
          </div>
        )}

        <header className="glass-panel rounded-3xl p-3.5 md:p-4 mb-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 justify-between">
          {/* Mobile Top Row with Brand + Update + Install */}
          <div className="flex items-center gap-2 md:hidden mb-1">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center shrink-0">
              <Radio className="w-4 h-4 text-slate-950 stroke-[2.5]" />
            </div>
            <span className="font-extrabold text-lg text-emerald-200">VibeZ</span>
            <div className="ml-auto flex items-center gap-1.5">
              <button
                onClick={updateAvailable ? installLatestUpdate : () => checkForUpdates(true)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 ${
                  updateAvailable
                    ? 'bg-emerald-400 text-slate-950 animate-pulse'
                    : 'bg-emerald-950/80 border border-emerald-500/25 text-emerald-300'
                }`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                {updateAvailable ? 'Update' : 'Sync'}
              </button>
              {!isStandalone && (
                <button
                  onClick={handleInstallApp}
                  className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 flex items-center gap-1"
                >
                  <Smartphone className="w-3.5 h-3.5" /> Install
                </button>
              )}
            </div>
          </div>
          {updateMsg && <p className="md:hidden text-[11px] font-mono text-emerald-300 text-right -mt-2">{updateMsg}</p>}

          <div className="relative flex-1 max-w-xl">
            <Search className="w-4 h-4 text-emerald-400/70 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text" value={query}
              onFocus={() => setTab('search')}
              onChange={(e) => { setQuery(e.target.value); if (tab !== 'search') setTab('search'); }}
              placeholder="Search songs, movies (e.g. Cocktail 2), artists..."
              className="w-full bg-[#051610]/80 border border-emerald-500/20 focus:border-emerald-400/60 rounded-2xl pl-11 pr-10 py-2.5 text-sm text-emerald-50 placeholder:text-emerald-200/35 outline-none"
            />
            {query && (
              <button onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-emerald-300/60 hover:text-emerald-200">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {['hindi', 'english', 'punjabi', 'gujarati'].map((l) => (
              <button
                key={l}
                onClick={() => { setLang(l); setTab('home'); }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize cursor-pointer ${
                  lang === l && tab === 'home' ? 'bg-emerald-400 text-slate-950 shadow-md' : 'bg-emerald-950/60 text-emerald-200/70 border border-emerald-500/15'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </header>

        {tab === 'eq' ? (
          <div className="glass-panel rounded-3xl p-5">
            <h2 className="text-lg font-bold text-emerald-200 mb-1 flex items-center gap-2">
              <Sliders className="w-5 h-5 text-emerald-400" /> KZ Castor 1100 Audio Engine
            </h2>
            <p className="text-xs text-emerald-200/60 mb-4">Keep Direct Bit-Exact selected on iPhone for best lock-screen playback.</p>
            <select
              value={eqMode}
              onChange={(e) => {
                const m = e.target.value;
                setEqMode(m);
                if (EQ_PRESETS[m]) setGains([...EQ_PRESETS[m].gains]);
              }}
              className="w-full bg-[#061812] border border-emerald-500/30 rounded-2xl px-3.5 py-3 text-sm text-emerald-100 mb-6"
            >
              {Object.entries(EQ_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}
            </select>
            <div className="grid grid-cols-5 gap-2 py-4">
              {EQ_FREQS.map((f, i) => (
                <div key={f} className="flex flex-col items-center gap-2">
                  <span className="text-xs font-mono text-emerald-300">{gains[i] > 0 ? `+${gains[i]}` : gains[i]}dB</span>
                  <input
                    type="range" min="-6" max="6" step="0.5" value={gains[i]}
                    onChange={(e) => {
                      const n = [...gains]; n[i] = Number(e.target.value); setGains(n);
                      if (eqMode === 'bypass') setEqMode('kz1100');
                    }}
                    className="emerald-slider w-20 -rotate-90 my-8"
                  />
                  <span className="text-xs font-mono text-emerald-200/60">{EQ_LABELS[i]}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            {tab === 'home' && trending[0] && (
              <div className="glass-panel rounded-3xl p-5 md:p-7 mb-6 flex flex-col sm:flex-row items-center gap-6">
                <img src={trending[0].image} alt={trending[0].title} className="w-32 h-32 md:w-40 md:h-40 rounded-2xl object-cover shadow-2xl border border-emerald-400/25 shrink-0" />
                <div className="flex-1 text-center sm:text-left">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-mono mb-2">
                    <Sparkles className="w-3.5 h-3.5" /> TOP TRENDING • 320 KBPS AAC
                  </div>
                  <h2 className="text-2xl md:text-3xl font-extrabold text-white mb-1">{trending[0].title}</h2>
                  <p className="text-sm text-emerald-200/75 mb-4">{trending[0].artist} • {trending[0].album}</p>
                  <div className="flex items-center justify-center sm:justify-start gap-3">
                    <button onClick={() => playFrom(trending, 0)} className="px-6 py-2.5 rounded-2xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-sm flex items-center gap-2 cursor-pointer">
                      <Play className="w-4 h-4 fill-slate-950" /> Play Now
                    </button>
                    <button
                      onClick={() => { playFrom(trending, 0); setTimeout(inspectStream, 400); }}
                      className="px-4 py-2.5 rounded-2xl bg-emerald-950/80 border border-emerald-500/25 text-emerald-200 text-xs font-mono flex items-center gap-1.5 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 text-emerald-400" /> Verify Bitrate
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="glass-panel rounded-3xl p-4 md:p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base md:text-lg font-bold text-emerald-100 capitalize">
                  {tab === 'search' ? (query ? `Results for "${query}"` : 'Search any track above') : tab === 'liked' ? 'Liked Tracks' : tab === 'queue' ? 'Up Next Queue' : `Trending ${lang} Hits`}
                </h3>
                <span className="text-xs font-mono text-emerald-400/70">{list.length} tracks</span>
              </div>

              {loading ? (
                <div className="py-16 text-center text-emerald-300/70 text-sm animate-pulse">Decrypting 320 kbps CDN streams...</div>
              ) : list.length === 0 ? (
                <div className="py-14 text-center text-emerald-200/50 text-sm">No tracks yet. Search any Bollywood, English, or Punjabi song above.</div>
              ) : (
                <div className="flex flex-col gap-2">
                  {list.map((s, i) => {
                    const cur = song?.id === s.id;
                    const isLiked = liked.some((x) => x.id === s.id);
                    return (
                      <div
                        key={`${s.id}-${i}`}
                        onClick={() => playFrom(list, i)}
                        className={`glass-card rounded-2xl p-2.5 md:p-3 flex items-center gap-3.5 cursor-pointer ${cur ? 'border-emerald-400/50 bg-emerald-500/15' : ''}`}
                      >
                        <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0">
                          <img src={s.image} alt={s.title} className="w-full h-full object-cover" />
                          {cur && (
                            <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                              <Disc3 className={`w-5 h-5 text-emerald-400 ${playing ? 'animate-spin' : ''}`} />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm font-bold truncate ${cur ? 'text-emerald-300' : 'text-white'}`}>{s.title}</p>
                          <p className="text-xs text-emerald-200/60 truncate">{s.artist} • {s.album}</p>
                        </div>
                        <span className="hidden sm:inline-block text-[10px] font-mono px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-400/20 text-emerald-300">320 KBPS AAC</span>
                        <span className="text-xs font-mono text-emerald-200/50 hidden md:inline">{fmt(s.duration)}</span>
                        <button onClick={(e) => toggleLike(s, e)} className="p-2 rounded-xl hover:bg-emerald-500/15 text-emerald-300/70">
                          <Heart className={`w-4 h-4 ${isLiked ? 'fill-emerald-400 text-emerald-400' : ''}`} />
                        </button>
                        <a href={s.streamUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} title="Raw 320kbps .mp4" className="p-2 rounded-xl hover:bg-emerald-500/15 text-emerald-300/70 hidden sm:inline-flex">
                          <Download className="w-4 h-4" />
                        </a>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </main>

      {/* FLOATING PLAYER */}
      {song && (
        <div className="fixed bottom-[4.5rem] md:bottom-4 left-3 right-3 md:left-6 md:right-6 z-30 glass-panel rounded-3xl p-3 md:px-6 md:py-3.5 shadow-2xl">
          <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center gap-3 md:gap-6">
            <div className="flex items-center gap-3 w-full md:w-1/3 min-w-0">
              <img src={song.image} alt={song.title} className="w-11 h-11 rounded-2xl object-cover border border-emerald-400/30 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-white truncate">{song.title}</p>
                <p className="text-xs text-emerald-200/65 truncate">{song.artist}</p>
              </div>
              <button onClick={inspectStream} className="text-[10px] font-mono px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 shrink-0 cursor-pointer flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-400" /> 320 AAC
              </button>
            </div>

            <div className="flex flex-col items-center w-full md:w-1/3 gap-1.5">
              <div className="flex items-center gap-4">
                <button onClick={() => setShuffle((s) => !s)} className={`p-1.5 cursor-pointer ${shuffle ? 'text-emerald-400' : 'text-emerald-200/45'}`}><Shuffle className="w-4 h-4" /></button>
                <button onClick={prevTrack} className="p-1.5 text-emerald-100 cursor-pointer"><SkipBack className="w-5 h-5" /></button>
                <button onClick={() => setPlaying((p) => !p)} className="w-10 h-10 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center shadow-lg cursor-pointer">
                  {playing ? <Pause className="w-5 h-5 fill-slate-950" /> : <Play className="w-5 h-5 fill-slate-950 ml-0.5" />}
                </button>
                <button onClick={nextTrack} className="p-1.5 text-emerald-100 cursor-pointer"><SkipForward className="w-5 h-5" /></button>
                <button onClick={() => setRepeat((r) => !r)} className={`p-1.5 cursor-pointer ${repeat ? 'text-emerald-400' : 'text-emerald-200/45'}`}><Repeat className="w-4 h-4" /></button>
              </div>
              <div className="flex items-center gap-2.5 w-full">
                <span className="text-[11px] font-mono text-emerald-200/60 w-9 text-right">{fmt(time)}</span>
                <input
                  type="range" min="0" max={dur || 100} value={time}
                  onChange={(e) => { const t = Number(e.target.value); setTime(t); if (audioRef.current) audioRef.current.currentTime = t; }}
                  className="emerald-slider flex-1"
                />
                <span className="text-[11px] font-mono text-emerald-200/60 w-9">{fmt(dur)}</span>
              </div>
            </div>

            <div className="hidden md:flex items-center justify-end gap-3 w-1/3">
              <button onClick={inspectStream} className="text-xs font-mono px-3 py-1.5 rounded-xl bg-emerald-950/90 border border-emerald-500/25 text-emerald-300 cursor-pointer">
                Inspect Stream
              </button>
              <button onClick={() => setMuted((m) => !m)} className="text-emerald-200/80 cursor-pointer">
                {muted || vol === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                type="range" min="0" max="1" step="0.02" value={muted ? 0 : vol}
                onChange={(e) => { setMuted(false); setVol(Number(e.target.value)); }}
                className="emerald-slider w-24"
              />
            </div>
          </div>
        </div>
      )}

      {/* MOBILE BOTTOM NAV (iOS Safe-Area Ready) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#040d0a]/95 backdrop-blur-xl border-t border-emerald-500/15 flex items-center justify-around pt-2 safe-bottom">
        {[
          { id: 'home', label: 'Home', icon: Home },
          { id: 'search', label: 'Search', icon: Search },
          { id: 'liked', label: 'Liked', icon: Heart },
          { id: 'eq', label: 'IEM EQ', icon: Sliders },
        ].map((it) => {
          const Icon = it.icon;
          return (
            <button key={it.id} onClick={() => setTab(it.id)} className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-semibold ${tab === it.id ? 'text-emerald-400' : 'text-emerald-200/50'}`}>
              <Icon className="w-5 h-5" />
              {it.label}
            </button>
          );
        })}
      </nav>

      {/* STREAM VERIFIER MODAL */}
      {inspectOpen && (
        <div onClick={() => setInspectOpen(false)} className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div onClick={(e) => e.stopPropagation()} className="glass-panel rounded-3xl p-6 max-w-lg w-full">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-emerald-200 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" /> Original Audio Stream Verifier
              </h3>
              <button onClick={() => setInspectOpen(false)} className="text-emerald-200/60 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            {inspectLoading ? (
              <p className="text-sm text-emerald-300/80 py-8 text-center animate-pulse">Probing CDN HTTP headers...</p>
            ) : inspectData?.ok ? (
              <div className="space-y-3 text-xs font-mono">
                <div className="p-3 rounded-2xl bg-emerald-950/70 border border-emerald-500/20 flex justify-between">
                  <span className="text-emerald-300/70">Container / Codec</span>
                  <span className="text-emerald-200 font-bold">{inspectData.contentType} (AAC-LC)</span>
                </div>
                <div className="p-3 rounded-2xl bg-emerald-950/70 border border-emerald-500/20 flex justify-between">
                  <span className="text-emerald-300/70">Measured Bitrate</span>
                  <span className="text-emerald-400 font-bold">~{inspectData.measuredKbps} kbps (320 Tier)</span>
                </div>
                <div className="p-3 rounded-2xl bg-emerald-950/70 border border-emerald-500/20 flex justify-between">
                  <span className="text-emerald-300/70">Exact File Size</span>
                  <span className="text-emerald-200 font-bold">{inspectData.sizeMB} MB ({inspectData.bytes.toLocaleString()} bytes)</span>
                </div>
                <div className="p-3 rounded-2xl bg-emerald-950/70 border border-emerald-500/20">
                  <span className="text-emerald-300/70 block mb-1">Direct Decrypted CDN URL:</span>
                  <p className="text-[11px] text-emerald-300 break-all select-all">{inspectData.cdnUrl}</p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-red-300">{inspectData?.error}</p>
            )}
          </div>
        </div>
      )}

      {/* iOS / MANUAL INSTALL GUIDE MODAL */}
      {iosGuideOpen && (
        <div onClick={() => setIosGuideOpen(false)} className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div onClick={(e) => e.stopPropagation()} className="glass-panel rounded-3xl p-6 max-w-sm w-full">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold text-emerald-200 flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-emerald-400" /> Install VibeZ App
              </h3>
              <button onClick={() => setIosGuideOpen(false)} className="text-emerald-200/60 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-3 text-xs text-emerald-100/85">
              <div className="p-3 rounded-2xl bg-emerald-950/70 border border-emerald-500/20">
                <p className="font-bold text-emerald-300 mb-1">On iPhone / iPad (iOS):</p>
                <p>1. Open this link in <b>Safari</b>.</p>
                <p>2. Tap the <b>Share (↑)</b> button at the bottom.</p>
                <p>3. Tap <b>Add to Home Screen</b> → <b>Add</b>.</p>
              </div>
              <div className="p-3 rounded-2xl bg-emerald-950/70 border border-emerald-500/20">
                <p className="font-bold text-emerald-300 mb-1">On Android:</p>
                <p>1. Open this link in <b>Chrome</b>.</p>
                <p>2. Tap <b>⋮ (top-right)</b> → <b>Add to Home screen</b> → <b>Install</b>.</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
