import { Capacitor } from '@capacitor/core';
import CryptoJS from 'crypto-js';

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
  if (/bhajan|aarti|shiv|ram|krishna|devotional|mantra|hanuman|chalisa|stuti/.test(txt)) return 'devotional';
  if (/ishq|pyar|love|dil|romant|tum|tere|sanam|mohabbat|jaan|rabba|humsafar|saiyaara/.test(txt)) return 'romantic';
  if (/sad|dard|bewafa|tanha|rona|broken|alone|yaad|judai|alvida|tadap|aansu|khamosh/.test(txt)) return 'sad';
  if (/party|dance|club|dj|nach|beat|bass|hip hop|rap|bhangra|patiala|swag|makhna/.test(txt)) return 'party';
  if (/war|action|fighter|dhurandhar|workout|gym|power|animal|josh|zinda|aarambh/.test(txt)) return 'action';
  if (/lofi|lo-fi|chill|unplugged|acoustic|ghazal|sufi|rain|monsoon|night|peace|ambient/.test(txt)) return 'chill';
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

  return {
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
    hasVerifiedLabel: Boolean(label && !/unknown|independent|none/i.test(label)),
    releaseDate: extractRealDate(item),
    year: String(item.year || m.year || ''),
    language: clean(item.language || m.language || '').toLowerCase(),
    playCount: Number(item.play_count || m.play_count || 0),
    duration: Number(m.duration || item.duration || 0),
    image: (item.image || '').replace(/150x150|50x50/, '500x500'),
    mood: inferMood(title, album),
    streamUrl,
  };
}

function classifyPlaylist(p) {
  const m = p?.more_info || {};
  const owner = clean(m.firstname || m.username || p.subtitle || '');
  const listType = String(m.playlist_type || p.type || '').toLowerCase();
  const isOfficial =
    Boolean(m.is_dolby_content) ||
    listType === 'editorial' ||
    /^(jiosaavn|saavn|saavn editorial|jiosaavn editorial|official)$/i.test(owner) ||
    /jiosaavn/i.test(clean(p.subtitle || ''));

  return {
    id: String(p.id || ''),
    title: clean(p.title || ''),
    curator: owner || (isOfficial ? 'Editorial' : 'Fan playlist'),
    isOfficial,
    image: (p.image || '').replace(/150x150|50x50/, '500x500'),
    songCount: Number(m.song_count || p.list_count || 0),
  };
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

// Collaborative "People like you" signal via MusicBrainz + ListenBrainz similar artists
export async function fetchCollaborativeArtists(artistName = '') {
  const key = String(artistName || '').trim().toLowerCase();
  if (!key) return [];
  const hit = collabCache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.artists;

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2600);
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
    return { ok: true, songs: arr.map(mapSong).filter(Boolean) };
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
    return { ok: true, songs: arr.map(mapSong).filter(Boolean) };
  }

  if (action === 'newReleases') {
    const year = new Date().getFullYear();
    const [launchData, hiRes, enRes] = await Promise.all([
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
        q: `hindi ${year}`,
        p: '1',
        n: '30',
      }, { signal }).catch(() => ({ results: [] })),
      fetchJson({
        __call: 'search.getResults',
        _format: 'json',
        _marker: '0',
        cc: 'in',
        includeMetaTags: '1',
        api_version: '4',
        q: `english ${year}`,
        p: '1',
        n: '20',
      }, { signal }).catch(() => ({ results: [] })),
    ]);

    const raw = [
      ...(Array.isArray(launchData?.new_trending) ? launchData.new_trending : []),
      ...(hiRes?.results || []),
      ...(enRes?.results || []),
    ];
    return { ok: true, songs: raw.map(mapSong).filter(Boolean) };
  }

  if (action === 'trending') return apiMusic('trendingRegional', params, opts);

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
    return { ok: true, songs: (data?.results || []).map(mapSong).filter(Boolean) };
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
      n: String(params.n || 6),
    }, { signal });
    const artists = (data?.results || []).map((a) => ({
      id: String(a.id || ''),
      name: clean(a.name || a.title || ''),
      image: (a.image || '').replace(/150x150|50x50/, '500x500'),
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
    const albums = (data?.results || []).map((a) => ({
      id: String(a.id || ''),
      title: clean(a.title || ''),
      artist: clean(a.more_info?.music || a.subtitle || ''),
      year: String(a.year || a.more_info?.year || ''),
      image: (a.image || '').replace(/150x150|50x50/, '500x500'),
    })).filter((a) => a.id && a.title);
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
    return {
      ok: true,
      songs: (data?.list || data?.songs || []).map(mapSong).filter(Boolean),
      albumTitle: clean(data?.title || ''),
    };
  }

  if (action === 'searchPlaylists') {
    const q = String(params.q || '').trim();
    if (!q) return { ok: true, playlists: [] };
    const data = await fetchJson({
      __call: 'search.getPlaylistResults',
      _format: 'json',
      _marker: '0',
      api_version: '4',
      q,
      p: '1',
      n: String(params.n || 10),
    }, { signal });
    const playlists = (data?.results || [])
      .map(classifyPlaylist)
      .filter((p) => p.id && p.title);
    return { ok: true, playlists };
  }

  if (action === 'playlistSongs') {
    const listid = String(params.playlistId || '').trim();
    if (!listid) return { ok: true, songs: [] };
    const data = await fetchJson({
      __call: 'playlist.getDetails',
      _format: 'json',
      _marker: '0',
      api_version: '4',
      listid,
    }, { signal });
    return {
      ok: true,
      songs: (data?.list || data?.songs || []).map(mapSong).filter(Boolean),
      title: clean(data?.title || ''),
    };
  }

  if (action === 'artistSongs') {
    const artistId = String(params.artistId || '').trim();
    if (!artistId) return { ok: true, songs: [] };
    const [details, more0, more1] = await Promise.all([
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
      fetchJson({
        __call: 'artist.getArtistMoreSongs',
        artistId,
        page: '1',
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

    const raw = [...extract(details), ...extract(more0), ...extract(more1)];
    return {
      ok: true,
      songs: raw.map(mapSong).filter(Boolean),
      artistImage: (details?.image || '').replace(/150x150|50x50/, '500x500'),
    };
  }

  if (action === 'suggestions') {
    const pid = String(params.id || '').trim();
    const lang = params.lang || 'hindi';
    const mood = params.mood || 'chill';
    try {
      if (pid) {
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
        const songs = arr.map(mapSong).filter((s) => s && s.id !== pid);
        if (songs.length) return { ok: true, songs };
      }
    } catch {}
    const fb = await apiMusic('search', { q: `${lang} ${mood} hits`, n: 20 }, { signal });
    return { ok: true, songs: (fb.songs || []).filter((s) => s.id !== pid) };
  }

  // Wide Candidate Generator: unions 5 distinct discovery sources for rich, song-specific mixes
  if (action === 'buildCandidatePool') {
    const seed = params.seed;
    if (!seed?.id) return { ok: true, songs: [] };
    const lang = seed.language || 'hindi';
    const mood = seed.mood || 'chill';
    const singers = seed.primaryArtists || [seed.artist];
    const leadArtist = String(singers[0] || '').trim();
    const coArtist = String(singers[1] || seed.musicDirector || '').trim();
    const eraYear = parseInt(seed.year, 10);
    const eraQuery = eraYear ? `${lang} ${eraYear} songs` : `${lang} ${mood} songs`;

    const [recoRes, albumRes, pairRes, eraRes, collabArtists] = await Promise.all([
      apiMusic('suggestions', { id: seed.id, lang, mood }, { signal }).catch(() => ({ songs: [] })),
      seed.albumId
        ? apiMusic('albumSongs', { albumId: seed.albumId }, { signal }).catch(() => ({ songs: [] }))
        : Promise.resolve({ songs: [] }),
      leadArtist
        ? apiMusic('search', { q: coArtist ? `${leadArtist} ${coArtist}` : `${leadArtist} ${lang}`, n: 18 }, { signal }).catch(() => ({ songs: [] }))
        : Promise.resolve({ songs: [] }),
      apiMusic('search', { q: eraQuery, n: 16 }, { signal }).catch(() => ({ songs: [] })),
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
      ...tag(recoRes.songs, 'reco'),
      ...tag(albumRes.songs, 'album'),
      ...tag(pairRes.songs, 'artist_pair'),
      ...tag(collabSongs, 'collab'),
      ...tag(eraRes.songs, 'era'),
    ].filter((s) => s?.id && s.id !== seed.id && s.streamUrl);

    return { ok: true, songs: pool };
  }

  return { ok: false, error: 'Unknown action' };
}
