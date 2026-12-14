import { apiMusic } from '../api.js';
import { rankSongs, cleanText } from './rankSongs.js';
import {
  isCompilationAlbum,
  isUnofficialTrack,
  songIdentityKey,
  sanitizeFeedArtwork,
} from './artwork.js';

const TRAILING_INTENT_RE =
  /\s+\b(all songs|top songs|best songs|new songs|hit songs|latest songs|full album|songs|tracks|music|hits|album|albums|playlist)\b$/i;
const LEADING_INTENT_RE = /^\b(songs by|music by|tracks by|album)\s+/i;

const words = (s = '') =>
  String(s).toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, ' ').split(/\s+/).filter(Boolean);

const peopleNames = (s) =>
  [
    ...(s.primaryArtists || []),
    ...(s.allArtists || []),
    s.musicDirector || '',
    ...String(s.artist || '').split(','),
  ].map((x) => cleanText(x)).filter(Boolean);

export function parseSearchIntent(rawQuery = '') {
  const raw = String(rawQuery || '').trim();
  const wantsAlbum = /\b(album|albums|ost|soundtrack)\b$/i.test(raw) || /^album\s+/i.test(raw);
  const wantsArtistSongs =
    /\s+\b(all songs|top songs|best songs|new songs|hit songs|latest songs|songs|tracks|hits|music)\b$/i.test(raw) ||
    /^(songs|music|tracks)\s+by\s+/i.test(raw);
  const wantsRemix = /\b(remix|lofi|lo-fi|slowed|reverb|mashup|cover|unplugged|live)\b/i.test(raw);

  const stripped = raw
    .replace(LEADING_INTENT_RE, '')
    .replace(TRAILING_INTENT_RE, '')
    .replace(/\s+/g, ' ')
    .trim();

  const subject = stripped.length >= 2 ? stripped : raw;
  let intent = 'general';
  if (wantsAlbum) intent = 'album';
  else if (wantsArtistSongs) intent = 'artist';

  return { raw, subject, intent, wantsRemix };
}

const matchesArtistName = (subject, artistName) => {
  const q = words(subject);
  const n = words(artistName);
  if (!q.length || !n.length) return false;
  const qJoin = q.join('');
  const nJoin = n.join('');
  if (qJoin === nJoin) return true;
  return qJoin.length >= nJoin.length * 0.58 && q.every((w) => n.some((x) => x.startsWith(w)));
};

const songCreditedTo = (song, artistNameClean, artistId = '') => {
  if (artistId && (song.artistIds || []).includes(String(artistId))) return true;
  const names = peopleNames(song);
  return names.some((n) => n === artistNameClean || n.includes(artistNameClean));
};

export async function searchMusic(rawQuery, taste = () => 0, { signal } = {}) {
  const { raw, subject, intent, wantsRemix } = parseSearchIntent(rawQuery);
  if (!raw) {
    return {
      intent: 'general', subject: '', artist: null, artists: [],
      primaryHeading: '', primarySongs: [], relatedHeading: '', relatedSongs: [], albums: [],
    };
  }

  const subjectClean = cleanText(subject);
  const [artistRes, albumRes, subjectSongsRes, rawSongsRes] = await Promise.all([
    apiMusic('searchArtists', { q: subject, n: 6 }, { signal }).catch(() => ({ artists: [] })),
    apiMusic('searchAlbums', { q: subject, n: 8 }, { signal }).catch(() => ({ albums: [] })),
    apiMusic('search', { q: subject, n: 40 }, { signal }).catch(() => ({ songs: [] })),
    subject.toLowerCase() !== raw.toLowerCase()
      ? apiMusic('search', { q: raw, n: 24 }, { signal }).catch(() => ({ songs: [] }))
      : Promise.resolve({ songs: [] }),
  ]);

  const combinedRaw = sanitizeFeedArtwork([
    ...(subjectSongsRes?.songs || []),
    ...(rawSongsRes?.songs || []),
  ]).filter((s) => wantsRemix || !isUnofficialTrack(s));

  const artistsList = (artistRes?.artists || []).map((a) => ({ ...a, _kind: 'artist' }));
  let matchedArtist = artistsList.find((a) => matchesArtistName(subject, a.name)) || null;

  let artistCatalog = [];
  if (matchedArtist) {
    try {
      const aRes = await apiMusic('artistSongs', { artistId: matchedArtist.id }, { signal });
      const aClean = cleanText(matchedArtist.name);
      const valid = (aRes?.songs || []).filter((s) => {
        if (!wantsRemix && isUnofficialTrack(s)) return false;
        return songCreditedTo(s, aClean, matchedArtist.id);
      });
      if (valid.length) {
        matchedArtist = { ...matchedArtist, image: aRes.artistImage || matchedArtist.image };
        artistCatalog = rankSongs(valid, '', taste);
      }
    } catch {}
  }

  const artistNameTarget = matchedArtist ? cleanText(matchedArtist.name) : subjectClean;
  const creditedSongs = combinedRaw.filter((s) => songCreditedTo(s, artistNameTarget, matchedArtist?.id || ''));

  const titleMatches = combinedRaw.filter((s) => {
    const ttl = cleanText(s.title);
    const alb = cleanText(s.album);
    return (
      ttl === subjectClean ||
      ttl.startsWith(subjectClean) ||
      ttl.includes(subjectClean) ||
      (alb && !isCompilationAlbum(s.album) && (alb === subjectClean || alb.includes(subjectClean)))
    );
  });

  const isArtistIntent =
    intent === 'artist' ||
    (matchedArtist && (artistCatalog.length > 0 || creditedSongs.length >= 2) && titleMatches.length === 0) ||
    (!matchedArtist && creditedSongs.length >= 2 && titleMatches.length === 0);

  let primaryHeading = 'Top results';
  let primarySongs = [];
  let relatedHeading = 'More music you might like';
  let relatedSongs = [];

  if (isArtistIntent) {
    const labelName = matchedArtist?.name || subject;
    primaryHeading = `Songs by ${labelName}`;
    primarySongs = rankSongs([...artistCatalog, ...creditedSongs], subject, taste);
    const pIds = new Set(primarySongs.map((s) => s.id));
    const pCanons = new Set(primarySongs.map((s) => songIdentityKey(s)));
    relatedSongs = rankSongs(
      combinedRaw.filter((s) => !pIds.has(s.id) && !pCanons.has(songIdentityKey(s))),
      subject,
      taste
    );
  } else if (titleMatches.length > 0) {
    primaryHeading = intent === 'album' ? 'Tracks from matching albums' : 'Top matches';
    primarySongs = rankSongs(titleMatches, subject, taste);
    const pIds = new Set(primarySongs.map((s) => s.id));
    const pCanons = new Set(primarySongs.map((s) => songIdentityKey(s)));
    relatedSongs = rankSongs(
      [...artistCatalog, ...combinedRaw].filter((s) => !pIds.has(s.id) && !pCanons.has(songIdentityKey(s))),
      subject,
      taste
    );
  } else {
    primaryHeading = matchedArtist ? `Songs by ${matchedArtist.name}` : 'Similar matches';
    primarySongs = rankSongs([...artistCatalog, ...combinedRaw], subject, taste);
  }

  const albums = [...(albumRes?.albums || [])].filter((a) => !isCompilationAlbum(a.title));
  if (albums.length < 4) {
    const seen = new Set(albums.map((a) => cleanText(a.title)));
    [...primarySongs, ...relatedSongs].forEach((s) => {
      if (!s.albumId || isCompilationAlbum(s.album)) return;
      const k = cleanText(s.album);
      if (k && !seen.has(k)) {
        seen.add(k);
        albums.push({ id: s.albumId, title: s.album, artist: s.artist, year: s.year, image: s.image });
      }
    });
  }

  return {
    intent: isArtistIntent ? 'artist' : intent,
    subject,
    artist: matchedArtist,
    artists: artistsList.slice(0, 6),
    primaryHeading,
    primarySongs: primarySongs.slice(0, 18),
    relatedHeading: relatedSongs.length ? relatedHeading : '',
    relatedSongs: relatedSongs.slice(0, 10),
    albums: albums.slice(0, 8),
  };
}