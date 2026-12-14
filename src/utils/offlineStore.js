const DB_NAME = 'vibez_offline_audio_v1';
const STORE_NAME = 'tracks';
const META_KEY = 'vibez_offline_meta_v1';

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Offline storage is unavailable on this device.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open offline storage.'));
  });
}

export function loadOfflineTracksMeta() {
  try {
    return JSON.parse(localStorage.getItem(META_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveOfflineTracksMeta(list) {
  try { localStorage.setItem(META_KEY, JSON.stringify(list)); } catch {}
}

function readAudioDuration(blob) {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(blob);
      const a = new Audio();
      const done = (val) => {
        URL.revokeObjectURL(url);
        resolve(val);
      };
      a.preload = 'metadata';
      a.onloadedmetadata = () => done(isFinite(a.duration) ? Math.round(a.duration) : 0);
      a.onerror = () => done(0);
      a.src = url;
    } catch {
      resolve(0);
    }
  });
}

async function putBlob(id, blob) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({ id, blob });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Insufficient storage space.'));
  });
}

export async function importLocalAudioFile(file) {
  if (!file) throw new Error('No file selected');
  const existing = loadOfflineTracksMeta();
  const dup = existing.find((t) => t.fileName === file.name && t.fileSize === file.size);
  if (dup) return { duplicate: true, track: dup };

  const baseName = file.name.replace(/\.[^/.]+$/, '').trim();
  const duration = await readAudioDuration(file);
  const id = `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const meta = {
    id,
    title: baseName || 'Local Audio',
    artist: 'Local Device',
    album: 'Downloads',
    duration,
    language: '',
    year: '',
    image: '',
    fileName: file.name,
    fileSize: file.size,
    mimeType: file.type || 'audio/mpeg',
    addedAt: Date.now(),
    _isLocal: true,
    streamUrl: `offline://${id}`,
  };

  await putBlob(id, file);
  saveOfflineTracksMeta([meta, ...existing]);
  return { duplicate: false, track: meta };
}

// Authorized download only — never called on unlicensed streaming URLs
export async function downloadAuthorizedTrack(song, onProgress = () => {}) {
  if (!song?.downloadPermitted || !song?.downloadUrl) {
    throw new Error('This provider does not permit offline downloads for this track.');
  }
  const existing = loadOfflineTracksMeta();
  const dup = existing.find((t) => t.sourceId === song.id);
  if (dup) return { duplicate: true, track: dup };

  const res = await fetch(song.downloadUrl);
  if (!res.ok) throw new Error(`Download failed (${res.status}).`);

  const total = Number(res.headers.get('content-length') || 0);
  let blob;
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      if (total > 0) onProgress(Math.min(100, Math.round((received / total) * 100)));
    }
    blob = new Blob(chunks, { type: res.headers.get('content-type') || 'audio/mpeg' });
  } else {
    blob = await res.blob();
    onProgress(100);
  }

  const id = `dl_${song.id}`;
  const duration = song.duration || (await readAudioDuration(blob));
  const meta = {
    id,
    sourceId: song.id,
    title: song.title || 'Downloaded Track',
    artist: song.artist || 'Unknown Artist',
    album: song.album || 'Downloads',
    duration,
    language: song.language || '',
    year: song.year || '',
    image: song.image || '',
    fileSize: blob.size,
    addedAt: Date.now(),
    _isLocal: true,
    streamUrl: `offline://${id}`,
  };

  await putBlob(id, blob);
  saveOfflineTracksMeta([meta, ...existing]);
  return { duplicate: false, track: meta };
}

const blobUrlCache = new Map();

export async function resolveOfflineBlobUrl(trackId) {
  if (blobUrlCache.has(trackId)) return blobUrlCache.get(trackId);
  const db = await openDb();
  const rec = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(trackId);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  if (!rec?.blob) return '';
  const url = URL.createObjectURL(rec.blob);
  blobUrlCache.set(trackId, url);
  return url;
}

export async function removeOfflineTrack(trackId) {
  const prev = blobUrlCache.get(trackId);
  if (prev) {
    URL.revokeObjectURL(prev);
    blobUrlCache.delete(trackId);
  }
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(trackId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
  const next = loadOfflineTracksMeta().filter((t) => t.id !== trackId);
  saveOfflineTracksMeta(next);
  return next;
}