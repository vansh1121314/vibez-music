import { Capacitor } from '@capacitor/core';
import CryptoJS from 'crypto-js';
import {
  isCompilationAlbum,
  isUnofficialTrack,
  isValidArtworkUrl,
  formatArtUrl,
  registerVerifiedSong,
  sanitizeFeedArtwork,
  songIdentityKey,
} from './utils/artwork.js';

const DES_KEY = CryptoJS.enc.Utf8.parse('38346591');
const CACHE_TTL_MS = 5 * 60 * 1000;
const responseCache = new Map();
const collabCache = new Map();

export function clearApiCache() {
  responseCache.clear();
}

const clean = (s = '') =>
  String(s)
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#039;/g, "'")
    .trim();

function decryptUrl(enc) {
  if (!enc) return '';
  try {
    const dec = CryptoJS.DES.decrypt(
      { ciphertext: CryptoJS.enc.Base64.parse(enc) },
      DES_KEY,
      { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 }
    ).toString(CryptoJS.enc.Utf8);
    return dec.replace(/_(96|160)\.mp4/i, '_320.mp4').replace(/^http:/i, 'https:');
  } catch {
    return '';
  }
}

export function inferMood(title = '', album = '', genre = '') {
  const txt = `${title} ${album} ${genre}`.toLowerCase();
  if (/instrumental|piano|ambient|study|meditation|concentration|flute|cello|violin|focus/.test(txt)) return 'focus';
  if (/bhajan|aarti|shiv|ram|krishna|devotional|mantra|hanuman|chalisa|stuti/.test(txt)) return 'devotional';
  if (/ishq|pyar|love|dil|romant|tum|tere|sanam|mohabbat|jaan|rabba|humsafar|saiyaara|channa|raabta/.test(txt)) return 'romantic';
  if (/sad|dard|bewafa|tanha|rona|broken|alone|yaad|judai|alvida|tadap|aansu|khamosh/.test(txt)) return 'sad';
  if (/party|dance|club|dj|nach|beat|bass|hip hop|rap|bhangra|patiala|swag|makhna|daaru/.test(txt)) return 'party';
  if (/war|action|fighter|dhurandhar|workout|gym|power|animal|josh|zinda|aarambh|energy|hype/.test(txt)) return 'action';
  if (/lofi|lo-fi|chill|unplugged|acoustic|ghazal|sufi|rain|monsoon|night|peace|relax|slow/.test(txt)) return 'chill';
  return 'chill';
}

export function inferMoodFromLyrics(lyricsText = '', fallback = 'chill') {
  const txt = String(lyricsText || '').toLowerCase();
  if (txt.length < 40) return fallback;
  const scores = {
    romantic: (txt.match(/\b(ishq|pyar|love|dil|sanam|mohabbat|baahon|saath|heart|forever|kiss)\b/g) || []).length,
    sad: (txt.match(/\b(dard|aansu|tanha|judai|rona|yaad|toota|khoya|tears|alone|broken|pain|cry)\b/g) || []).length,
    party: (txt.match(/\b(nach|dj|party|club|beat|raat bhar|dance|floor|drink|night out)\b/g) || []).length,
    action: (txt.match(/\b(jeet|junoon|aag|toofan|josh|himmat|fight|fire|rise|power|king)\b/g) || []).length,
    devotional: (txt.match(/\b(rab|khuda|ram|shiv|krishna|prabhu|bhakti|dua|prayer|lord)\b/g) || []).length,
  };
  const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= 2 ? best[0] : fallback;
}

function extractRealDate(item) {
  const m = item?.more_info || {};
  for (const raw of [m.release_date, item?.release_date, m.album_release_date, item?.album_release_date]) {
    const s = String(raw || '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  }
  return '';
}

function mapSong(item) {
  const m = item?.more_info || {};
  const streamUrl = decryptUrl(m.encrypted_media_url || item?.encrypted_media_url);
  if (!streamUrl) return null;

  const primaryObjs = m.artistMap?.primary_artists || [];
  const allObjs = [...primaryObjs, ...(m.artistMap?.artists || []), ...(m.artistMap?.featured_artists || [])];
  const primaryArtists = primaryObjs.map((a) => clean(a.name)).filter(Boolean);
  const allArtists = Array.from(new Set(allObjs.map((a) => clean(a.name)).filter(Boolean)));
  const artistIds = Array.from(new Set(allObjs.map((a) => String(a.id || '')).filter(Boolean)));

  const artists = primaryArtists.join(', ') || clean(m.music || item.subtitle) || 'Unknown Artist';
  const title = clean(item.title || item.song);
  const album = clean(m.album || item.album || 'Single');
  const albumId = String(m.album_id || item.album_id || '');
  const label = clean(m.label || item.label || '');
  const musicDirector = clean(m.music || '');
  const rawImg = isValidArtworkUrl(item.image) ? formatArtUrl(item.image, true) : '';

  const song = {
    id: String(item.id),
    title,
    artist: clean(artists),
    primaryArtists: primaryArtists.length ? primaryArtists : [clean(artists).split(',')[0].trim()],
    allArtists: allArtists.length ? allArtists : [clean(artists).split(',')[0].trim()],
    musicDirector,
    artistIds,
    album,
    albumId,
    label,
    isCompilation: isCompilationAlbum(album),
    hasVerifiedLabel: Boolean(label && !/unknown|independent|none/i.test(label)),
    releaseDate: extractRealDate(item),
    year: String(item.year || m.year || ''),
    language: clean(item.language || m.language || '').toLowerCase(),
    playCount: Number(item.play_count || m.play_count || 0),
    duration: Number(m.duration || item.duration || 0),
    image: rawImg,
    mood: inferMood(title, album),
    streamUrl,
  };

  if (!song.isCompilation && !isUnofficialTrack(song) && song.image) {
    registerVerifiedSong(song);
  }
  return song;
}

export const isNativeApp = () => Capacitor.isNativePlatform();
export const isTauriApp = () =>
  typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);

const getBase = () =>
  isNativeApp() || isTauriApp()
    ? 'https://www.jiosaavn.com/api.php'
    : '/jiosaavn/api.php';

async function fetchJson(params, { signal, ttl = CACHE_TTL_MS } = {}) {
  const qs = new URLSearchParams(params).toString();
  const cached = responseCache.get(qs);
  if (cached && Date.now() - cached.at < ttl) return cached.data;

  const url = `${getBase()}?${qs}`;
  let res;
  if (isTauriApp()) {
    const { fetch: tauriFetch } = await import('@tauri-apps/plugin-http');
    res = await tauriFetch(url, signal ? { signal } : undefined);
  } else {
    res = await fetch(url, signal ? { signal } : undefined);
  }
  const text = await res.text();
  const data = JSON.parse(text);
  responseCache.set(qs, { at: Date.now(), data });
  return data;
}

export async function fetchCollaborativeArtists(artistName = '') {
  const key = String(artistName || '').trim().toLowerCase();
  if (!key) return [];
  const hit = collabCache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.artists;

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2400);
    const mbRes = await fetch(
      `https://musicbrainz.org/ws/2/artist/?query=artist:${encodeURIComponent(key)}&limit=1&fmt=json`,
      { headers: { Accept: 'application/json' }, signal: ctrl.signal }
    );
    const mbJson = await mbRes.json();
    const mbid = mbJson?.artists?.[0]?.id;
    if (!mbid) { clearTimeout(timer); return []; }

    const lbRes = await fetch(
      `https://labs.api.listenbrainz.org/similar-artists/json?artist_mbids=${encodeURIComponent(mbid)}&algorithm=session_based_days_1800_session_300_contribution_3_threshold_10_limit_100_filter_True_skip_30`,
      { signal: ctrl.signal }
    );
    clearTimeout(timer);
    if (!lbRes.ok) return [];
    const lbData = await lbRes.json();
    const rows = Array.isArray(lbData) ? lbData : lbData?.[0]?.similar_artists || [];
    const artists = rows
      .map((r) => clean(r.name || r.artist_name || ''))
      .filter((n) => n && n.toLowerCase() !== key)
      .slice(0, 4);
    collabCache.set(key, { at: Date.now(), artists });
    return artists;
  } catch {
    return [];
  }
}

export async function apiMusic(action, params = {}, opts = {}) {
  const { signal } = opts;

  if (action === 'trendingRegional') {
    const lang = params.lang || 'hindi';
    const data = await fetchJson({
      __call: 'content.getTrending',
      api_version: '4',
      _format: 'json',
      _marker: '0',
      ctx: 'web6dot0',
      entity_type: 'song',
      entity_language: lang,
    }, { signal }).catch(() => []);
    const arr = Array.isArray(data) ? data : data?.results || [];
    const mapped = arr.map(mapSong).filter((s) => s && !isUnofficialTrack(s));
    const official = mapped.filter((s) => !s.isCompilation);
    return { ok: true, songs: sanitizeFeedArtwork(official.length >= 6 ? official : mapped) };
  }

  if (action === 'trendingGlobal') {
    const data = await fetchJson({
      __call: 'content.getTrending',
      api_version: '4',
      _format: 'json',
      _marker: '0',
      ctx: 'web6dot0',
      entity_type: 'song',
      entity_language: 'english',
    }, { signal }).catch(() => []);
    const arr = Array.isArray(data) ? data : data?.results || [];
    const mapped = arr.map(mapSong).filter((s) => s && !isUnofficialTrack(s));
    const official = mapped.filter((s) => !s.isCompilation);
    return { ok: true, songs: sanitizeFeedArtwork(official.length >= 4 ? official : mapped) };
  }

  if (action === 'newReleases') {
    const year = new Date().getFullYear();
    const [launchData, hiRes] = await Promise.all([
      fetchJson({
        __call: 'webapi.getLaunchData',
        api_version: '4',
        _format: 'json',
        _marker: '0',
        ctx: 'web6dot0',
      }, { signal }).catch(() => ({})),
      fetchJson({
        __call: 'search.getResults',
        _format: 'json',
        _marker: '0',
        cc: 'in',
        includeMetaTags: '1',
        api_version: '4',
        q: `bollywood ${year}`,
        p: '1',
        n: '30',
      }, { signal }).catch(() => ({ results: [] })),
    ]);

    const raw = [
      ...(Array.isArray(launchData?.new_trending) ? launchData.new_trending : []),
      ...(hiRes?.results || []),
    ];
    const mapped = raw.map(mapSong).filter((s) => s && !s.isCompilation && !isUnofficialTrack(s));
    return { ok: true, songs: sanitizeFeedArtwork(mapped) };
  }

  if (action === 'search') {
    const q = String(params.q || '').trim();
    if (!q) return { ok: true, songs: [] };
    const data = await fetchJson({
      __call: 'search.getResults',
      _format: 'json',
      _marker: '0',
      cc: 'in',
      includeMetaTags: '1',
      api_version: '4',
      q,
      p: String(params.p || 1),
      n: String(params.n || 40),
    }, { signal });
    return { ok: true, songs: sanitizeFeedArtwork((data?.results || []).map(mapSong).filter(Boolean)) };
  }

  if (action === 'searchArtists') {
    const q = String(params.q || '').trim();
    if (!q) return { ok: true, artists: [] };
    const data = await fetchJson({
      __call: 'search.getArtistResults',
      _format: 'json',
      _marker: '0',
      api_version: '4',
      q,
      p: '1',
      n: String(params.n || 8),
    }, { signal });
    const artists = (data?.results || []).map((a) => ({
      id: String(a.id || ''),
      name: clean(a.name || a.title || ''),
      image: isValidArtworkUrl(a.image) ? formatArtUrl(a.image, true) : '',
      role: clean(a.role || 'Artist'),
      isVerified: Boolean(a.isRadioPresent || a.ctr > 0),
    })).filter((a) => a.id && a.name);
    return { ok: true, artists };
  }

  if (action === 'searchAlbums') {
    const q = String(params.q || '').trim();
    if (!q) return { ok: true, albums: [] };
    const data = await fetchJson({
      __call: 'search.getAlbumResults',
      _format: 'json',
      _marker: '0',
      api_version: '4',
      q,
      p: '1',
      n: String(params.n || 8),
    }, { signal });
    const albums = (data?.results || [])
      .map((a) => ({
        id: String(a.id || ''),
        title: clean(a.title || ''),
        artist: clean(a.more_info?.music || a.subtitle || ''),
        year: String(a.year || a.more_info?.year || ''),
        image: isValidArtworkUrl(a.image) ? formatArtUrl(a.image, true) : '',
      }))
      .filter((a) => a.id && a.title && !isCompilationAlbum(a.title));
    return { ok: true, albums };
  }

  if (action === 'albumSongs') {
    const albumid = String(params.albumId || '').trim();
    if (!albumid) return { ok: true, songs: [] };
    const data = await fetchJson({
      __call: 'content.getAlbumDetails',
      _format: 'json',
      _marker: '0',
      api_version: '4',
      albumid,
    }, { signal });
    const songs = sanitizeFeedArtwork((data?.list || data?.songs || []).map(mapSong).filter(Boolean));
    return {
      ok: true,
      songs,
      albumTitle: clean(data?.title || songs[0]?.album || ''),
      albumArtist: clean(data?.more_info?.music || data?.subtitle || songs[0]?.artist || ''),
      albumYear: String(data?.year || data?.more_info?.year || songs[0]?.year || ''),
      releaseDate: extractRealDate(data) || songs[0]?.releaseDate || '',
      albumImage: isValidArtworkUrl(data?.image) ? formatArtUrl(data.image, true) : (songs[0]?.image || ''),
    };
  }

  if (action === 'artistSongs') {
    const artistId = String(params.artistId || '').trim();
    if (!artistId) return { ok: true, songs: [] };
    const [details, more0] = await Promise.all([
      fetchJson({
        __call: 'artist.getArtistPageDetails',
        artistId,
        type: 'songs',
        n_song: '40',
        page: '0',
        _format: 'json',
        _marker: '0',
        api_version: '4',
        ctx: 'web6dot0',
      }, { signal }).catch(() => null),
      fetchJson({
        __call: 'artist.getArtistMoreSongs',
        artistId,
        page: '0',
        category: 'popularity',
        sort_order: 'desc',
        _format: 'json',
        _marker: '0',
        api_version: '4',
      }, { signal }).catch(() => null),
    ]);

    const extract = (d) =>
      d?.topSongs?.songs ||
      (Array.isArray(d?.topSongs) ? d.topSongs : null) ||
      d?.songs ||
      (Array.isArray(d) ? d : []);

    const raw = [...extract(details), ...extract(more0)];
    return {
      ok: true,
      songs: sanitizeFeedArtwork(raw.map(mapSong).filter(Boolean)),
      artistName: clean(details?.name || ''),
      artistImage: isValidArtworkUrl(details?.image) ? formatArtUrl(details.image, true) : '',
    };
  }

  if (action === 'suggestions') {
    const pid = String(params.id || '').trim();
    const lang = params.lang || 'hindi';
    if (!pid) return { ok: true, songs: [] };
    try {
      const data = await fetchJson({
        __call: 'reco.getreco',
        api_version: '4',
        _format: 'json',
        _marker: '0',
        ctx: 'web6dot0',
        pid,
        language: lang,
      }, { signal });
      const arr = Array.isArray(data) ? data : data?.results || data?.songs || [];
      return { ok: true, songs: sanitizeFeedArtwork(arr.map(mapSong).filter((s) => s && s.id !== pid)) };
    } catch {
      return { ok: true, songs: [] };
    }
  }

  if (action === 'buildCandidatePool') {
    const seed = params.seed;
    if (!seed?.id) return { ok: true, songs: [] };
    const lang = seed.language || 'hindi';
    const mood = seed.mood || 'chill';
    const singers = seed.primaryArtists || [seed.artist];
    const leadArtist = String(singers[0] || '').trim();
    const coArtist = String(singers[1] || seed.musicDirector || '').trim();
    const leadArtistId = Array.isArray(seed.artistIds) ? seed.artistIds[0] : '';
    const seedCanon = songIdentityKey(seed);
    const allowUnofficial = isUnofficialTrack(seed);

    const [albumRes, artistByIdRes, pairRes, recoRes, collabArtists] = await Promise.all([
      seed.albumId && !isCompilationAlbum(seed.album)
        ? apiMusic('albumSongs', { albumId: seed.albumId }, { signal }).catch(() => ({ songs: [] }))
        : Promise.resolve({ songs: [] }),
      leadArtistId
        ? apiMusic('artistSongs', { artistId: leadArtistId }, { signal }).catch(() => ({ songs: [] }))
        : Promise.resolve({ songs: [] }),
      leadArtist
        ? apiMusic('search', { q: coArtist ? `${leadArtist} ${coArtist}` : leadArtist, n: 20 }, { signal }).catch(() => ({ songs: [] }))
        : Promise.resolve({ songs: [] }),
      apiMusic('suggestions', { id: seed.id, lang, mood }, { signal }).catch(() => ({ songs: [] })),
      leadArtist ? fetchCollaborativeArtists(leadArtist) : Promise.resolve([]),
    ]);

    let collabSongs = [];
    if (collabArtists.length) {
      const collabSearches = await Promise.all(
        collabArtists.slice(0, 2).map((ca) =>
          apiMusic('search', { q: `${ca} ${lang}`, n: 8 }, { signal }).catch(() => ({ songs: [] }))
        )
      );
      collabSongs = collabSearches.flatMap((r) => r.songs || []);
    }

    const tag = (list, src) => (list || []).map((s) => ({ ...s, _poolSource: src }));
    const pool = [
      ...tag(albumRes.songs, 'album'),
      ...tag(artistByIdRes.songs, 'artist_official'),
      ...tag(pairRes.songs, 'artist_pair'),
      ...tag(recoRes.songs, 'reco'),
      ...tag(collabSongs, 'collab'),
    ];

    const cleanFilter = (list) =>
      sanitizeFeedArtwork(
        list.filter((s) => {
          if (!s?.id || !s.streamUrl) return false;
          if (s.id === seed.id || songIdentityKey(s) === seedCanon) return false;
          if (!allowUnofficial && isUnofficialTrack(s)) return false;
          if (isCompilationAlbum(s.album) && s._poolSource !== 'album') return false;
          return true;
        })
      );

    let filtered = cleanFilter(pool);
    if (filtered.length < 6) {
      const moodQuery = `${lang} ${mood !== 'chill' ? mood : 'melody'} songs`;
      const expRes = await apiMusic('search', { q: moodQuery, n: 16 }, { signal }).catch(() => ({ songs: [] }));
      filtered = cleanFilter([...filtered, ...tag(expRes.songs, 'style_expand')]);
    }

    return { ok: true, songs: filtered };
  }

  return { ok: false, error: 'Unknown action' };
}