const ART_CACHE_KEY = 'vibez_verified_art_v3';
const MAX_CACHE_ENTRIES = 650;

export const COMPILATION_ALBUM_RE =
  /\b(world music|top \d+|best of|greatest hits|superhits|mega hits|nonstop|non-stop|jukebox|collection|compilation|various artists|playlist|viral hits|trending now|trending \d{4}|bollywood hits|punjabi hits|hindi hits|party hits|love songs|romantic hits|evergreen|ultimate|essential|all time|mixtape|chartbusters|top hits|hits of \d{4}|fresh hits|new hits|valentine|monsoon hits|workout hits|chill hits|retro hits|hits \d{4})\b/i;

export const UNOFFICIAL_VERSION_RE =
  /\b(mashup|lo-?fi|slowed|reverb|remix|cover|karaoke|8d|sped up|ringtone|status|tribute|dj mix|nonstop|non-stop|jukebox|reprised cover)\b/i;

export const JUNK_ARTISTS = new Set([
  'calming cadence', 'ambient aura', 'dreamy dynamics', 'lofi fruits',
  'soothing sounds', 'relaxing beats', 'chillhop vibes', 'karaoke track', 'various artists',
]);

export const normalizeText = (s = '') =>
  String(s)
    .toLowerCase()
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#039;/g, "'")
    .replace(/[(\[]\s*from\s[^)\]]*[)\]]/gi, '')
    .replace(/[(\[].*?(version|remaster|single|ost|soundtrack|motion picture|feat\.?|ft\.?).*?[)\]]/gi, '')
    .replace(/\b(feat\.?|ft\.?)\b.*$/gi, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();

export const primaryArtistKey = (song = {}) => {
  const first =
    (Array.isArray(song.primaryArtists) && song.primaryArtists[0]) ||
    String(song.artist || '').split(',')[0] ||
    '';
  return normalizeText(first);
};

export const songIdentityKey = (song = {}) => {
  const t = normalizeText(song.title || '');
  const a = primaryArtistKey(song);
  return t ? `${t}::${a}` : String(song.id || '');
};

export const isCompilationAlbum = (album = '') => {
  const a = String(album || '').trim();
  return Boolean(a && COMPILATION_ALBUM_RE.test(a));
};

export const isUnofficialTrack = (song = {}) => {
  const title = String(song.title || '');
  const album = String(song.album || '');
  const names = [
    ...(song.primaryArtists || []),
    ...(song.allArtists || []),
    ...String(song.artist || '').split(','),
  ].map((x) => String(x || '').trim().toLowerCase()).filter(Boolean);

  if (names.some((n) => JUNK_ARTISTS.has(n))) return true;
  if (UNOFFICIAL_VERSION_RE.test(title)) return true;
  if (/\b(karaoke|lofi|lo-fi|slowed|reverb|mashup|8d|ringtone|status)\b/i.test(album)) return true;
  return false;
};

export const isValidArtworkUrl = (url = '') => {
  const s = String(url || '').trim();
  if (!/^https?:\/\//i.test(s)) return false;
  if (/(ytimg\.com|youtube\.com|youtu\.be|ggpht\.com\/ytc)/i.test(s)) return false;
  if (/(default[_-]?art|placeholder|no[_-]?image|saavncdn\.com\/null|\/default\.jpg)/i.test(s)) return false;
  return true;
};

export const formatArtUrl = (url = '', large = false) => {
  if (!isValidArtworkUrl(url)) return '';
  const cleanUrl = String(url).trim().replace(/^http:/i, 'https:');
  return large
    ? cleanUrl.replace(/150x150|50x50/g, '500x500')
    : cleanUrl.replace(/500x500|50x50/g, '150x150');
};

let registry = null;
function loadRegistry() {
  if (registry) return registry;
  try {
    const raw = localStorage.getItem(ART_CACHE_KEY);
    registry = raw ? JSON.parse(raw) : { byId: {}, byAlbum: {}, byCanon: {} };
  } catch {
    registry = { byId: {}, byAlbum: {}, byCanon: {} };
  }
  registry.byId = registry.byId || {};
  registry.byAlbum = registry.byAlbum || {};
  registry.byCanon = registry.byCanon || {};
  return registry;
}

let saveTimer = null;
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      const reg = loadRegistry();
      for (const bucket of ['byId', 'byAlbum', 'byCanon']) {
        const keys = Object.keys(reg[bucket]);
        if (keys.length > MAX_CACHE_ENTRIES) {
          keys.slice(0, keys.length - MAX_CACHE_ENTRIES).forEach((k) => delete reg[bucket][k]);
        }
      }
      localStorage.setItem(ART_CACHE_KEY, JSON.stringify(reg));
    } catch {}
  }, 500);
}

export function registerVerifiedSong(song) {
  if (!song?.id || song._taintedArtwork) return;
  if (isCompilationAlbum(song.album) || isUnofficialTrack(song)) return;
  const url = formatArtUrl(song.image, true);
  if (!url) return;

  const reg = loadRegistry();
  reg.byId[String(song.id)] = url;
  if (song.albumId) reg.byAlbum[`album:${song.albumId}`] = url;
  const canon = songIdentityKey(song);
  if (canon && canon.includes('::') && !canon.endsWith('::')) {
    if (!reg.byCanon[canon] || song.hasVerifiedLabel) reg.byCanon[canon] = url;
  }
  scheduleSave();
}

export function resolveSongArtwork(item, large = false) {
  if (!item) return '';
  if (item._isLocal) return item.image || '';
  const reg = loadRegistry();

  // Artist object (distinct from album/song to prevent ID collisions)
  if (item._kind === 'artist' || (item.role && !item.streamUrl && !item.album)) {
    return isValidArtworkUrl(item.image) ? formatArtUrl(item.image, large) : '';
  }

  // Album object
  if (!item.streamUrl) {
    const albKey = item.id ? `album:${item.id}` : '';
    if (albKey && reg.byAlbum[albKey]) return formatArtUrl(reg.byAlbum[albKey], large);
    if (isCompilationAlbum(item.title || item.album)) return '';
    return isValidArtworkUrl(item.image) ? formatArtUrl(item.image, large) : '';
  }

  const isComp = isCompilationAlbum(item.album);
  const canon = songIdentityKey(item);
  if (item.id && reg.byId[String(item.id)]) return formatArtUrl(reg.byId[String(item.id)], large);
  if (!isComp && item.albumId && reg.byAlbum[`album:${item.albumId}`]) {
    return formatArtUrl(reg.byAlbum[`album:${item.albumId}`], large);
  }
  if (!isComp && !item._taintedArtwork && isValidArtworkUrl(item.image)) {
    registerVerifiedSong(item);
    return formatArtUrl(item.image, large);
  }
  if (canon && reg.byCanon[canon]) return formatArtUrl(reg.byCanon[canon], large);
  return '';
}

export function sanitizeFeedArtwork(songs = []) {
  if (!Array.isArray(songs) || !songs.length) return [];
  const imgGroups = new Map();
  for (const s of songs) {
    const u = formatArtUrl(s?.image, true);
    if (!u) continue;
    if (!imgGroups.has(u)) imgGroups.set(u, { albums: new Set(), artists: new Set() });
    const g = imgGroups.get(u);
    if (s.albumId || s.album) g.albums.add(String(s.albumId || normalizeText(s.album)));
    const a = primaryArtistKey(s);
    if (a) g.artists.add(a);
  }

  const sharedPosters = new Set();
  for (const [u, g] of imgGroups.entries()) {
    if (g.albums.size >= 2 && g.artists.size >= 2) sharedPosters.add(u);
  }

  const byCanon = new Map();
  for (const raw of songs) {
    if (!raw?.id || !raw?.streamUrl) continue;
    const rawUrl = formatArtUrl(raw.image, true);
    const isComp = isCompilationAlbum(raw.album);
    const tainted = Boolean(isComp || (rawUrl && sharedPosters.has(rawUrl)));
    const candidate = { ...raw, isCompilation: isComp, _taintedArtwork: tainted };

    if (!tainted && isValidArtworkUrl(candidate.image) && !isUnofficialTrack(candidate)) {
      registerVerifiedSong(candidate);
    }

    const key = songIdentityKey(candidate);
    const existing = byCanon.get(key);
    if (!existing) {
      byCanon.set(key, candidate);
      continue;
    }

    const scoreCopy = (x) =>
      (x.isCompilation ? -100 : 45) +
      (x._taintedArtwork ? -60 : 25) +
      (isUnofficialTrack(x) ? -50 : 20) +
      (x.hasVerifiedLabel ? 12 : 0) +
      Math.min(20, Math.log10((Number(x.playCount) || 0) + 1) * 3);

    if (scoreCopy(candidate) > scoreCopy(existing)) byCanon.set(key, candidate);
  }

  return Array.from(byCanon.values()).map((s) => ({
    ...s,
    image: resolveSongArtwork(s, true),
  }));
}