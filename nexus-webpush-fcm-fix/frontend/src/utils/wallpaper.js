const WALLPAPER_KEY = 'nexus_custom_wallpaper';

export function loadCustomWallpaper() {
  try {
    const raw = localStorage.getItem(WALLPAPER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.dataUrl) {
      return {
        dataUrl: parsed.dataUrl,
        dim: typeof parsed.dim === 'number' ? parsed.dim : 0.55
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCustomWallpaper(wallpaper) {
  try {
    if (!wallpaper?.dataUrl) {
      localStorage.removeItem(WALLPAPER_KEY);
    } else {
      localStorage.setItem(WALLPAPER_KEY, JSON.stringify(wallpaper));
    }
    window.dispatchEvent(new CustomEvent('nexus:wallpaper-changed'));
  } catch {
    throw new Error('Image is too large for browser storage. Try a smaller photo.');
  }
}

export function compressWallpaperFile(file, maxSide = 1600, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
