import { apiFetch } from '../api/client.js';

export function getDisguiseStorageKey(userId) {
  return `nexus_disguise_${userId || 'default'}`;
}

export function loadDisguiseSettings(userId) {
  try {
    const raw = localStorage.getItem(getDisguiseStorageKey(userId));
    if (!raw) {
      return {
        enabled: false,
        app: 'music',
        code: 7,
        secretChatPin: '',
        disguisedNotifications: false,
        notifText: 'A new song was added'
      };
    }
    const parsed = JSON.parse(raw);
    const num = Number.parseInt(parsed?.code, 10);
    return {
      enabled: Boolean(parsed?.enabled),
      app: parsed?.app === 'music' ? 'music' : 'music',
      code: Number.isFinite(num) && num >= 1 && num <= 20 ? num : 7,
      secretChatPin: /^\d{6}$/.test(String(parsed?.secretChatPin || '')) ? String(parsed.secretChatPin) : '',
      disguisedNotifications:
        typeof parsed?.disguisedNotifications === 'boolean'
          ? parsed.disguisedNotifications
          : Boolean(parsed?.enabled),
      notifText:
        typeof parsed?.notifText === 'string' && parsed.notifText.trim()
          ? parsed.notifText.trim().slice(0, 100)
          : 'A new song was added'
    };
  } catch {
    return {
      enabled: false,
      app: 'music',
      code: 7,
      secretChatPin: '',
      disguisedNotifications: false,
      notifText: 'A new song was added'
    };
  }
}

export function saveDisguiseSettings(userId, next, { syncRemote = true } = {}) {
  const num = Number.parseInt(next?.code, 10);
  const pinStr = String(next?.secretChatPin || '').replace(/\D/g, '');
  const payload = {
    enabled: Boolean(next?.enabled),
    app: next?.app === 'music' ? 'music' : 'music',
    code: Number.isFinite(num) && num >= 1 && num <= 20 ? num : 7,
    secretChatPin: /^\d{6}$/.test(pinStr) ? pinStr : '',
    disguisedNotifications: Boolean(next?.disguisedNotifications),
    notifText:
      typeof next?.notifText === 'string' && next.notifText.trim()
        ? next.notifText.trim().slice(0, 100)
        : 'A new song was added'
  };
  localStorage.setItem(getDisguiseStorageKey(userId), JSON.stringify(payload));
  window.dispatchEvent(new CustomEvent('nexus-disguise-changed', { detail: payload }));
  if (syncRemote && userId) {
    apiFetch('/api/account/preferences', {
      method: 'PUT',
      body: JSON.stringify({ disguise: payload })
    }).catch(() => {});
  }
  return payload;
}
