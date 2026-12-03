import { apiMusic } from '../api.js';
import { rankSongs, cleanText } from './rankSongs.js';

const JUNK_ARTISTS = [
  'calming cadence',
  'ambient aura',
  'dreamy dynamics',
  'lofi fruits',
  'soothing sounds',
  'relaxing beats',
  'chillhop vibes',
];

const REMIXES = /\b(mashup|lo-?fi|slowed|reverb|remix|cover|karaoke|8d|sped up)\b/i;

const words = (s = '') =>
  String(s)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

const peopleNames = (s) => [
  ...(s.primaryArtists || []),
  ...(s.allArtists || []),
  ...String(s.artist || '').split(','),
].map((x) => x.trim().toLowerCase()).filter(Boolean);

const isJunk = (s) =>
  peopleNames(s).some((name) => JUNK_ARTISTS.includes(name));

const isArtistQuery = (query, name) => {
  const q = words(query);
  const n = words(name);
  return (
    q.length > 0 &&
    n.length > 0 &&
    q.join('').length >= n.join('').length * 0.6 &&
    q.every((w) => n.some((x) => x.startsWith(w)))
  );
};

export async function searchMusic(query, taste = () => 0) {
  const q = String(query || '').trim();
  if (!q) {
    return { artist: null, originalSongs: [], artistSongs: [], mixedSongs: [], albums: [], fanPlaylists: [], hasOriginal: true };
  }

  const qClean = cleanText(q);

  const [artistRes, albumRes, songRes, playlistRes] = await Promise.all([
    apiMusic('searchArtists', { q, n: 5 }).catch(() => ({ artists: [] })),
    apiMusic('searchAlbums', { q, n: 8 }).catch(() => ({ albums: [] })),
    apiMusic('search', { q, n: 40 }).catch(() => ({ songs: [] })),
    apiMusic('searchPlaylists', { q, n: 8 }).catch(() => ({ playlists: [] })),
  ]);

  const rawSongs = (songRes?.songs || []).filter((s) => !isJunk(s));
  const albums = (albumRes?.albums || []).filter((a) => !REMIXES.test(a.title));
  const fanPlaylists = playlistRes?.playlists || [];

  // 1. Original movie/album songs matching query
  const originalMovieSongs = rankSongs(
    rawSongs.filter((s) => {
      if (REMIXES.test(s.title) && !REMIXES.test(q)) return false;
      const alb = cleanText(s.album);
      const ttl = cleanText(s.title);
      return (alb && (alb === qClean || alb.includes(qClean))) || ttl === qClean || ttl.includes(qClean);
    }),
    q,
    taste
  );

  // 2. Original artist lookup & songs by artist ID
  let matchedArtist = (artistRes?.artists || []).find((a) => isArtistQuery(q, a.name)) || null;
  let originalArtistSongs = [];
  if (matchedArtist) {
    try {
      const res = await apiMusic('artistSongs', { artistId: matchedArtist.id });
      const artistNameLow = matchedArtist.name.toLowerCase();
      const filtered = (res?.songs || []).filter((s) => {
        if (isJunk(s)) return false;
        if (REMIXES.test(`${s.title} ${s.album || ''}`)) return false;
        return (s.artistIds || []).includes(String(matchedArtist.id)) || peopleNames(s).includes(artistNameLow);
      });
      if (filtered.length) {
        matchedArtist = { ...matchedArtist, image: res.artistImage || matchedArtist.image };
        originalArtistSongs = rankSongs(filtered, '', taste);
      }
    } catch {}
  }

  const hasOriginal = originalMovieSongs.length > 0 || originalArtistSongs.length > 0;
  const mixedSongs = hasOriginal ? [] : rankSongs(rawSongs, q, taste);

  // Deduplicate albums against filtered songs when album search is thin
  const mergedAlbums = [...albums];
  if (mergedAlbums.length < 4) {
    const seen = new Set(mergedAlbums.map((a) => cleanText(a.title)));
    [...originalMovieSongs, ...originalArtistSongs, ...mixedSongs].forEach((s) => {
      const k = cleanText(s.album);
      if (k && !seen.has(k)) {
        seen.add(k);
        mergedAlbums.push({ id: s.albumId, title: s.album, artist: s.artist, year: s.year, image: s.image });
      }
    });
  }

  return {
    artist: matchedArtist,
    originalSongs: originalMovieSongs,
    artistSongs: originalArtistSongs,
    mixedSongs,
    albums: mergedAlbums.slice(0, 8),
    fanPlaylists: fanPlaylists.slice(0, 8),
    hasOriginal,
  };
}
