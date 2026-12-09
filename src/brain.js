const STORAGE_KEY = 'vibez_taste_v4';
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
    title: 'Morning kickoff',
    subtitle: "Fresh beats to start your day — what's the mood?",
  };
  if (s === 'afternoon') return {
    title: "Today's afternoon catch",
    subtitle: 'What do you want to listen to right now?',
  };
  if (s === 'evening') return {
    title: 'Evening unwind',
    subtitle: 'Golden hour picks & your go-to loops',
  };
  return {
    title: 'Late-night vibe',
    subtitle: 'Midnight tracks made for headphones',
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

const DEFAULT_WEIGHTS = {
  langMatch: 1.6,
  moodMatch: 1.8,
  sameArtist: 1.3,
  eraClose: 0.8,
  popNorm: 0.7,
  freshness: 1.5,
  slotAffinity: 1.1,
  transitionBoost: 2.0,
  collabBoost: 1.2,
};

const defaultState = () => ({
  onboarded: false,
  prefs: { languages: [], artists: [] },
  artists: {},
  languages: {},
  moods: {},
  slots: {},
  songs: {},
  songMoods: {},
  liked: {},
  playlists: [],
  recent: [],
  transitions: {},
  artistTransitions: {},
  skippedIds: {},
  skippedSlots: {},
  blockedSongs: {},
  lessArtists: {},
  weights: { ...DEFAULT_WEIGHTS },
  metrics: {
    upNextPlayed: 0,
    upNextCompleted: 0,
    upNextSkipped30s: 0,
    explorePlayed: 0,
    exploreCompleted: 0,
  },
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
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('vibez_taste_v3');
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    return {
      ...defaultState(),
      ...parsed,
      weights: { ...DEFAULT_WEIGHTS, ...(parsed.weights || {}) },
      metrics: { ...defaultState().metrics, ...(parsed.metrics || {}) },
    };
  } catch {
    return defaultState();
  }
}

function saveBrain(b) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(b)); } catch {}
}

export function saveSongMood(songId, mood, songObj = null) {
  if (!songId || !mood) return;
  const b = loadBrain();
  b.songMoods[songId] = mood;
  if (b.songs[songId]?.song) b.songs[songId].song.mood = mood;
  // Propagate learned mood to album & lead artist so untagged tracks inherit it
  const ref = songObj || b.songs[songId]?.song;
  if (ref?.albumId) {
    b.albumMoods = { ...(b.albumMoods || {}), [ref.albumId]: mood };
  }
  const leadArt = (ref?.primaryArtists?.[0] || ref?.artist?.split(',')[0] || '').trim().toLowerCase();
  if (leadArt && mood !== 'chill') {
    b.artistMoods = { ...(b.artistMoods || {}), [leadArt]: mood };
  }
  saveBrain(b);
}

export function resolveSongMood(song, b = loadBrain()) {
  if (!song) return 'chill';
  if (b.songMoods?.[song.id]) return b.songMoods[song.id];
  if (song.mood && song.mood !== 'chill') return song.mood;
  if (song.albumId && b.albumMoods?.[song.albumId]) return b.albumMoods[song.albumId];
  const leadArt = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim().toLowerCase();
  if (leadArt && b.artistMoods?.[leadArt]) return b.artistMoods[leadArt];
  return song.mood || 'chill';
}

export function recordShelfEvent(shelf, type = 'click') {
  if (!shelf) return;
  const b = loadBrain();
  b.shelfStats = b.shelfStats || {};
  const cur = b.shelfStats[shelf] || { clicks: 0, completions: 0 };
  if (type === 'click') cur.clicks += 1;
  if (type === 'complete') cur.completions += 1;
  b.shelfStats[shelf] = cur;
  saveBrain(b);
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

export function recordTransition(fromSong, toSong) {
  if (!fromSong?.id || !toSong?.id || fromSong.id === toSong.id) return;
  const b = loadBrain();
  const edge = `${fromSong.id}->${toSong.id}`;
  addPts(b.transitions, edge, 2.5);
  const a1 = (fromSong.primaryArtists?.[0] || fromSong.artist?.split(',')[0] || '').trim().toLowerCase();
  const a2 = (toSong.primaryArtists?.[0] || toSong.artist?.split(',')[0] || '').trim().toLowerCase();
  if (a1 && a2) addPts(b.artistTransitions, `${a1}->${a2}`, 1.5);
  // Session mood inheritance: if previous song had a clear mood and next song is untagged 'chill', inherit lane
  const prevMood = resolveSongMood(fromSong, b);
  if (prevMood !== 'chill' && (!toSong.mood || toSong.mood === 'chill') && !b.songMoods?.[toSong.id]) {
    b.songMoods[toSong.id] = prevMood;
  }
  saveBrain(b);
}

export function recordPlay(song, { fromSearch = false, isReplay = false, fromAutoplay = false } = {}) {
  if (!song?.id) return loadBrain();
  const b = loadBrain();
  const slot = getSlot();
  const effectiveMood = b.songMoods?.[song.id] || song.mood || 'chill';
  const artist = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim();
  const existing = b.songs[song.id];
  const prevPts = existing ? decayed(existing) : 0;

  // Prevent echo chamber: user-initiated plays count 3x more than passive autoplay
  const pts = fromAutoplay
    ? 0.5
    : (isReplay ? 4 : 0) + (fromSearch ? 2.5 : 0) + 2;

  b.songs[song.id] = {
    song: { ...song, mood: effectiveMood },
    plays: (existing?.plays || 0) + 1,
    score: prevPts + pts,
    updated: Date.now(),
  };

  if (!fromAutoplay && b.skippedIds?.[song.id]) delete b.skippedIds[song.id];
  addPts(b.artists, artist, pts);
  addPts(b.languages, song.language, pts * 0.7);
  addPts(b.moods, effectiveMood, pts * 0.7);
  addPts(b.slots, `${slot}:${artist}`, pts);

  b.recent = [{ ...song, mood: effectiveMood }, ...b.recent.filter((s) => s.id !== song.id)].slice(0, 40);
  saveBrain(b);
  return b;
}

// On-device Stochastic Gradient Descent (Logistic Regression) for queue weights
function updateWeightsSGD(b, features, label) {
  if (!features) return;
  const w = b.weights;
  let z = 0;
  for (const k of Object.keys(DEFAULT_WEIGHTS)) {
    z += (w[k] ?? DEFAULT_WEIGHTS[k]) * (features[k] || 0);
  }
  const pred = 1 / (1 + Math.exp(-Math.max(-12, Math.min(12, z))));
  const err = label - pred;
  const lr = 0.06;
  for (const k of Object.keys(DEFAULT_WEIGHTS)) {
    const x = features[k] || 0;
    const next = (w[k] ?? DEFAULT_WEIGHTS[k]) + lr * err * x - 0.005 * ((w[k] ?? DEFAULT_WEIGHTS[k]) - DEFAULT_WEIGHTS[k]);
    w[k] = Math.max(-2.5, Math.min(4.5, Number(next.toFixed(4))));
  }
}

export function recordInteraction(song, listenedSec, totalSec, { wasAutoplay = false, wasExplore = false, features = null } = {}) {
  if (!song?.id || !totalSec) return loadBrain();
  const b = loadBrain();
  const slot = getSlot();
  const ratio = listenedSec / totalSec;
  const artist = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim();
  const effectiveMood = b.songMoods?.[song.id] || song.mood || 'chill';
  let pts = 0;

  if (wasAutoplay && listenedSec > 1.5) {
    b.metrics.upNextPlayed += 1;
    if (wasExplore) b.metrics.explorePlayed += 1;
    if (ratio >= 0.65) {
      b.metrics.upNextCompleted += 1;
      if (wasExplore) b.metrics.exploreCompleted += 1;
      updateWeightsSGD(b, features, 1);
    } else if (listenedSec < 30) {
      b.metrics.upNextSkipped30s += 1;
      updateWeightsSGD(b, features, 0);
    }
  }

  if (ratio >= 0.75) {
    pts = 3;
  } else if (listenedSec > 2 && listenedSec < 28 && ratio < 0.45) {
    // Contextual skip: heavy penalty in this time slot, lighter global penalty
    pts = -1.5;
    b.skippedIds = { ...(b.skippedIds || {}), [song.id]: Date.now() };
    b.skippedSlots = { ...(b.skippedSlots || {}), [`${slot}:${song.id}`]: Date.now() };
    addPts(b.slots, `${slot}:${artist}`, -4.5);
  }

  if (pts !== 0) {
    if (b.songs[song.id]) {
      b.songs[song.id].score = decayed(b.songs[song.id]) + pts;
      b.songs[song.id].updated = Date.now();
    }
    addPts(b.artists, artist, pts);
    addPts(b.moods, effectiveMood, pts * 0.6);
  }
  saveBrain(b);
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
  addPts(b.artists, artist, -5);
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
    if (b.skippedSlots?.[`${slot}:${song.id}`] && Date.now() - b.skippedSlots[`${slot}:${song.id}`] < 12 * 3600 * 1000) return -160;
    if (b.skippedIds?.[song.id] && Date.now() - b.skippedIds[song.id] < 4 * 3600 * 1000) return -80;
    const artist = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim().toLowerCase();
    if (b.lessArtists?.[artist]) return -120;
    const mood = (b.songMoods?.[song.id] || song.mood || 'chill').toLowerCase();
    return (
      decayed(b.artists?.[artist]) * 2.2 +
      decayed(b.languages?.[song.language?.toLowerCase()]) * 1.4 +
      decayed(b.moods?.[mood]) * 1.5 +
      decayed(b.slots?.[`${slot}:${artist}`])
    );
  };
}

export function extractSessionFeatures(candidate, seed, b = loadBrain()) {
  const slot = getSlot();
  const activeLangs = Object.entries(b.languages || {}).filter(([, v]) => decayed(v) > 2).length;
  const multilingual = activeLangs >= 2;

  const seedLang = (seed.language || '').toLowerCase();
  const candLang = (candidate.language || '').toLowerCase();
  const langMatch = !seedLang || !candLang ? 0 : seedLang === candLang ? 1 : (multilingual ? -0.35 : -0.75);

  const seedMood = (b.songMoods?.[seed.id] || seed.mood || 'chill').toLowerCase();
  const candMood = (b.songMoods?.[candidate.id] || candidate.mood || 'chill').toLowerCase();
  const allowed = COMPATIBLE_MOODS[seedMood] || [seedMood, 'chill'];
  const moodMatch = candMood === seedMood ? 1 : allowed.includes(candMood) ? 0.45 : -0.7;

  const seedArtists = new Set((seed.primaryArtists || [seed.artist]).map((a) => String(a || '').toLowerCase()));
  const candArtists = (candidate.primaryArtists || [candidate.artist]).map((a) => String(a || '').toLowerCase());
  const sameArtist = candArtists.some((a) => seedArtists.has(a)) ? 1 : 0;

  const seedYear = parseInt(seed.year, 10);
  const candYear = parseInt(candidate.year, 10);
  const eraClose = seedYear && candYear
    ? (Math.abs(seedYear - candYear) <= 5 ? 0.8 : Math.abs(seedYear - candYear) > 15 ? -0.5 : 0.1)
    : 0;

  const plays = Number(candidate.playCount) || 0;
  const popNorm = plays > 0 ? Math.min(1, Math.log10(plays + 1) / 8) : 0.2;

  const recentIdx = (b.recent || []).slice(0, 14).findIndex((s) => s.id === candidate.id);
  const freshness = recentIdx >= 0 ? -1.5 : 0.5;

  const leadCandArtist = candArtists[0] || '';
  const slotAffinity = Math.min(1, Math.max(-1, decayed(b.slots?.[`${slot}:${leadCandArtist}`]) / 8));

  const leadSeedArtist = Array.from(seedArtists)[0] || '';
  const directEdge = decayed(b.transitions?.[`${seed.id}->${candidate.id}`]);
  const artistEdge = decayed(b.artistTransitions?.[`${leadSeedArtist}->${leadCandArtist}`]);
  const transitionBoost = Math.min(1, (directEdge * 0.5 + artistEdge * 0.25) / 4);

  const collabBoost = candidate._poolSource === 'collab' ? 1 : candidate._poolSource === 'album' ? 0.85 : 0;

  return { langMatch, moodMatch, sameArtist, eraClose, popNorm, freshness, slotAffinity, transitionBoost, collabBoost };
}

export function scoreForSession(candidate, seed, b = loadBrain()) {
  if (!candidate?.id || !seed) return -999;
  const slot = getSlot();
  if (b.blockedSongs?.[candidate.id]) return -500;
  if (b.skippedSlots?.[`${slot}:${candidate.id}`] && Date.now() - b.skippedSlots[`${slot}:${candidate.id}`] < 12 * 3600 * 1000) return -320;
  if (b.skippedIds?.[candidate.id] && Date.now() - b.skippedIds[candidate.id] < 4 * 3600 * 1000) return -180;

  const f = extractSessionFeatures(candidate, seed, b);
  const w = b.weights || DEFAULT_WEIGHTS;
  let score = makeTasteScorer(b)(candidate) * 0.35;
  for (const k of Object.keys(DEFAULT_WEIGHTS)) {
    score += (w[k] ?? DEFAULT_WEIGHTS[k]) * (f[k] || 0) * 28;
  }
  return score;
}

// Builds final Up Next mix: ~82% best vibe matches + ~18% labeled exploration slots
export function buildSessionMix(candidates = [], seed, b = loadBrain()) {
  if (!seed || !candidates.length) return [];
  const scored = candidates
    .map((s) => {
      const features = extractSessionFeatures(s, seed, b);
      const score = scoreForSession(s, seed, b);
      let reason = 'Mood & era match';
      if (features.transitionBoost > 0.3) reason = 'Matches your flow';
      else if (s._poolSource === 'album' || (seed.albumId && s.albumId === seed.albumId)) reason = 'Same album';
      else if (s._poolSource === 'collab') reason = 'Listeners also play';
      else if (features.sameArtist > 0) reason = 'Artist vibe';
      return {
        song: { ...s, _features: features, _queueReason: reason, _isExplore: false },
        score,
        features,
      };
    })
    .filter((x) => x.score > -120)
    .sort((a, b) => b.score - a.score);

  const exploit = scored.slice(0, 14).map((x) => x.song);
  // Exploration pool: tracks outside seed's primary artist with compatible mood
  const seedArt = (seed.primaryArtists?.[0] || seed.artist || '').toLowerCase();
  const explorePool = scored
    .slice(6, 32)
    .filter((x) => !(x.song.artist || '').toLowerCase().includes(seedArt))
    .map((x) => ({ ...x.song, _isExplore: true, _queueReason: 'Explore' }));

  const out = [];
  const used = new Set([seed.id]);
  let ei = 0, xi = 0;
  while (out.length < 16 && (ei < exploit.length || xi < explorePool.length)) {
    // Every 5th slot (~18%) is an exploration pick
    if (out.length > 0 && out.length % 5 === 4 && xi < explorePool.length) {
      const cand = explorePool[xi++];
      if (!used.has(cand.id)) { used.add(cand.id); out.push(cand); continue; }
    }
    if (ei < exploit.length) {
      const cand = exploit[ei++];
      if (!used.has(cand.id)) { used.add(cand.id); out.push(cand); }
    } else if (xi < explorePool.length) {
      const cand = explorePool[xi++];
      if (!used.has(cand.id)) { used.add(cand.id); out.push(cand); }
    }
  }
  return out;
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
    ? `Because you played ${lastPlayed.title}`
    : b.prefs?.artists?.[0]
      ? `Tuned for ${b.prefs.artists[0]} fans`
      : slotCopy.subtitle;

  const m = b.metrics || defaultState().metrics;
  const skipRate = m.upNextPlayed > 0 ? Math.round((m.upNextSkipped30s / m.upNextPlayed) * 100) : null;
  const exploreRate = m.explorePlayed > 0 ? Math.round((m.exploreCompleted / m.explorePlayed) * 100) : null;

  return {
    slotTitle: slotCopy.title,
    slotSubtitle: slotCopy.subtitle,
    topArtist: rankedArtists[0]?.[0] || b.prefs?.artists?.[0] || '',
    topLanguage: b.prefs?.languages?.[0] || 'hindi',
    reason,
    likedSongs,
    recentSongs,
    playlists: b.playlists || [],
    skipRate,
    exploreRate,
    upNextPlayed: m.upNextPlayed,
    weights: b.weights || DEFAULT_WEIGHTS,
  };
}

