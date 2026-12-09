const STORAGE_KEY = 'vibez_taste_v3';
const HALF_LIFE_MS = 14 * 24 * 60 * 60 * 1000;

export const getSlot = () => {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 22) return 'evening';
  return 'night';
};

export const getSlotCopy = () => {
  const s = getSlot();
  if (s === 'morning') return {
    title: "Morning kickoff",
    subtitle: "Fresh beats to start your day — what's the mood?",
  };
  if (s === 'afternoon') return {
    title: "Today's afternoon catch",
    subtitle: "What do you want to listen to right now?",
  };
  if (s === 'evening') return {
    title: "Evening unwind",
    subtitle: "Golden hour picks & your go-to loops",
  };
  return {
    title: "Late-night vibe",
    subtitle: "Midnight tracks made for headphones",
  };
};

export const getSlotTitle = () => getSlotCopy().title;

const COMPATIBLE_MOODS = {
  romantic: ['romantic', 'sad', 'chill'],
  sad: ['sad', 'romantic', 'chill'],
  chill: ['chill', 'romantic', 'sad'],
  party: ['party', 'action'],
  action: ['action', 'party'],
  devotional: ['devotional', 'chill'],
};

const defaultState = () => ({
  onboarded: false,
  prefs: { languages: [], artists: [] },
  artists: {},
  languages: {},
  moods: {},
  slots: {},
  songs: {},
  liked: {},
  playlists: [],
  recent: [],
  skippedIds: {},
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
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(b)); } catch {}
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

  if (b.skippedIds?.[song.id]) delete b.skippedIds[song.id];
  if (pts > 0) {
    addPts(b.artists, artist, pts);
    addPts(b.languages, song.language, pts * 0.6);
    addPts(b.moods, song.mood, pts * 0.6);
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

  if (ratio >= 0.75) {
    pts = 3;
  } else if (listenedSec > 2 && listenedSec < 25 && ratio < 0.4) {
    pts = -5;
    b.skippedIds = { ...(b.skippedIds || {}), [song.id]: Date.now() };
  }

  if (pts !== 0) {
    if (b.songs[song.id]) {
      b.songs[song.id].score = decayed(b.songs[song.id]) + pts;
      b.songs[song.id].updated = Date.now();
    }
    addPts(b.artists, artist, pts);
    addPts(b.moods, song.mood, pts * 0.6);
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
    addPts(b.artists, artist, 6);
    addPts(b.languages, song.language, 3);
    addPts(b.moods, song.mood, 4);
  }
  saveBrain(b);
  return b;
}

export function markNotInterested(song) {
  const b = loadBrain();
  if (song?.id) b.blockedSongs[song.id] = true;
  const artist = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim();
  addPts(b.artists, artist, -4);
  saveBrain(b);
  return b;
}

export function markPlayLessArtist(artistName) {
  const b = loadBrain();
  const k = String(artistName || '').split(',')[0].trim().toLowerCase();
  if (k) {
    b.lessArtists[k] = true;
    addPts(b.artists, k, -12);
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
    if (b.blockedSongs?.[song.id]) return -250;
    if (b.skippedIds?.[song.id] && Date.now() - b.skippedIds[song.id] < 6 * 3600 * 1000) return -120;
    const artist = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim().toLowerCase();
    if (b.lessArtists?.[artist]) return -120;
    return (
      decayed(b.artists?.[artist]) * 2.2 +
      decayed(b.languages?.[song.language?.toLowerCase()]) * 1.4 +
      decayed(b.moods?.[song.mood?.toLowerCase()]) * 1.5 +
      decayed(b.slots?.[`${slot}:${artist}`])
    );
  };
}

// YT Music-style session vibe scorer: locks Up Next to current song's language, mood lane & era
export function scoreForSession(candidate, seed, b = loadBrain()) {
  if (!candidate?.id || !seed) return -999;
  if (b.blockedSongs?.[candidate.id]) return -500;
  if (b.skippedIds?.[candidate.id] && Date.now() - b.skippedIds[candidate.id] < 6 * 3600 * 1000) return -250;

  let score = makeTasteScorer(b)(candidate);
  const seedLang = (seed.language || '').toLowerCase();
  const candLang = (candidate.language || '').toLowerCase();
  if (seedLang && candLang) {
    if (seedLang === candLang) score += 55;
    else score -= 85;
  }

  const seedMood = (seed.mood || 'chill').toLowerCase();
  const candMood = (candidate.mood || 'chill').toLowerCase();
  const allowed = COMPATIBLE_MOODS[seedMood] || [seedMood, 'chill'];
  if (candMood === seedMood) score += 40;
  else if (allowed.includes(candMood)) score += 18;
  else score -= 55;

  const seedArtists = new Set((seed.primaryArtists || [seed.artist]).map((a) => String(a || '').toLowerCase()));
  const candArtists = (candidate.primaryArtists || [candidate.artist]).map((a) => String(a || '').toLowerCase());
  if (candArtists.some((a) => seedArtists.has(a))) score += 22;

  const seedYear = parseInt(seed.year, 10);
  const candYear = parseInt(candidate.year, 10);
  if (seedYear && candYear) {
    const gap = Math.abs(seedYear - candYear);
    if (gap <= 5) score += 14;
    else if (gap > 15) score -= 18;
  }

  const recentSet = new Set((b.recent || []).slice(0, 12).map((s) => s.id));
  if (recentSet.has(candidate.id)) score -= 90;

  return score;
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
  const slotCopy = getSlotCopy();
  const reason = lastPlayed
    ? `Locked to your vibe after ${lastPlayed.title}`
    : b.prefs?.artists?.[0]
      ? `Tuned for ${b.prefs.artists[0]} fans`
      : slotCopy.subtitle;

  return {
    slotTitle: slotCopy.title,
    slotSubtitle: slotCopy.subtitle,
    topArtist: rankedArtists[0]?.[0] || b.prefs?.artists?.[0] || '',
    topLanguage: b.prefs?.languages?.[0] || 'hindi',
    reason,
    likedSongs,
    recentSongs,
    playlists: b.playlists || [],
  };
}
