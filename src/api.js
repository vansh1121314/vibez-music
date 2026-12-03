import { Capacitor } from '@capacitor/core';
import CryptoJS from 'crypto-js';

const DES_KEY = CryptoJS.enc.Utf8.parse('38346591');

const clean = (s = '') =>
  String(s).replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#039;/g, "'");

function decryptUrl(enc) {
  if (!enc) return '';
  try {
    const dec = CryptoJS.DES.decrypt(
      { ciphertext: CryptoJS.enc.Base64.parse(enc) },
      DES_KEY,
      { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 }
    ).toString(CryptoJS.enc.Utf8);
    return dec.replace(/_96\.mp4/i, '_320.mp4').replace(/^http:/i, 'https:');
  } catch {
    return '';
  }
}

function mapSong(item) {
  const m = item.more_info || {};
  const streamUrl = decryptUrl(m.encrypted_media_url || item.encrypted_media_url);
  if (!streamUrl) return null;
  const artists =
    m.artistMap?.primary_artists?.map((a) => a.name).join(', ') ||
    m.music ||
    item.subtitle ||
    'Unknown Artist';
  return {
    id: item.id,
    title: clean(item.title || item.song),
    artist: clean(artists),
    album: clean(m.album || item.album || 'Single'),
    duration: Number(m.duration || item.duration || 0),
    image: (item.image || '').replace(/150x150|50x50/, '500x500'),
    streamUrl,
  };
}

export const isNativeApp = () => Capacitor.isNativePlatform();

export async function apiMusic(action, params = {}) {
  if (!isNativeApp()) {
    const qs = new URLSearchParams({ action, ...params }).toString();
    const res = await fetch('/api/music?' + qs);
    return res.json();
  }

  if (action === 'trending') {
    const lang = params.lang || 'hindi';
    const res = await fetch(
      'https://www.jiosaavn.com/api.php?__call=content.getTrending&api_version=4&_format=json&_marker=0&ctx=web6dot0&entity_type=song&entity_language=' + encodeURIComponent(lang)
    );
    const data = JSON.parse(await res.text());
    const arr = Array.isArray(data) ? data : data.results || [];
    return { ok: true, songs: arr.map(mapSong).filter(Boolean) };
  }

  if (action === 'search') {
    const res = await fetch(
      'https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&cc=in&includeMetaTags=1&api_version=4&q=' + encodeURIComponent(params.q || '') + '&p=1&n=25'
    );
    const data = JSON.parse(await res.text());
    return { ok: true, songs: (data.results || []).map(mapSong).filter(Boolean) };
  }

  if (action === 'inspect') {
    const res = await fetch(params.url, { method: 'HEAD' });
    const bytes = Number(res.headers.get('content-length') || 0);
    const dur = Number(params.duration || 1);
    return {
      ok: true,
      contentType: res.headers.get('content-type') || 'audio/mp4',
      bytes,
      sizeMB: (bytes / (1024 * 1024)).toFixed(2),
      measuredKbps: bytes ? Math.round((bytes * 8) / (dur * 1000)) : 320,
      cdnUrl: params.url,
    };
  }

  return { ok: false, error: 'Unknown action' };
}
