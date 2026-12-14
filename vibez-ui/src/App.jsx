import React, { useEffect, useMemo, useRef, useState } from "react";
import { TRACKS, MOODS, MOOD_PICKS, ALBUMS, byId } from "./data.js";

const I = ({ d, size = 24, fill = "none", sw = 2, children }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor"
    strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">{d ? <path d={d} /> : children}</svg>
);
const Home = (p) => <I {...p} d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" />;
const SearchI = (p) => <I {...p}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></I>;
const Lib = (p) => <I {...p}><path d="M5 4v16M10 4v16" /><path d="M15 5l5 14" /></I>;
const Heart = ({ on, ...p }) => <I {...p} fill={on ? "#22d663" : "none"} d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 22l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" />;
const Dots = (p) => <I {...p} sw={3}><circle cx="5" cy="12" r=".6" /><circle cx="12" cy="12" r=".6" /><circle cx="19" cy="12" r=".6" /></I>;
const X = (p) => <I {...p} d="M18 6L6 18M6 6l12 12" />;
const Chev = (p) => <I {...p} d="M6 9l6 6 6-6" />;
const Play = (p) => <I {...p} fill="currentColor" sw={0} d="M7 4v16l13-8z" />;
const Pause = (p) => <I {...p} fill="currentColor" sw={0}><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></I>;
const Next = (p) => <I {...p} fill="currentColor" sw={0}><path d="M5 4l10 8-10 8z" /><rect x="17" y="4" width="3" height="16" rx="1" /></I>;
const Prev = (p) => <I {...p} fill="currentColor" sw={0}><path d="M19 4L9 12l10 8z" /><rect x="4" y="4" width="3" height="16" rx="1" /></I>;
const Shuffle = (p) => <I {...p}><path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" /></I>;
const Repeat = (p) => <I {...p}><path d="M17 2l4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3" /></I>;
const Grip = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
    {[8, 16].map((x) => [5, 12, 19].map((y) => <circle key={x + "" + y} cx={x} cy={y} r="1.6" />))}
  </svg>
);

function Art({ item, size, radius = 14, style }) {
  const [x, y, r] = item.c;
  const px = typeof size === "number" ? size : null;
  return (
    <div className="art" style={{
      width: size, height: px ? size : undefined, aspectRatio: px ? undefined : "1/1",
      borderRadius: radius, background: `linear-gradient(135deg, ${item.g[0]}, ${item.g[1]})`, ...style }}>
      <span style={{ left: `${(x - r / 2) * 100}%`, top: `${(y - r / 2) * 100}%`, width: `${r * 100}%`, height: `${r * 100}%` }} />
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState("home");
  const [mood, setMood] = useState("All vibes");
  const [query, setQuery] = useState("Dev Ansari");
  const [queue, setQueue] = useState(TRACKS.slice(0, 7).map((t) => t.id));
  const [cur, setCur] = useState(1);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0.06);
  const [showPlayer, setShowPlayer] = useState(false);
  const [liked, setLiked] = useState(new Set());
  const [homeStyle, setHomeStyle] = useState("grid");

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setProgress((p) => (p >= 1 ? 0 : p + 0.004)), 500);
    return () => clearInterval(t);
  }, [playing]);

  const toggleLike = (id) => setLiked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const playTrack = (id, open = false) => {
    setCur(id); setPlaying(true); setProgress(0);
    const rest = TRACKS.filter((t) => t.id !== id);
    const same = rest.filter((t) => t.album === byId(id).album);
    const others = rest.filter((t) => t.album !== byId(id).album);
    setQueue([id, ...same.map((t) => t.id), ...others.map((t) => t.id)]);
    if (open) setShowPlayer(true);
  };
  const step = (d) => {
    const i = queue.indexOf(cur);
    const n = queue[(i + d + queue.length) % queue.length];
    setCur(n); setProgress(0); setPlaying(true);
  };

  const track = byId(cur);

  return (
    <div className="shell">
      <div className="screen">
        {tab === "home" && (
          <HomeScreen mood={mood} setMood={setMood} onPlay={playTrack}
            homeStyle={homeStyle} setHomeStyle={setHomeStyle} onSearch={() => setTab("search")} />
        )}
        {tab === "search" && (
          <SearchScreen query={query} setQuery={setQuery} onPlay={playTrack} liked={liked} toggleLike={toggleLike} />
        )}
        {tab === "library" && <LibraryScreen liked={liked} onPlay={playTrack} />}
      </div>

      {!showPlayer && (
        <div className="mini" onClick={() => setShowPlayer(true)}>
          <Art item={track} size={44} radius={10} />
          <div className="mini-t"><b>{track.title}</b><small>{track.artist}</small></div>
          <button className="icon-btn" onClick={(e) => { e.stopPropagation(); setPlaying(!playing); }}>
            {playing ? <Pause size={22} /> : <Play size={22} />}
          </button>
          <div className="mini-bar"><i style={{ width: `${progress * 100}%` }} /></div>
        </div>
      )}

      <nav className="nav">
        {[["home", "Home", Home], ["search", "Search", SearchI], ["library", "Library", Lib]].map(([k, l, Ic]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
            <Ic size={24} /><span>{l}</span>
          </button>
        ))}
      </nav>

      {showPlayer && (
        <Player track={track} queue={queue} setQueue={setQueue} cur={cur} playing={playing} setPlaying={setPlaying}
          progress={progress} setProgress={setProgress} onClose={() => setShowPlayer(false)}
          step={step} liked={liked} toggleLike={toggleLike} />
      )}
    </div>
  );
}

function HomeScreen({ mood, setMood, onPlay, homeStyle, setHomeStyle, onSearch }) {
  const trending = [1, 6, 7, 8].map(byId);
  const pick = MOOD_PICKS[mood];
  return (
    <>
      <header className="top">
        <div className="logo"><svg width="26" height="26" viewBox="0 0 26 26" fill="#22d663">
          {[[3, 10, 6], [8, 5, 16], [13, 8, 10], [18, 3, 20], [23, 9, 8]].map(([x, y, h], i) => <rect key={i} x={x - 1} y={y} width="2.4" height={h} rx="1.2" />)}
        </svg><h1>VibeZ</h1></div>
        <button className="sq" onClick={onSearch}><SearchI size={22} /></button>
      </header>

      <div className="chips">
        {MOODS.map((m) => <button key={m} className={m === mood ? "chip on" : "chip"} onClick={() => setMood(m)}>{m}</button>)}
      </div>

      {homeStyle === "grid" ? (
        <div className="card taste">
          <h3>Tune VibeZ to your taste</h3>
          <p>Optional: pick favourite languages and artists to personalise your Home feed.</p>
          <button className="btn-green block" onClick={() => setHomeStyle("compact")}>Choose favourites</button>
        </div>
      ) : (
        <div className="card taste row">
          <div><h3>Tune VibeZ to your taste</h3><p>Pick languages and artists for a better Home feed.</p></div>
          <button className="btn-green" onClick={() => setHomeStyle("grid")}>Pick</button>
        </div>
      )}

      {mood === "All vibes" ? (
        <>
          <h2>Trending in India</h2>
          {homeStyle === "grid" ? (
            <>
              <p className="sub">Top regional charts tuned to your taste</p>
              <div className="grid2">
                {trending.map((t) => (
                  <div key={t.id} className="card tile" onClick={() => onPlay(t.id)}>
                    <Art item={t} radius={16} /><b>{t.title}</b><small>{t.artist}</small>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="sub">This week's regional chart</p>
              <div className="card chart">
                {trending.map((t, i) => (
                  <div key={t.id} className="chart-row" onClick={() => onPlay(t.id)}>
                    <span className={i === 0 ? "rank one" : "rank"}>{i + 1}</span>
                    <Art item={t} size={52} radius={12} />
                    <div><b>{t.title}</b><small>{t.artist}</small></div>
                  </div>
                ))}
              </div>
              <h2>Global hits</h2>
              <p className="sub">International chart toppers</p>
              <div className="pills">
                {[byId(10), byId(9)].map((t) => (
                  <div key={t.id} className="card pill" onClick={() => onPlay(t.id)}>
                    <Art item={t} size={42} radius={10} /><b>{t.title}</b>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <div className="card hero">
            <Art item={byId(pick.hero)} size={116} radius={16} />
            <div>
              <em>{mood.toUpperCase()} MIX</em>
              <h2>{byId(pick.hero).title}</h2>
              <small>{byId(pick.hero).artist}</small>
              <button className="btn-green" onClick={() => onPlay(pick.hero)}><Play size={16} /> Play</button>
            </div>
          </div>
          <h2>{mood === "Relax" ? "Slow it down" : `${mood} picks`}</h2>
          <p className="sub">Picked for this mood only</p>
          <div className="hscroll">
            {pick.list.map(byId).map((t) => (
              <div key={t.id} className="hcard" onClick={() => onPlay(t.id)}>
                <Art item={t} radius={18} /><b>{t.title}</b><small>{t.artist}</small>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function SearchScreen({ query, setQuery, onPlay, liked, toggleLike }) {
  const q = query.trim().toLowerCase();
  const res = useMemo(() => q ? TRACKS.filter((t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)) : [], [q]);
  return (
    <>
      <div className="searchbar">
        <SearchI size={22} />
        <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Songs, artists, albums" />
        {query && <button onClick={() => setQuery("")}><X size={22} /></button>}
      </div>
      {q && res.length > 0 && (
        <>
          <div className="note">No original release matched "{query}" &mdash; showing best available mixed results.</div>
          <h2>Mixed results</h2>
          <div className="rows">
            {res.map((t) => (
              <div key={t.id} className="card row-item" onClick={() => onPlay(t.id, true)}>
                <Art item={t} size={52} radius={12} />
                <div className="grow"><b>{t.title}</b><small>{t.artist}</small></div>
                <button className="icon-btn" onClick={(e) => { e.stopPropagation(); toggleLike(t.id); }}><Heart on={liked.has(t.id)} /></button>
                <button className="icon-btn dim" onClick={(e) => e.stopPropagation()}><Dots /></button>
              </div>
            ))}
          </div>
          <h2>Albums</h2>
          <div className="grid2">
            {ALBUMS.map((a) => (
              <div key={a.id} className="card tile"><Art item={a} radius={16} /><b>{a.title}</b><small>{a.artist}</small></div>
            ))}
          </div>
        </>
      )}
      {q && res.length === 0 && <div className="note">Nothing found for "{query}".</div>}
      {!q && <div className="note">Search your favourite songs, artists and albums.</div>}
    </>
  );
}

function LibraryScreen({ liked, onPlay }) {
  const list = TRACKS.filter((t) => liked.has(t.id));
  return (
    <>
      <header className="top"><h1>Library</h1></header>
      <h2>Liked songs</h2>
      {list.length === 0 && <div className="note">Tap the heart on any song and it shows up here.</div>}
      <div className="rows">
        {list.map((t) => (
          <div key={t.id} className="card row-item" onClick={() => onPlay(t.id, true)}>
            <Art item={t} size={52} radius={12} />
            <div className="grow"><b>{t.title}</b><small>{t.artist}</small></div>
          </div>
        ))}
      </div>
    </>
  );
}

function Player({ track, queue, setQueue, cur, playing, setPlaying, progress, setProgress, onClose, step, liked, toggleLike }) {
  const [pt, setPt] = useState("queue");
  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState(null);
  const bar = useRef(null);

  const seek = (e) => {
    const r = bar.current.getBoundingClientRect();
    setProgress(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
  };
  const drop = (to) => {
    if (drag === null || drag === to) return;
    const q = [...queue]; const [m] = q.splice(drag, 1); q.splice(to, 0, m); setQueue(q);
  };
  const tune = () => {
    const rest = queue.filter((id) => id !== cur).sort(() => Math.random() - 0.5);
    setQueue([cur, ...rest]);
  };
  const reason = (id) => byId(id).album === track.album ? "Same album" : "Mood & era match";

  return (
    <div className="player">
      <div className="p-top">
        <button className="sq" onClick={onClose}><Chev size={24} /></button>
        <div><small>NOW PLAYING</small><b>{track.title}</b></div>
        <button className="sq" onClick={() => toggleLike(cur)}><Heart on={liked.has(cur)} size={24} /></button>
      </div>

      <div className="card p-body">
        <div className="p-head">
          <div className="seg">
            <button className={pt === "lyrics" ? "on" : ""} onClick={() => setPt("lyrics")}>Lyrics</button>
            <button className={pt === "queue" ? "on" : ""} onClick={() => setPt("queue")}>Up Next &middot; {queue.length + 10}</button>
          </div>
          <button className="sq small" onClick={onClose}><Chev size={22} /></button>
        </div>

        {pt === "lyrics" ? (
          <div className="lyrics"><p>Lyrics are not available for this track.</p></div>
        ) : (
          <div className="queue">
            <div className="card tune" onClick={tune}>
              <span className="tune-ic"><Shuffle size={22} /></span>
              <div><b>Tune vibe</b><small>Refresh what plays next. Current song keeps playing.</small></div>
            </div>
            {queue.map((id, i) => {
              const t = byId(id); const isCur = id === cur;
              return (
                <div key={id}
                  className={"qrow card" + (isCur ? " cur" : "") + (drag === i ? " dragging" : "") + (over === i && drag !== i ? " over" : "")}
                  draggable={!isCur}
                  onDragStart={() => setDrag(i)}
                  onDragOver={(e) => { e.preventDefault(); setOver(i); }}
                  onDrop={() => { drop(i); setDrag(null); setOver(null); }}
                  onDragEnd={() => { setDrag(null); setOver(null); }}
                  onClick={() => { if (!isCur) step(i - queue.indexOf(cur)); }}>
                  <Art item={t} size={52} radius={12} />
                  <div className="grow">
                    <b>{t.title}</b><small>{t.artist}</small>
                    {!isCur && <small className="why">{reason(id)}</small>}
                  </div>
                  <button className="icon-btn dim" onClick={(e) => e.stopPropagation()}><Dots /></button>
                  {!isCur && <span className={"grip" + (drag === i ? " act" : "")}><Grip /></span>}
                </div>
              );
            })}
          </div>
        )}

        <div className="controls">
          <div className="bar" ref={bar} onClick={seek}>
            <i style={{ width: `${progress * 100}%` }} /><u style={{ left: `${progress * 100}%` }} />
          </div>
          <div className="btns">
            <button className="icon-btn dim"><Shuffle size={24} /></button>
            <button className="sq" onClick={() => step(-1)}><Prev size={22} /></button>
            <button className="play" onClick={() => setPlaying(!playing)}>{playing ? <Pause size={30} /> : <Play size={30} />}</button>
            <button className="sq" onClick={() => step(1)}><Next size={22} /></button>
            <button className="icon-btn dim"><Repeat size={24} /></button>
          </div>
        </div>
      </div>
    </div>
  );
}