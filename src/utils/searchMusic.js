import { apiMusic } from '../api.js';
import { rankSongs } from './rankSongs.js';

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

// "arijit sing" matches "Arijit Singh"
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
  if (!q) return { artist: null, songs: [] };

  try {
    const found = await apiMusic('searchArtists', { q, n: 5 });
    const artist = (found?.artists || []).find((a) => isArtistQuery(q, a.name));

    if (artist) {
      const res = await apiMusic('artistSongs', { artistId: artist.id });
      const artistNameLow = artist.name.toLowerCase();
      const songs = (res?.songs || []).filter((s) => {
        if (isJunk(s)) return false;
        if (REMIXES.test(`${s.title} ${s.album || ''}`)) return false;
        const matchesId = (s.artistIds || []).includes(String(artist.id));
        const matchesName = peopleNames(s).some((p) => p === artistNameLow);
        return matchesId || matchesName;
      });

      if (songs.length) {
        return {
          artist: { ...artist, image: res.artistImage || artist.image },
          songs: rankSongs(songs, '', taste),
        };
      }
    }
  } catch {}

  const data = await apiMusic('search', { q, n: 40 });
  const songs = (data?.songs || []).filter((s) => !isJunk(s));
  return { artist: null, songs: rankSongs(songs, q, taste) };
}
