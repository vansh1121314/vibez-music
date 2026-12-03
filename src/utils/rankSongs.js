const VERSION = /\b(lo-?fi|slowed|reverb|remix|mashup|cover|karaoke|instrumental|8d|sped up|reprise|unplugged)\b/i;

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
  const durDiff = Math.abs((Number(a.duration) || 0) - (Number(b.duration) || 0));
  if (cleanText(a.title) !== cleanText(b.title) || durDiff > 3) return false;
  const artA = getArtists(a);
  const artB = getArtists(b);
  return artA.some((x) => artB.includes(x));
};

function originality(s) {
  const title = s.title || '';
  const movie = title.match(/from\s+["“']([^"”']+)/i)?.[1];
  const album = cleanText(s.album || '');
  let score = 0;
  if (movie && album.startsWith(cleanText(movie))) score += 50;
  if (album && album === cleanText(title)) score += 30;
  if (/\b(hits|best|collection|top \d+|love songs|mashup)\b/.test(album)) score -= 30;
  return score + Math.log10((Number(s.playCount) || 0) + 1) * 5;
}

export function rankSongs(songs = [], query = '', taste = () => 0) {
  const groups = [];
  for (const song of songs) {
    if (!song?.title) continue;
    const g = groups.find((grp) => sameSong(grp[0], song));
    g ? g.push(song) : groups.push([song]);
  }
  const q = cleanText(query);
  const score = (s) => {
    let n = originality(s) + taste(s);
    if (q && cleanText(s.title) === q) n += 60;
    else if (q && cleanText(`${s.title} ${s.album || ''}`).includes(q)) n += 25;
    if (VERSION.test(s.title) && !VERSION.test(query)) n -= 40;
    return n;
  };
  return groups
    .map((g) => g.sort((a, b) => originality(b) - originality(a))[0])
    .sort((a, b) => score(b) - score(a));
}

export function enforceDiversity(songs = [], maxInRow = 2) {
  const pool = [...songs];
  const out = [];
  while (pool.length) {
    const lastTwo = out.slice(-maxInRow);
    const sameArtist = (s) =>
      lastTwo.length === maxInRow &&
      lastTwo.every((x) => cleanText(x.artist?.split(',')[0]) === cleanText(s.artist?.split(',')[0]));
    const sameAlbum = (s) =>
      lastTwo.length === maxInRow &&
      lastTwo.every((x) => x.album && cleanText(x.album) === cleanText(s.album));

    const idx = pool.findIndex((s) => !sameArtist(s) && !sameAlbum(s));
    out.push(pool.splice(idx >= 0 ? idx : 0, 1)[0]);
  }
  return out;
}
