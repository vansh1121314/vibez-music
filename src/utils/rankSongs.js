import {
  isCompilationAlbum,
  isUnofficialTrack,
  songIdentityKey,
  registerVerifiedSong,
  resolveSongArtwork,
} from './artwork.js';

const VERSION = /\b(lo-?fi|slowed|reverb|remix|mashup|cover|karaoke|instrumental|8d|sped up|reprise|unplugged|ringtone|status)\b/i;

export const cleanText = (s = '') =>
  String(s)
    .toLowerCase()
    .replace(/&quot;/g, '"')
    .replace(/[(\[]\s*from\s[^)\]]*[)\]]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();

const getArtists = (s) => {
  if (Array.isArray(s.primaryArtists) && s.primaryArtists.length) {
    return s.primaryArtists.map((a) => cleanText(a));
  }
  return String(s.artist || '')
    .split(',')
    .map((a) => cleanText(a))
    .filter(Boolean);
};

const sameSong = (a, b) => {
  if (!a || !b) return false;
  if (a.id && b.id && a.id === b.id) return true;
  if (songIdentityKey(a) === songIdentityKey(b)) return true;
  const durDiff = Math.abs((Number(a.duration) || 0) - (Number(b.duration) || 0));
  if (cleanText(a.title) !== cleanText(b.title) || durDiff > 6) return false;
  const artA = getArtists(a);
  const artB = getArtists(b);
  return artA.some((x) => artB.includes(x));
};

function originalityAndPopularity(s) {
  const title = s.title || '';
  const movie = title.match(/from\s+["“']([^"”']+)/i)?.[1];
  const album = cleanText(s.album || '');
  const titleClean = cleanText(title);
  let score = 0;

  if (movie && album.startsWith(cleanText(movie))) score += 50;
  if (album && album === titleClean) score += 28;
  if (s.hasVerifiedLabel) score += 14;

  // Strongly penalize compilation albums and unofficial copies so official covers win
  if (isCompilationAlbum(s.album)) score -= 90;
  else if (album) score += 22;

  if (VERSION.test(title) || isUnofficialTrack(s)) score -= 45;

  const plays = Number(s.playCount) || 0;
  if (plays > 0) {
    score += Math.log10(plays + 1) * 8;
  }
  return score;
}

function stableTieBreak(a, b) {
  const playDiff = (Number(b.playCount) || 0) - (Number(a.playCount) || 0);
  if (playDiff !== 0) return playDiff;
  const tDiff = String(a.title || '').localeCompare(String(b.title || ''));
  if (tDiff !== 0) return tDiff;
  return String(a.id || '').localeCompare(String(b.id || ''));
}

export function rankSongs(songs = [], query = '', taste = () => 0) {
  const groups = [];
  for (const song of songs) {
    if (!song?.title || !song?.streamUrl) continue;
    const g = groups.find((grp) => sameSong(grp[0], song));
    g ? g.push(song) : groups.push([song]);
  }

  const deduped = groups.map((g) => {
    const winner = [...g].sort((a, b) => {
      const diff = originalityAndPopularity(b) - originalityAndPopularity(a);
      return diff !== 0 ? diff : stableTieBreak(a, b);
    })[0];
    registerVerifiedSong(winner);
    return { ...winner, image: resolveSongArtwork(winner, true) };
  });

  const q = cleanText(query);
  const scored = deduped.map((s) => {
    let n = originalityAndPopularity(s) + (taste(s) || 0);
    const titleClean = cleanText(s.title);
    const albumClean = cleanText(s.album || '');
    const artistClean = getArtists(s).join(' ');

    if (q) {
      if (titleClean === q) n += 55;
      else if (titleClean.startsWith(q)) n += 32;
      else if (titleClean.includes(q)) n += 22;

      if (albumClean === q) n += 38;
      else if (albumClean.includes(q)) n += 18;

      if (artistClean.includes(q)) n += 24;

      if (VERSION.test(s.title) && !VERSION.test(query)) n -= 42;
    }

    return { song: s, score: n };
  });

  scored.sort((a, b) => {
    const diff = b.score - a.score;
    return Math.abs(diff) > 0.001 ? diff : stableTieBreak(a.song, b.song);
  });

  return scored.map((x) => x.song);
}

export function enforceDiversity(songs = [], maxInRow = 2) {
  const pool = [...songs];
  const out = [];
  while (pool.length) {
    const last = out.slice(-maxInRow);
    const sameArtist = (s) =>
      last.length === maxInRow &&
      last.every((x) => cleanText(x.artist?.split(',')[0]) === cleanText(s.artist?.split(',')[0]));
    const sameAlbum = (s) =>
      last.length === maxInRow &&
      last.every((x) => x.album && cleanText(x.album) === cleanText(s.album));

    const idx = pool.findIndex((s) => !sameArtist(s) && !sameAlbum(s));
    out.push(pool.splice(idx >= 0 ? idx : 0, 1)[0]);
  }
  return out;
}

export function dedupeOnePerAlbum(songs = []) {
  const seenSong = new Set();
  const seenAlbum = new Set();
  const out = [];
  for (const s of songs) {
    if (!s?.id || seenSong.has(s.id)) continue;
    const albKey = cleanText(s.album || '') || String(s.albumId || s.id);
    if (seenAlbum.has(albKey)) continue;
    seenSong.add(s.id);
    seenAlbum.add(albKey);
    out.push(s);
  }
  return out;
}