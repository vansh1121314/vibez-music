import {
  isCompilationAlbum,
  isUnofficialTrack,
  songIdentityKey,
  resolveSongArtwork,
} from './utils/artwork.js';

const STORAGE_KEY = 'vibez_taste_v7';
const CLASSIFIER_VERSION = 2;
const LONG_HALF_LIFE_MS = 14 * 24 * 60 * 60 * 1000;
const SESSION_HALF_LIFE_MS = 3 * 60 * 60 * 1000;
const REPLAY_WINDOW_MS = 48 * 60 * 60 * 1000;

export const VIBE_LIST = ['All vibes', 'Relax', 'Focus', 'Romantic', 'Energy', 'Party'];

export const getSlot = () => {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 22) return 'evening';
  return 'night';
};

export const getSlotCopy = () => {
  const s = getSlot();
  if (s === 'morning') return { title: 'Morning kickoff', subtitle: 'Fresh picks for your morning' };
  if (s === 'afternoon') return { title: 'Afternoon mix', subtitle: 'Curated from your listening habits' };
  if (s === 'evening') return { title: 'Evening unwind', subtitle: 'Tuned to your regular rotation' };
  return { title: 'Late-night vibe', subtitle: 'Quiet tracks for after hours' };
};

// Block 5: Strict confidence-based vibe signals (no default fallback on uncertainty)
const VIBE_SIGNALS = {
  Party: {
    pos: /\b(party|dance|club|dj|nach|naach|bhangra|patiala|swag|makhna|daaru|peg|disco|floor|saturday|weekend|kala chashma|kar gayi chull|badtameez|ghungroo|hookah|bom diggy|high heels|abhi toh party|aankh marey|proper patola|nashe si|sauda khara|tauba tauba|husn tera|aaj ki raat|gallan goodiyaan|london thumakda|dilliwali|subah hone na de|chammak challo|sheila|munni|jumme ki raat|balam pichkari|badri ki dulhania|kaala chashma|suit suit|lahore|brown munde|excuses|bijlee|jugnu|koka|laila|saki saki|dilbar|garmi|muqabla|dhoom|desi girl)\b/i,
    neg: /\b(sad|dard|bewafa|tanha|rona|judai|alvida|aansu|bhajan|aarti|mantra|chalisa|lullaby|piano|meditation|sleep|gehra|khamosh|tadap|acoustic|unplugged|ghazal|instrumental|flute|sitar|slow|ballad|breakup|heartbreak|channa mereya|agar tum saath)\b/i,
  },
  Energy: {
    pos: /\b(workout|gym|energy|power|josh|zinda|aarambh|fighter|animal|dhurandhar|chak de|bhaag|sultan|dangal|brothers|kar har maidaan|lakshya|sher|toofan|junoon|aag|beasts|pump|hype|rap|hip hop|drill|anthem|rock|thunder|apna time|malhari|khalibali|arjan vailly|believer|unstoppable|hall of fame|eye of the tiger|till i collapse|stronger|powerhouse)\b/i,
    neg: /\b(lullaby|sleep|meditation|sad|dard|aansu|judai|alvida|slow|acoustic|ghazal|bhajan|aarti|unplugged|soothing|calm)\b/i,
  },
  Romantic: {
    pos: /\b(ishq|pyar|pyaar|love|dil|romant|tum hi ho|tera|tere|sanam|mohabbat|jaan|rabba|humsafar|saiyaara|raabta|kesariya|channa|gehra|shayar|khayal|baahon|saath|vaada|naina|khuda jaane|pehla nasha|agar tum|apna bana le|ve kamleya|heeriye|zaalima|hawaaein|shayad|kal ho naa ho|raataan lambiyan|satranga|o maahi|tum se hi|pal pal dil|lag ja gale|tujh mein rab|gerua|janam janam|pehli nazar|suraj hua|jeene laga|bol do na zara|tera ban jaunga|kaun tujhe|samjhawan|mast magan|en na sona)\b/i,
    neg: /\b(dj|club|party|bhangra|daaru|peg|workout|gym|war|fight|bhajan|aarti|mantra|chalisa|drill|trap|metal|item)\b/i,
  },
  Relax: {
    pos: /\b(chill|relax|unplugged|acoustic|sufi|ghazal|rain|monsoon|baarish|sham|shaam|evening|night|sukoon|peace|calm|soft|breeze|lehar|kinare|safar|kun faya|ilahi|kabira|phir le aya|iktara|kho gaye|kasoor|alag aasmaan|waqt ki baatein|baarishien|sham|kahaani|qaafirana|nadaan parindey|shaam|raat|khamoshiyan|saibo|chidiya|gul|tu kisi rail)\b/i,
    neg: /\b(dj|club|party|bhangra|workout|gym|metal|drill|trap|rap|war|action|aag|daaru|peg|hookah|item|dance floor|balam pichkari|kala chashma)\b/i,
  },
  Focus: {
    pos: /\b(instrumental|piano|flute|bansuri|sitar|violin|cello|ambient|study|focus|concentration|meditation|classical|raga|raag|orchestra|theme|bgm|score|ost theme|lofi beats|zen|mindfulness|guitar instrumental|sarod|santoor|tabla solo)\b/i,
    neg: /\b(party|dj|club|dance|bhangra|daaru|workout|rap|hip hop|remix|item|mashup|wedding|celebration|disco|swag)\b/i,
  },
};

export function classifySongVibe(song = {}, b = null) {
  if (!song) return { scores: {}, matchedVibes: [], primary: null, confidence: 0 };
  const txt = `${song.title || ''} ${song.album || ''}`.toLowerCase();
  const scores = { Party: 0, Energy: 0, Romantic: 0, Relax: 0, Focus: 0 };

  for (const [vibe, { pos, neg }] of Object.entries(VIBE_SIGNALS)) {
    const posHits = (txt.match(new RegExp(pos.source, 'gi')) || []).length;
    const negHits = (txt.match(new RegExp(neg.source, 'gi')) || []).length;

    let conf = 0;
    if (posHits >= 2) conf = 0.9;
    else if (posHits === 1) conf = 0.72;

    if (negHits > 0) conf = Math.max(0, conf - 0.6 * negHits);

    // Persisted lyric/feedback mood classification
    const learned = b?.songMoods?.[song.id];
    if (learned) {
      if (learned === 'party' && vibe === 'Party') conf = Math.max(conf, 0.84);
      if (learned === 'action' && vibe === 'Energy') conf = Math.max(conf, 0.82);
      if (learned === 'romantic' && vibe === 'Romantic') conf = Math.max(conf, 0.84);
      if (learned === 'chill' && vibe === 'Relax') conf = Math.max(conf, 0.76);
      if (learned === 'focus' && vibe === 'Focus') conf = Math.max(conf, 0.84);

      if ((learned === 'romantic' || learned === 'sad' || learned === 'devotional') && (vibe === 'Party' || vibe === 'Energy')) {
        conf = Math.min(conf, 0.12);
      }
      if ((learned === 'party' || learned === 'action') && (vibe === 'Relax' || vibe === 'Focus')) {
        conf = Math.min(conf, 0.12);
      }
    }

    // Vibe-scoped search hint (only contributes when there are zero conflicting negative signals)
    if (song._vibeHint === vibe && negHits === 0) {
      const otherConflict =
        (vibe === 'Party' && (scores.Romantic >= 0.68 || scores.Relax >= 0.68 || scores.Focus >= 0.68)) ||
        ((vibe === 'Relax' || vibe === 'Focus') && (scores.Party >= 0.68 || scores.Energy >= 0.68));
      if (!otherConflict) conf = Math.max(conf, 0.64);
    }

    scores[vibe] = Number(conf.toFixed(2));
  }

  // Final cross-category sanity check
  if (scores.Romantic >= 0.72 && scores.Party < 0.85) scores.Party = Math.min(scores.Party, 0.2);
  if (scores.Party >= 0.72) {
    scores.Relax = Math.min(scores.Relax, 0.2);
    scores.Focus = Math.min(scores.Focus, 0.15);
  }

  const ranked = Object.entries(scores).sort((a, c) => c[1] - a[1]);
  const matchedVibes = ranked.filter(([, sc]) => sc >= 0.58).map(([v]) => v);
  const [topVibe, topConf] = ranked[0] || [null, 0];

  return {
    scores,
    matchedVibes,
    primary: topConf >= 0.58 ? topVibe : null,
    confidence: topConf,
  };
}

export function matchesVibeStrict(song, vibe = 'All vibes', b = loadBrain(), minConf = 0.58) {
  if (!vibe || vibe === 'All vibes') return true;
  const cls = classifySongVibe(song, b);
  return (cls.scores[vibe] || 0) >= minConf;
}

const defaultState = () => ({
  classifierVersion: CLASSIFIER_VERSION,
  onboarded: false,
  prefs: { languages: [], artists: [] },
  artists: {},
  sessionArtists: {},
  albums: {},
  languages: {},
  moods: {},
  slots: {},
  songs: {},
  songMoods: {},
  liked: {},
  disliked: {},
  playlists: [],
  recent: [],
  recentPlayedAt: {},
  searches: {},
  transitions: {},
  artistTransitions: {},
  skippedIds: {},
  skipCounts: {},
  skippedSlots: {},
  signalVersion: 0,
});

const decayed = (entry, halfLife = LONG_HALF_LIFE_MS) => {
  if (!entry) return 0;
  const age = Math.max(0, Date.now() - (entry.updated || Date.now()));
  return entry.score * Math.pow(0.5, age / halfLife);
};

const addPts = (map, key, pts, halfLife = LONG_HALF_LIFE_MS) => {
  if (!key) return;
  const k = String(key).trim().toLowerCase();
  if (!k) return;
  const prev = decayed(map[k], halfLife);
  map[k] = { score: Math.max(-45, Math.min(85, prev + pts)), updated: Date.now() };
};

export function loadBrain() {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ||
      localStorage.getItem('vibez_taste_v6') ||
      localStorage.getItem('vibez_taste_v5');
    if (!raw) return defaultState();
    const parsed = { ...defaultState(), ...JSON.parse(raw) };
    // Re-evaluate previously misclassified song moods on classifier upgrade
    if ((parsed.classifierVersion || 0) < CLASSIFIER_VERSION) {
      parsed.songMoods = {};
      parsed.classifierVersion = CLASSIFIER_VERSION;
      saveBrain(parsed);
    }
    return parsed;
  } catch {
    return defaultState();
  }
}

function saveBrain(b) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(b)); } catch {}
}

export function saveSongMood(songId, mood) {
  if (!songId || !mood) return;
  const b = loadBrain();
  b.songMoods[songId] = mood;
  saveBrain(b);
}

export function saveOnboarding(languages = [], artists = []) {
  const b = loadBrain();
  b.onboarded = true;
  b.prefs = { languages, artists };
  languages.forEach((l) => addPts(b.languages, l, 6));
  artists.forEach((a) => addPts(b.artists, a, 6));
  b.signalVersion += 3;
  saveBrain(b);
  return b;
}

export function recordVibeSelection(vibe) {
  if (!vibe || vibe === 'All vibes') return;
  const b = loadBrain();
  addPts(b.moods, vibe, 1.2, LONG_HALF_LIFE_MS);
  saveBrain(b);
}

export function recordSearchIntent(subject = '') {
  const k = String(subject || '').trim().toLowerCase();
  if (k.length < 3) return;
  const b = loadBrain();
  addPts(b.searches, k, 1.5, SESSION_HALF_LIFE_MS);
  addPts(b.artists, k, 0.7, LONG_HALF_LIFE_MS);
  saveBrain(b);
}

export function recordQueueAdd(song) {
  if (!song?.id) return loadBrain();
  const b = loadBrain();
  const artist = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim();
  addPts(b.sessionArtists, artist, 1.4, SESSION_HALF_LIFE_MS);
  addPts(b.artists, artist, 0.6, LONG_HALF_LIFE_MS);
  saveBrain(b);
  return b;
}

export function recordTransition(fromSong, toSong) {
  if (!fromSong?.id || !toSong?.id || fromSong.id === toSong.id) return;
  const b = loadBrain();
  addPts(b.transitions, `${fromSong.id}->${toSong.id}`, 2.0);
  const a1 = (fromSong.primaryArtists?.[0] || fromSong.artist?.split(',')[0] || '').trim().toLowerCase();
  const a2 = (toSong.primaryArtists?.[0] || toSong.artist?.split(',')[0] || '').trim().toLowerCase();
  if (a1 && a2) addPts(b.artistTransitions, `${a1}->${a2}`, 1.2);
  saveBrain(b);
}

export function recordPlay(song, { fromSearch = false, fromAutoplay = false } = {}) {
  if (!song?.id) return loadBrain();
  const b = loadBrain();
  const slot = getSlot();
  const artist = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim();
  const existing = b.songs[song.id];
  const lastAt = b.recentPlayedAt?.[song.id] || 0;
  const isReplay = !fromAutoplay && lastAt > 0 && Date.now() - lastAt < REPLAY_WINDOW_MS;

  const longPts = fromAutoplay ? 0.3 : (isReplay ? 4.5 : 0) + (fromSearch ? 1.5 : 0) + 0.6;
  const cleanSong = { ...song, image: resolveSongArtwork(song, true) || song.image || '' };

  b.songs[song.id] = {
    song: cleanSong,
    plays: (existing?.plays || 0) + 1,
    score: (existing ? decayed(existing) : 0) + longPts,
    updated: Date.now(),
  };
  b.recentPlayedAt[song.id] = Date.now();
  if (isReplay) b.signalVersion += 1;

  addPts(b.artists, artist, longPts);
  addPts(b.sessionArtists, artist, fromAutoplay ? 0.4 : 1.8, SESSION_HALF_LIFE_MS);
  if (song.album && !isCompilationAlbum(song.album)) addPts(b.albums, song.album, longPts * 0.5);
  addPts(b.languages, song.language, longPts * 0.65);
  addPts(b.slots, `${slot}:${artist}`, longPts * 0.8);

  const canon = songIdentityKey(cleanSong);
  b.recent = [cleanSong, ...b.recent.filter((s) => s.id !== cleanSong.id && songIdentityKey(s) !== canon)].slice(0, 40);
  saveBrain(b);
  return b;
}

export function recordInteraction(song, listenedSec, totalSec) {
  if (!song?.id || !totalSec) return loadBrain();
  const b = loadBrain();
  const slot = getSlot();
  const ratio = listenedSec / totalSec;
  const artist = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim();
  let pts = 0;

  if (ratio >= 0.78) {
    pts = 3.8;
    b.signalVersion += 1;
  } else if (listenedSec > 2 && listenedSec < 22 && ratio < 0.3) {
    const skips = (b.skipCounts?.[song.id] || 0) + 1;
    b.skipCounts[song.id] = skips;
    pts = -2.4 * Math.min(2.5, 1 + (skips - 1) * 0.5);
    b.skippedIds[song.id] = Date.now();
    b.skippedSlots[`${slot}:${song.id}`] = Date.now();
    addPts(b.slots, `${slot}:${artist}`, -4.0);
  }

  if (pts !== 0) {
    if (b.songs[song.id]) {
      b.songs[song.id].score = decayed(b.songs[song.id]) + pts;
      b.songs[song.id].updated = Date.now();
    }
    addPts(b.artists, artist, pts);
    const cls = classifySongVibe(song, b);
    if (cls.primary) addPts(b.moods, cls.primary, pts * 0.5);
  }
  saveBrain(b);
  return b;
}

export function toggleLikeSong(song) {
  const b = loadBrain();
  const artist = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim();
  if (b.liked[song.id]) {
    delete b.liked[song.id];
    addPts(b.artists, artist, -2.5);
  } else {
    const cleanSong = { ...song, image: resolveSongArtwork(song, true) || song.image || '' };
    b.liked[song.id] = { song: cleanSong, addedAt: Date.now() };
    delete b.disliked[song.id];
    addPts(b.artists, artist, 7.0);
    addPts(b.languages, song.language, 3.5);
    const cls = classifySongVibe(song, b);
    if (cls.primary) addPts(b.moods, cls.primary, 4.0);
    b.signalVersion += 2;
  }
  saveBrain(b);
  return b;
}

export function addToPlaylist(playlistName, song) {
  const name = String(playlistName || '').trim();
  if (!name || !song?.id) return loadBrain();
  const b = loadBrain();
  let pl = b.playlists.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (!pl) {
    pl = { id: String(Date.now()), name, songs: [] };
    b.playlists.push(pl);
  }
  const cleanSong = { ...song, image: resolveSongArtwork(song, true) || song.image || '' };
  if (!pl.songs.some((s) => s.id === song.id)) {
    pl.songs.push(cleanSong);
    const artist = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim();
    addPts(b.artists, artist, 5.5);
    addPts(b.languages, song.language, 2.5);
    b.signalVersion += 1;
  }
  saveBrain(b);
  return b;
}

export function makeTasteScorer(b = loadBrain()) {
  const slot = getSlot();
  return (song) => {
    if (!song) return 0;
    if (b.disliked?.[song.id]) return -250;
    if (b.skippedSlots?.[`${slot}:${song.id}`] && Date.now() - b.skippedSlots[`${slot}:${song.id}`] < 12 * 3600 * 1000) return -160;
    if (b.skippedIds?.[song.id] && Date.now() - b.skippedIds[song.id] < 4 * 3600 * 1000) return -85;
    const artist = (song.primaryArtists?.[0] || song.artist?.split(',')[0] || '').trim().toLowerCase();
    const longArtist = decayed(b.artists?.[artist], LONG_HALF_LIFE_MS) * 2.1;
    const shortArtist = decayed(b.sessionArtists?.[artist], SESSION_HALF_LIFE_MS) * 0.55;
    const langPts = decayed(b.languages?.[song.language?.toLowerCase()], LONG_HALF_LIFE_MS) * 1.4;
    const slotPts = decayed(b.slots?.[`${slot}:${artist}`], LONG_HALF_LIFE_MS) * 0.85;
    const likedBonus = b.liked?.[song.id] ? 6 : 0;
    return longArtist + shortArtist + langPts + slotPts + likedBonus;
  };
}

export function rankPersonalizedFeed(candidates = [], { vibe = 'All vibes', b = loadBrain(), limit = 12 } = {}) {
  const scorer = makeTasteScorer(b);
  const now = Date.now();
  const seenCanon = new Set();
  const scored = [];

  for (const s of candidates) {
    if (!s?.id || !s.streamUrl) continue;
    if (isCompilationAlbum(s.album) || isUnofficialTrack(s)) continue;
    if (vibe !== 'All vibes' && !matchesVibeStrict(s, vibe, b, 0.58)) continue;
    const canon = songIdentityKey(s);
    if (seenCanon.has(canon)) continue;
    seenCanon.add(canon);

    const lastPlayed = b.recentPlayedAt?.[s.id] || 0;
    const hoursAgo = lastPlayed ? (now - lastPlayed) / 3600000 : 999;
    const cooldown = hoursAgo < 4 ? -38 : hoursAgo < 14 ? -16 : 0;
    const cls = classifySongVibe(s, b);
    const vibeBonus = vibe !== 'All vibes' ? (cls.scores[vibe] || 0) * 35 : 0;
    const score = scorer(s) + cooldown + vibeBonus + (s.hasVerifiedLabel ? 5 : 0);
    scored.push({ song: { ...s, image: resolveSongArtwork(s, true) }, score });
  }

  scored.sort((a, c) => c.score - a.score);
  const artistCount = new Map();
  const albumCount = new Map();
  const out = [];
  for (const item of scored) {
    if (out.length >= limit) break;
    const art = (item.song.primaryArtists?.[0] || item.song.artist || '').toLowerCase();
    const alb = (item.song.album || '').toLowerCase();
    if ((artistCount.get(art) || 0) >= 2) continue;
    if (alb && (albumCount.get(alb) || 0) >= 2) continue;
    artistCount.set(art, (artistCount.get(art) || 0) + 1);
    if (alb) albumCount.set(alb, (albumCount.get(alb) || 0) + 1);
    out.push(item.song);
  }
  return out;
}

// Block 3: Complete Batch Generator (aims for 8-10 unique strict-vibe tracks, replaces prior auto batch)
export function curateVibeBatch({
  candidates = [],
  activeVibe = 'All vibes',
  currentTrack = null,
  preservedQueue = [],
  recentRecommendedIds = [],
  b = loadBrain(),
  targetCount = 10,
}) {
  const scorer = makeTasteScorer(b);
  const excludedIds = new Set();
  const excludedCanons = new Set();
  const recentRecSet = new Set(recentRecommendedIds);

  if (currentTrack) {
    excludedIds.add(currentTrack.id);
    excludedCanons.add(songIdentityKey(currentTrack));
  }
  for (const q of preservedQueue) {
    excludedIds.add(q.id);
    excludedCanons.add(songIdentityKey(q));
  }

  const scored = [];
  const seenCanon = new Set();

  for (const raw of candidates) {
    if (!raw?.id || !raw.streamUrl) continue;
    if (excludedIds.has(raw.id)) continue;
    const canon = songIdentityKey(raw);
    if (!canon || excludedCanons.has(canon) || seenCanon.has(canon)) continue;
    if (isCompilationAlbum(raw.album) || isUnofficialTrack(raw)) continue;

    // Strict active vibe gate — NEVER weaken filtering just to hit targetCount
    if (activeVibe !== 'All vibes' && !matchesVibeStrict(raw, activeVibe, b, 0.58)) {
      continue;
    }

    seenCanon.add(canon);
    const cls = classifySongVibe(raw, b);
    const vibeScore = activeVibe !== 'All vibes' ? (cls.scores[activeVibe] || 0) * 62 : 20;
    const tasteScore = Math.max(-35, Math.min(35, scorer(raw) * 0.45));
    const popScore = Math.min(14, Math.log10((Number(raw.playCount) || 0) + 1) * 2);
    // Strongly deprioritize recently recommended tracks so consecutive batches stay fresh
    const recentRecPenalty = recentRecSet.has(raw.id) ? -48 : 0;
    const recentPlayPenalty = (b.recent || []).slice(0, 10).some((r) => r.id === raw.id) ? -20 : 0;

    let reason = activeVibe !== 'All vibes' ? `${activeVibe} vibe` : 'Curated for you';
    if (activeVibe === 'All vibes' && currentTrack?.albumId && raw.albumId === currentTrack.albumId) {
      reason = 'From the same album';
    } else if (activeVibe === 'All vibes' && currentTrack?.primaryArtists?.[0] &&
      (raw.primaryArtists || []).includes(currentTrack.primaryArtists[0])) {
      reason = `More from ${currentTrack.primaryArtists[0]}`;
    }

    scored.push({
      song: { ...raw, image: resolveSongArtwork(raw, true), _queueReason: reason, _source: 'auto' },
      fresh: !recentRecSet.has(raw.id),
      total: vibeScore + tasteScore + popScore + recentRecPenalty + recentPlayPenalty,
    });
  }

  scored.sort((a, c) => c.total - a.total);

  // Pick fresh unseen tracks first with artist (max 2) and album (max 1) diversity
  const artistCap = new Map();
  const albumCap = new Map();
  const out = [];

  for (const passFreshOnly of [true, false]) {
    for (const item of scored) {
      if (out.length >= targetCount) break;
      if (passFreshOnly && !item.fresh) continue;
      if (!passFreshOnly && item.fresh) continue;
      const art = (item.song.primaryArtists?.[0] || item.song.artist || '').toLowerCase();
      const alb = (item.song.album || '').toLowerCase();
      if ((artistCap.get(art) || 0) >= 2) continue;
      if (alb && (albumCap.get(alb) || 0) >= 1) continue;
      artistCap.set(art, (artistCap.get(art) || 0) + 1);
      if (alb) albumCap.set(alb, (albumCap.get(alb) || 0) + 1);
      out.push(item.song);
    }
    if (out.length >= 8) break;
  }

  return out;
}

export function getTasteSummary(b = loadBrain()) {
  const rankedArtists = Object.entries(b.artists || {})
    .filter(([, v]) => decayed(v) > 1.5)
    .map(([k, v]) => [k, decayed(v)])
    .sort((a, c) => c[1] - a[1]);

  const likedSongs = Object.values(b.liked || {})
    .sort((a, c) => (c.addedAt || 0) - (a.addedAt || 0))
    .map((x) => ({ ...x.song, image: resolveSongArtwork(x.song, true) }));

  const recentSongs = (b.recent || [])
    .filter((s) => !b.disliked?.[s.id])
    .map((s) => ({ ...s, image: resolveSongArtwork(s, true) }));

  const playlists = (b.playlists || []).map((pl) => ({
    ...pl,
    songs: (pl.songs || []).map((s) => ({ ...s, image: resolveSongArtwork(s, true) })),
  }));

  return {
    slotTitle: getSlotCopy().title,
    topArtists: rankedArtists.slice(0, 4).map(([name]) => name),
    topArtist: rankedArtists[0]?.[0] || b.prefs?.artists?.[0] || '',
    topLanguage: b.prefs?.languages?.[0] || 'hindi',
    hasProfileSignals:
      rankedArtists.length > 0 || likedSongs.length > 0 || recentSongs.length > 0 || Boolean(b.prefs?.artists?.length),
    likedSongs,
    recentSongs,
    playlists,
    signalVersion: b.signalVersion || 0,
  };
}
export function removeRecentSong(songId) {
  if (!songId) return loadBrain();
  const b = loadBrain();
  b.recent = (b.recent || []).filter((s) => s.id !== songId);
  saveBrain(b);
  return b;
}