const STORAGE_KEY = 'vibez_brain_v1';

const getSlot = () => {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 22) return 'evening';
  return 'night';
};

const defaultState = () => ({
  songs: {},      // id -> { song, plays, skips, completes, score, lastPlayed, slots: {} }
  artists: {},    // artist -> score
  genres: {},     // genre -> score
  liked: {},      // id -> song
  recent: []      // [song]
});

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

export function recordPlay(song, genre = '') {
  if (!song?.id) return loadBrain();
  const b = loadBrain();
  const slot = getSlot();
  const cur = b.songs[song.id] || { song, plays: 0, skips: 0, completes: 0, score: 0, slots: {} };
  cur.song = song;
  cur.plays += 1;
  cur.score += 2;
  cur.lastPlayed = Date.now();
  cur.slots[slot] = (cur.slots[slot] || 0) + 1;
  b.songs[song.id] = cur;

  const primaryArtist = (song.artist || '').split(',')[0].trim();
  if (primaryArtist) b.artists[primaryArtist] = (b.artists[primaryArtist] || 0) + 2;
  if (genre) b.genres[genre] = (b.genres[genre] || 0) + 2;

  b.recent = [song, ...b.recent.filter((s) => s.id !== song.id)].slice(0, 30);
  saveBrain(b);
  return b;
}

export function recordInteraction(song, listenedSec, totalSec) {
  if (!song?.id || !totalSec) return;
  const b = loadBrain();
  const cur = b.songs[song.id];
  if (!cur) return;
  const ratio = listenedSec / totalSec;
  const primaryArtist = (song.artist || '').split(',')[0].trim();

  if (ratio >= 0.6) {
    cur.completes += 1;
    cur.score += 4;
    if (primaryArtist) b.artists[primaryArtist] = (b.artists[primaryArtist] || 0) + 3;
  } else if (listenedSec > 2 && listenedSec < 20 && ratio < 0.25) {
    cur.skips += 1;
    cur.score = Math.max(-5, cur.score - 2);
    if (primaryArtist) b.artists[primaryArtist] = Math.max(0, (b.artists[primaryArtist] || 0) - 1);
  }
  saveBrain(b);
}

export function toggleLikeSong(song) {
  const b = loadBrain();
  if (b.liked[song.id]) {
    delete b.liked[song.id];
  } else {
    b.liked[song.id] = song;
    if (b.songs[song.id]) b.songs[song.id].score += 5;
    const primaryArtist = (song.artist || '').split(',')[0].trim();
    if (primaryArtist) b.artists[primaryArtist] = (b.artists[primaryArtist] || 0) + 5;
  }
  saveBrain(b);
  return b;
}

export function getSmartProfile(b = loadBrain()) {
  const slot = getSlot();
  const entries = Object.values(b.songs);
  const ranked = [...entries].sort((a, c) => {
    const slotBoostA = (a.slots?.[slot] || 0) * 3;
    const slotBoostC = (c.slots?.[slot] || 0) * 3;
    return (c.score + slotBoostC) - (a.score + slotBoostA);
  });

  const topArtist = Object.entries(b.artists).sort((a, c) => c[1] - a[1])[0]?.[0] || '';
  const topGenre = Object.entries(b.genres).sort((a, c) => c[1] - a[1])[0]?.[0] || '';
  const slotLabel =
    slot === 'morning' ? 'Morning Boost' :
    slot === 'afternoon' ? 'Afternoon Flow' :
    slot === 'evening' ? 'Evening Unwind' : 'Late Night Vibes';

  return {
    slotLabel,
    topArtist,
    topGenre,
    recommendedSongs: ranked.slice(0, 12).map((e) => e.song),
    likedSongs: Object.values(b.liked),
    recentSongs: b.recent || []
  };
}
