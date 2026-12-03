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
  'karaoke track',
];

const UNOFFICIAL = /\b(mashup|lo-?fi|slowed|reverb|remix|cover|karaoke|8d|sped up|ringtone|status)\b/i;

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

const isJunk = (s) => peopleNames(s).some((name) => JUNK_ARTISTS.includes(name));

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

export async function searchMusic(query, taste = () => 0, { signal } = {}) {
  const q = String(query || '').trim();
  if (!q) {
    return {
      artist: null,
      artists: [],
      originalSongs: [],
      artistSongs: [],
      mixedSongs: [],
      albums: [],
      officialPlaylists: [],
      fanPlaylists: [],
      hasOriginal: true,
    };
  }

  const qClean = cleanText(q);

  const [artistRes, albumRes, songRes, playlistRes] = await Promise.all([
    apiMusic('searchArtists', { q, n: 6 }, { signal }).catch(() => ({ artists: [] })),
    apiMusic('searchAlbums', { q, n: 8 }, { signal }).catch(() => ({ albums: [] })),
    apiMusic('search', { q, n: 40 }, { signal }).catch(() => ({ songs: [] })),
    apiMusic('searchPlaylists', { q, n: 10 }, { signal }).catch(() => ({ playlists: [] })),
  ]);

  const rawSongs = (songRes?.songs || []).filter((s) => !isJunk(s));
  const albums = (albumRes?.albums || []).filter((a) => !UNOFFICIAL.test(a.title));
  const allPlaylists = playlistRes?.playlists || [];
  const officialPlaylists = allPlaylists.filter((p) => p.isOfficial);
  const fanPlaylists = allPlaylists.filter((p) => !p.isOfficial);

  // 1. Official original movie/album/title songs
  const originalSongs = rankSongs(
    rawSongs.filter((s) => {
      if (UNOFFICIAL.test(s.title) && !UNOFFICIAL.test(q)) return false;
      const alb = cleanText(s.album);
      const ttl = cleanText(s.title);
      return ttl === qClean || ttl.includes(qClean) || (alb && (alb === qClean || alb.includes(qClean)));
    }),
    q,
    taste
  );

  // 2. Verified artist lookup + top songs by artist ID
  const artistsList = artistRes?.artists || [];
  let matchedArtist = artistsList.find((a) => isArtistQuery(q, a.name)) || null;
  let artistSongs = [];
  if (matchedArtist) {
    try {
      const res = await apiMusic('artistSongs', { artistId: matchedArtist.id }, { signal });
      const artistNameLow = matchedArtist.name.toLowerCase();
      const filtered = (res?.songs || []).filter((s) => {
        if (isJunk(s)) return false;
        if (UNOFFICIAL.test(`${s.title} ${s.album || ''}`)) return false;
        return (s.artistIds || []).includes(String(matchedArtist.id)) || peopleNames(s).includes(artistNameLow);
      });
      if (filtered.length) {
        matchedArtist = { ...matchedArtist, image: res.artistImage || matchedArtist.image };
        artistSongs = rankSongs(filtered, '', taste);
      }
    } catch {}
  }

  const hasOriginal = originalSongs.length > 0 || artistSongs.length > 0;
  const mixedSongs = hasOriginal ? [] : rankSongs(rawSongs, q, taste);

  // Merge albums from filtered songs if album endpoint returned few matches
  const mergedAlbums = [...albums];
  if (mergedAlbums.length < 4) {
    const seen = new Set(mergedAlbums.map((a) => cleanText(a.title)));
    [...originalSongs, ...artistSongs, ...mixedSongs].forEach((s) => {
      const k = cleanText(s.album);
      if (k && !seen.has(k)) {
        seen.add(k);
        mergedAlbums.push({ id: s.albumId, title: s.album, artist: s.artist, year: s.year, image: s.image });
      }
    });
  }

  return {
    artist: matchedArtist,
    artists: artistsList.slice(0, 6),
    originalSongs,
    artistSongs,
    mixedSongs,
    albums: mergedAlbums.slice(0, 8),
    officialPlaylists: officialPlaylists.slice(0, 6),
    fanPlaylists: fanPlaylists.slice(0, 8),
    hasOriginal,
  };
}
