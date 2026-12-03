const STORAGE_KEY = 'vibez_taste_v3';
const HALF_LIFE_MS = 14 * 24 * 60 * 60 * 1000;

export const getSlot = () => {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 22) return 'evening';
  return 'night';
};

export const getSlotTitle = () => {
  const s = getSlot();
  if (s === 'morning') return 'For this morning';
  if (s === 'afternoon') return 'For this afternoon';
  if (s === 'evening') return 'For this evening';
  return 'For tonight';
};

const defaultState = () => ({
  onboarded: false,
  prefs: { languages: [], artists: [] },
  artists: {},     // name -> { score, updated }
  languages: {},   // lang -> { score, updated }
  moods: {},       // mood -> { score, updated }
  slots: {},       // slot:artist -> { score, updated }
  songs: {},       // id -> { song, plays, score, updated }
  liked: {},       // id -> { song, addedAt }
  playlists: [],   // [{ id, name, songs: [] }]
  recent: [],      // [song]
  blockedSongs: {},
  lessArtists: {},
});

const decayed = (entry) => {
  if (!entry) return 0;
  const age = Math.max(0, Date.now() - (entry.updated || Date.now()));
  return entry.score * Math.pow(0.5, age / HALF_LIFE_MS);
};

const addPts = (map, key, pts) => {
  if (!key) return;
  const k = key.toLowerCase();
  const prev = decayed(map[k]);
  map[k] = { score: prev + pts, updated: Date.now() };
};

export function loadBrain() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...defaultState(), ...JSON.parse(raw) } : defaultState();
  } catch {
    return defaultState();
  }
}

function saveBrain(b) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(b));
  } catch {}
}

export function saveOnboarding(languages = [], artists = []) {
  const b = loadBrain();
  b.onboarded = true;
  b.prefs = { languages, artists };
  languages.forEach((l) => addPts(b.languages, l, 6));
  artists.forEach((a) => addPts(b.artists, a, 6));
  saveBrain(b);
  return b;
}

export function recordPlay(song, { fromSearch = false, isReplay = false } = {}) {
  if (!song?.id) return loadBrain();
  const b = loadBrain();
  const slot = getSlot();
  const artist = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim();
  const existing = b.songs[song.id];
  const prevPts = existing ? decayed(existing) : 0;
  const pts = (isReplay ? 4 : 0) + (fromSearch ? 2 : 0) + 1;

  b.songs[song.id] = {
    song,
    plays: (existing?.plays || 0) + 1,
    score: prevPts + pts,
    updated: Date.now(),
  };

  if (pts > 0) {
    addPts(b.artists, artist, pts);
    addPts(b.languages, song.language, pts * 0.5);
    addPts(b.moods, song.mood, pts * 0.5);
    addPts(b.slots, `${slot}:${artist}`, pts);
  }

  b.recent = [song, ...b.recent.filter((s) => s.id !== song.id)].slice(0, 40);
  saveBrain(b);
  return b;
}

export function recordInteraction(song, listenedSec, totalSec) {
  if (!song?.id || !totalSec) return loadBrain();
  const b = loadBrain();
  const ratio = listenedSec / totalSec;
  const artist = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim();
  let pts = 0;

  if (ratio >= 0.8) pts = 2;
  else if (listenedSec > 2 && listenedSec < 30 && ratio < 0.5) pts = -3;

  if (pts !== 0) {
    if (b.songs[song.id]) {
      b.songs[song.id].score = decayed(b.songs[song.id]) + pts;
      b.songs[song.id].updated = Date.now();
    }
    addPts(b.artists, artist, pts);
    addPts(b.moods, song.mood, pts * 0.5);
    saveBrain(b);
  }
  return b;
}

export function toggleLikeSong(song) {
  const b = loadBrain();
  const artist = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim();
  if (b.liked[song.id]) {
    delete b.liked[song.id];
  } else {
    b.liked[song.id] = { song, addedAt: Date.now() };
    addPts(b.artists, artist, 5);
    addPts(b.languages, song.language, 3);
    addPts(b.moods, song.mood, 3);
  }
  saveBrain(b);
  return b;
}

export function markNotInterested(song) {
  const b = loadBrain();
  if (song?.id) b.blockedSongs[song.id] = true;
  const artist = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim();
  addPts(b.artists, artist, -3);
  saveBrain(b);
  return b;
}

export function markPlayLessArtist(artistName) {
  const b = loadBrain();
  const k = String(artistName || '').split(',')[0].trim().toLowerCase();
  if (k) {
    b.lessArtists[k] = true;
    addPts(b.artists, k, -10);
  }
  saveBrain(b);
  return b;
}

export function addToPlaylist(playlistName, song) {
  const b = loadBrain();
  let pl = b.playlists.find((p) => p.name.toLowerCase() === playlistName.toLowerCase());
  if (!pl) {
    pl = { id: String(Date.now()), name: playlistName, songs: [] };
    b.playlists.push(pl);
  }
  if (!pl.songs.some((s) => s.id === song.id)) pl.songs.push(song);
  saveBrain(b);
  return b;
}

export function makeTasteScorer(b) {
  const slot = getSlot();
  return (song) => {
    if (!song) return 0;
    if (b.blockedSongs?.[song.id]) return -200;
    const artist = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim().toLowerCase();
    if (b.lessArtists?.[artist]) return -100;
    return (
      decayed(b.artists?.[artist]) * 2 +
      decayed(b.languages?.[song.language?.toLowerCase()]) +
      decayed(b.moods?.[song.mood?.toLowerCase()]) +
      decayed(b.slots?.[`${slot}:${artist}`])
    );
  };
}

export function getTasteSummary(b = loadBrain()) {
  const rankedArtists = Object.entries(b.artists || {})
    .filter(([k]) => !b.lessArtists?.[k])
    .map(([k, v]) => [k, decayed(v)])
    .sort((a, c) => c[1] - a[1]);

  const likedSongs = Object.values(b.liked || {})
    .sort((a, c) => (c.addedAt || 0) - (a.addedAt || 0))
    .map((x) => x.song);

  const recentSongs = (b.recent || []).filter((s) => !b.blockedSongs?.[s.id]);
  const lastPlayed = recentSongs[0];
  const reason = lastPlayed
    ? `Because you played ${lastPlayed.title}`
    : b.prefs?.artists?.[0]
      ? `Based on your love for ${b.prefs.artists[0]}`
      : getSlotTitle();

  return {
    slotTitle: getSlotTitle(),
    topArtist: rankedArtists[0]?.[0] || b.prefs?.artists?.[0] || '',
    topLanguage: b.prefs?.languages?.[0] || 'hindi',
    reason,
    likedSongs,
    recentSongs,
    playlists: b.playlists || [],
  };
}
