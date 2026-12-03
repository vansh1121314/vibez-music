import forge from 'node-forge';

const SAAVN_BASE = 'https://www.jiosaavn.com/api.php';
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
};

function decodeHtml(str = '') {
  return String(str)
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

export function decryptMediaUrl(encryptedMediaUrl) {
  if (!encryptedMediaUrl) return null;
  try {
    const encrypted = forge.util.decode64(encryptedMediaUrl);
    const decipher = forge.cipher.createDecipher('DES-ECB', forge.util.createBuffer('38346591'));
    decipher.start({ iv: forge.util.createBuffer('00000000') });
    decipher.update(forge.util.createBuffer(encrypted));
    decipher.finish();
    const rawUrl = decipher.output.getBytes().replace(/[^\x20-\x7E]/g, '').trim();
    const secureBase = rawUrl.replace(/^http:\/\//i, 'https://');
    return {
      kbps320: secureBase.replace(/_(96|160|320)\.mp4$/i, '_320.mp4'),
      kbps160: secureBase.replace(/_(96|160|320)\.mp4$/i, '_160.mp4'),
      kbps96: secureBase.replace(/_(96|160|320)\.mp4$/i, '_96.mp4'),
    };
  } catch {
    return null;
  }
}

function formatSong(item) {
  const more = item.more_info || {};
  const encUrl = more.encrypted_media_url || item.encrypted_media_url;
  const links = decryptMediaUrl(encUrl);
  const rawImage = (item.image || '').replace(/^http:\/\//i, 'https://');
  const art500 = rawImage.replace(/50x50|150x150/g, '500x500');
  const primaryArtists =
    more.artistMap?.primary_artists?.map((a) => a.name).join(', ') ||
    more.singers || item.subtitle || 'Unknown Artist';

  return {
    id: item.id,
    title: decodeHtml(item.title || item.song || 'Untitled'),
    artist: decodeHtml(primaryArtists),
    album: decodeHtml(more.album || item.album || 'Single'),
    duration: Number(more.duration || item.duration || 0),
    image: art500,
    streamUrl: links?.kbps320 || null,
    qualities: links,
  };
}

async function fetchSaavn(paramsObj) {
  const params = new URLSearchParams({
    _format: 'json', _marker: '0', api_version: '4', ctx: 'web6dot0', ...paramsObj,
  });
  const res = await fetch(`${SAAVN_BASE}?${params.toString()}`, { headers: HEADERS });
  return res.json();
}

export async function handleMusicApi(searchParams) {
  const action = searchParams.get('action') || 'trending';

  if (action === 'trending') {
    const lang = searchParams.get('lang') || 'hindi';
    const data = await fetchSaavn({ __call: 'content.getTrending', entity_type: 'song', entity_language: lang });
    const list = Array.isArray(data) ? data : data.data || [];
    return { ok: true, songs: list.map(formatSong).filter((s) => s.streamUrl) };
  }

  if (action === 'search') {
    const q = searchParams.get('q') || '';
    if (!q.trim()) return { ok: true, songs: [] };
    const data = await fetchSaavn({ __call: 'search.getResults', p: '1', n: '30', q: q.trim() });
    let songs = (data.results || []).map(formatSong);
    const missingIds = songs.filter((s) => !s.streamUrl).map((s) => s.id);
    if (missingIds.length > 0) {
      const details = await fetchSaavn({ __call: 'song.getDetails', pids: missingIds.slice(0, 15).join(',') });
      const detailSongs = details.songs || Object.values(details || {});
      const hydratedMap = new Map(detailSongs.filter((d) => d && d.id).map((d) => [d.id, formatSong(d)]));
      songs = songs.map((s) => hydratedMap.get(s.id) || s);
    }
    return { ok: true, songs: songs.filter((s) => s.streamUrl) };
  }

  if (action === 'inspect') {
    const url = searchParams.get('url');
    const duration = Number(searchParams.get('duration') || 0);
    if (!url || !url.includes('saavncdn.com')) return { ok: false, error: 'Invalid CDN URL' };
    const headRes = await fetch(url, { method: 'HEAD', headers: HEADERS });
    const bytes = Number(headRes.headers.get('content-length') || 0);
    const contentType = headRes.headers.get('content-type') || 'audio/mp4';
    const mb = bytes ? (bytes / (1024 * 1024)).toFixed(2) : 'Unknown';
    const actualKbps = bytes && duration ? Math.round((bytes * 8) / duration / 1000) : 320;
    return { ok: true, status: headRes.status, contentType, bytes, sizeMB: mb, measuredKbps: actualKbps, cdnUrl: url };
  }

  return { ok: false, error: 'Unknown action' };
}
