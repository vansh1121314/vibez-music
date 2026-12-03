import { Capacitor } from '@capacitor/core';
import CryptoJS from 'crypto-js';

const DES_KEY = CryptoJS.enc.Utf8.parse('38346591');

const clean = (s = '') =>
  String(s)
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#039;/g, "'");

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
  if (/bhajan|aarti|shiv|ram|krishna|devotional|mantra|hanuman/.test(txt)) return 'devotional';
  if (/ishq|pyar|love|dil|romant|tum|tere|sanam|mohabbat/.test(txt)) return 'romantic';
  if (/sad|dard|bewafa|tanha|rona|broken|alone|yaad/.test(txt)) return 'sad';
  if (/party|dance|club|dj|nach|beat|bass|hip hop|rap/.test(txt)) return 'party';
  if (/war|action|fighter|dhurandhar|workout|gym|power|animal/.test(txt)) return 'action';
  return 'chill';
}

function extractRealDate(item) {
  const m = item?.more_info || {};
  const candidates = [m.release_date, item?.release_date, m.album_release_date, item?.album_release_date];
  for (const raw of candidates) {
    const s = String(raw || '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  }
  return '';
}

function mapSong(item) {
  const m = item.more_info || {};
  const streamUrl = decryptUrl(m.encrypted_media_url || item.encrypted_media_url);
  if (!streamUrl) return null;

  const primaryObjs = m.artistMap?.primary_artists || [];
  const allObjs = [...primaryObjs, ...(m.artistMap?.artists || []), ...(m.artistMap?.featured_artists || [])];
  const primaryArtists = primaryObjs.map((a) => clean(a.name)).filter(Boolean);
  const allArtists = Array.from(new Set(allObjs.map((a) => clean(a.name)).filter(Boolean)));
  const artistIds = Array.from(new Set(allObjs.map((a) => String(a.id || '')).filter(Boolean)));

  const artists = primaryArtists.join(', ') || m.music || item.subtitle || 'Unknown Artist';
  const title = clean(item.title || item.song);
  const album = clean(m.album || item.album || 'Single');
  const albumId = String(m.album_id || item.album_id || album.toLowerCase());
  const releaseDate = extractRealDate(item);

  return {
    id: String(item.id),
    title,
    artist: clean(artists),
    primaryArtists: primaryArtists.length ? primaryArtists : [clean(artists).split(',')[0].trim()],
    allArtists: allArtists.length ? allArtists : [clean(artists).split(',')[0].trim()],
    artistIds,
    album,
    albumId,
    releaseDate,
    year: String(item.year || m.year || ''),
    language: clean(item.language || m.language || 'hindi').toLowerCase(),
    playCount: Number(item.play_count || m.play_count || 0),
    duration: Number(m.duration || item.duration || 0),
    image: (item.image || '').replace(/150x150|50x50/, '500x500'),
    mood: inferMood(title, album),
    streamUrl,
  };
}

export const isNativeApp = () => Capacitor.isNativePlatform();
export const isTauriApp = () =>
  typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);

const getBase = () =>
  isNativeApp() || isTauriApp()
    ? 'https://www.jiosaavn.com/api.php'
    : '/jiosaavn/api.php';

async function fetchJson(params) {
  const url = getBase() + '?' + new URLSearchParams(params).toString();
  let res;
  if (isTauriApp()) {
    const { fetch: tauriFetch } = await import('@tauri-apps/plugin-http');
    res = await tauriFetch(url);
  } else {
    res = await fetch(url);
  }
  const text = await res.text();
  return JSON.parse(text);
}

export async function apiMusic(action, params = {}) {
  if (action === 'trending') {
    const lang = params.lang || 'hindi';
    const year = new Date().getFullYear();
    const [trendData, launchData, latestData] = await Promise.all([
      fetchJson({
        __call: 'content.getTrending',
        api_version: '4',
        _format: 'json',
        _marker: '0',
        ctx: 'web6dot0',
        entity_type: 'song',
        entity_language: lang,
      }).catch(() => []),
      fetchJson({
        __call: 'webapi.getLaunchData',
        api_version: '4',
        _format: 'json',
        _marker: '0',
        ctx: 'web6dot0',
      }).catch(() => ({})),
      fetchJson({
        __call: 'search.getResults',
        _format: 'json',
        _marker: '0',
        cc: 'in',
        includeMetaTags: '1',
        api_version: '4',
        q: `${lang} ${year}`,
        p: '1',
        n: '30',
      }).catch(() => ({ results: [] })),
    ]);

    const arr1 = Array.isArray(trendData) ? trendData : trendData.results || [];
    const arr2 = Array.isArray(launchData?.new_trending) ? launchData.new_trending : [];
    const arr3 = latestData?.results || [];
    const combinedRaw = [...arr1, ...arr2, ...arr3];

    // Dev log of real API date fields (STEP 4 inspection)
    if (combinedRaw.length) {
      console.debug(
        '[VibeZ NewReleases API date sample]',
        combinedRaw.slice(0, 5).map((x) => ({
          title: x.title || x.song,
          type: x.type,
          release_date: x.more_info?.release_date || x.release_date || null,
          year: x.year || x.more_info?.year || null,
        }))
      );
    }

    const songs = combinedRaw.map(mapSong).filter(Boolean);
    return { ok: true, songs };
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
      p: '1',
      n: String(params.n || 40),
    });
    const songs = (data.results || []).map(mapSong).filter(Boolean);
    return { ok: true, songs };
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
      n: String(params.n || 5),
    });
    const artists = (data.results || []).map((a) => ({
      id: String(a.id || ''),
      name: clean(a.name || a.title || ''),
      image: (a.image || '').replace(/150x150|50x50/, '500x500'),
      role: clean(a.role || 'Artist'),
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
    });
    const albums = (data.results || []).map((a) => ({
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
    });
    const songs = (data?.list || data?.songs || []).map(mapSong).filter(Boolean);
    return { ok: true, songs, albumTitle: clean(data?.title || '') };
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
      n: String(params.n || 8),
    });
    const playlists = (data.results || []).map((p) => ({
      id: String(p.id || ''),
      title: clean(p.title || ''),
      subtitle: clean(p.subtitle || p.more_info?.firstname || 'Fan playlist'),
      image: (p.image || '').replace(/150x150|50x50/, '500x500'),
    })).filter((p) => p.id && p.title);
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
    });
    const songs = (data?.list || data?.songs || []).map(mapSong).filter(Boolean);
    return { ok: true, songs, title: clean(data?.title || '') };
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
      }).catch(() => null),
      fetchJson({
        __call: 'artist.getArtistMoreSongs',
        artistId,
        page: '0',
        category: 'popularity',
        sort_order: 'desc',
        _format: 'json',
        _marker: '0',
        api_version: '4',
      }).catch(() => null),
      fetchJson({
        __call: 'artist.getArtistMoreSongs',
        artistId,
        page: '1',
        category: 'popularity',
        sort_order: 'desc',
        _format: 'json',
        _marker: '0',
        api_version: '4',
      }).catch(() => null),
    ]);

    const extract = (d) =>
      d?.topSongs?.songs ||
      (Array.isArray(d?.topSongs) ? d.topSongs : null) ||
      d?.songs ||
      (Array.isArray(d) ? d : []);

    const raw = [...extract(details), ...extract(more0), ...extract(more1)];
    const songs = raw.map(mapSong).filter(Boolean);
    const artistImage = (details?.image || '').replace(/150x150|50x50/, '500x500');
    return { ok: true, songs, artistImage };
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
        });
        const arr = Array.isArray(data) ? data : data?.results || data?.songs || [];
        const songs = arr.map(mapSong).filter((s) => s && s.id !== pid);
        if (songs.length) return { ok: true, songs };
      }
    } catch {}
    const fb = await apiMusic('search', { q: `${lang} ${mood} songs`, n: 20 });
    return { ok: true, songs: (fb.songs || []).filter((s) => s.id !== pid) };
  }

  return { ok: false, error: 'Unknown action' };
}
