const colorCache = new Map();

const MOOD_FALLBACKS = {
  romantic: '176, 58, 94',
  sad: '54, 92, 148',
  party: '158, 66, 178',
  action: '188, 84, 42',
  devotional: '184, 118, 44',
  chill: '36, 128, 96',
};

function rgbToSat(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

export function extractDominantColor(imageUrl, mood = 'chill') {
  const fallback = MOOD_FALLBACKS[mood] || MOOD_FALLBACKS.chill;
  if (!imageUrl || typeof document === 'undefined') return Promise.resolve(fallback);
  if (colorCache.has(imageUrl)) return Promise.resolve(colorCache.get(imageUrl));

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const finish = (rgb) => {
      if (settled) return;
      settled = true;
      colorCache.set(imageUrl, rgb);
      resolve(rgb);
    };

    const timer = setTimeout(() => finish(fallback), 2500);

    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        const size = 28;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return finish(fallback);
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let rSum = 0, gSum = 0, bSum = 0, wSum = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
          if (a < 200) continue;
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          if (lum < 26 || lum > 230) continue;
          const sat = rgbToSat(r, g, b);
          const weight = 0.25 + sat * sat * 3.5;
          rSum += r * weight;
          gSum += g * weight;
          bSum += b * weight;
          wSum += weight;
        }

        if (wSum > 0) {
          const r = Math.min(220, Math.max(32, Math.round(rSum / wSum)));
          const g = Math.min(220, Math.max(32, Math.round(gSum / wSum)));
          const b = Math.min(220, Math.max(32, Math.round(bSum / wSum)));
          return finish(`${r}, ${g}, ${b}`);
        }
        finish(fallback);
      } catch {
        finish(fallback);
      }
    };

    img.onerror = () => {
      clearTimeout(timer);
      finish(fallback);
    };

    img.src = imageUrl;
  });
}