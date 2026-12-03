const HEADERS = { 'Lrclib-Client': 'VibeZ/1.0 (https://github.com/vansh1121314/vibez-music)' };

function parseLrc(lrc = '') {
  const lines = [];
  const regex = /\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\](.*)/;
  for (const raw of lrc.split('\n')) {
    const m = raw.match(regex);
    if (!m) continue;
    const mins = parseInt(m[1], 10);
    const secs = parseInt(m[2], 10);
    const ms = m[3] ? parseInt(m[3].padEnd(3, '0'), 10) : 0;
    const text = m[4].trim();
    if (text) lines.push({ time: mins * 60 + secs + ms / 1000, text });
  }
  return lines.sort((a, b) => a.time - b.time);
}

const cleanTitle = (t = '') =>
  t.replace(/\(.*?\)|\[.*?\]|feat\..*|ft\..*/gi, '').trim();

export async function fetchLyrics(song) {
  if (!song?.title) return { synced: [], plain: '' };
  const title = cleanTitle(song.title);
  const artist = (song.artist || '').split(',')[0].trim();

  try {
    const url = 'https://lrclib.net/api/get?track_name=' + encodeURIComponent(title) +
      '&artist_name=' + encodeURIComponent(artist) +
      (song.duration ? '&duration=' + Math.round(song.duration) : '');
    const res = await fetch(url, { headers: HEADERS });
    if (res.ok) {
      const data = await res.json();
      if (data.syncedLyrics || data.plainLyrics) {
        return { synced: parseLrc(data.syncedLyrics || ''), plain: data.plainLyrics || '' };
      }
    }
  } catch {}

  try {
    const res = await fetch(
      'https://lrclib.net/api/search?q=' + encodeURIComponent(title + ' ' + artist),
      { headers: HEADERS }
    );
    if (res.ok) {
      const list = await res.json();
      const best = list.find((x) => x.syncedLyrics) || list[0];
      if (best) {
        return { synced: parseLrc(best.syncedLyrics || ''), plain: best.plainLyrics || '' };
      }
    }
  } catch {}

  return { synced: [], plain: '' };
}
