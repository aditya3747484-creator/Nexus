export function getDisguiseStorageKey(userId) {
  return `nexus_disguise_${userId || 'default'}`;
}

export function loadDisguiseSettings(userId) {
  try {
    const raw = localStorage.getItem(getDisguiseStorageKey(userId));
    if (!raw) return { enabled: false, app: 'music', code: 7 };
    const parsed = JSON.parse(raw);
    const num = Number.parseInt(parsed?.code, 10);
    return {
      enabled: Boolean(parsed?.enabled),
      app: parsed?.app === 'music' ? 'music' : 'music',
      code: Number.isFinite(num) && num >= 1 && num <= 20 ? num : 7
    };
  } catch {
    return { enabled: false, app: 'music', code: 7 };
  }
}

export function saveDisguiseSettings(userId, next) {
  const num = Number.parseInt(next?.code, 10);
  const payload = {
    enabled: Boolean(next?.enabled),
    app: next?.app === 'music' ? 'music' : 'music',
    code: Number.isFinite(num) && num >= 1 && num <= 20 ? num : 7
  };
  localStorage.setItem(getDisguiseStorageKey(userId), JSON.stringify(payload));
  window.dispatchEvent(new CustomEvent('nexus-disguise-changed', { detail: payload }));
  return payload;
}
