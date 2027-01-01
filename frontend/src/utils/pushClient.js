import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { apiFetch } from '../api/client.js';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function subscribeNativeFcm({ disguised = false, notifText = 'A new song was added', promptPermission = true } = {}) {
  let permStatus = await PushNotifications.checkPermissions();
  if (permStatus.receive !== 'granted') {
    if (!promptPermission) return { ok: false, reason: 'Permission not granted yet.' };
    permStatus = await PushNotifications.requestPermissions();
  }
  if (permStatus.receive !== 'granted') {
    return { ok: false, reason: 'Permission denied. Enable notifications in Android App Info.' };
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    const timer = setTimeout(() => {
      finish({ ok: false, reason: 'Timed out waiting for Firebase push token.' });
    }, 12000);

    PushNotifications.addListener('registration', async (tokenObj) => {
      clearTimeout(timer);
      const token = tokenObj?.value;
      if (!token) {
        finish({ ok: false, reason: 'Empty FCM token received.' });
        return;
      }
      try {
        await apiFetch('/api/account/push/subscribe', {
          method: 'POST',
          body: JSON.stringify({
            subscription: {
              endpoint: `fcm://${token}`,
              keys: { p256dh: 'fcm', auth: 'fcm' }
            },
            disguised: Boolean(disguised),
            notifText: notifText || 'A new song was added'
          })
        });
        finish({ ok: true, native: true, token });
      } catch (err) {
        finish({ ok: false, reason: err?.message || 'Could not save push token on server.' });
      }
    });

    PushNotifications.addListener('registrationError', (err) => {
      clearTimeout(timer);
      finish({ ok: false, reason: err?.error || 'Firebase registration failed.' });
    });

    PushNotifications.register().catch((err) => {
      clearTimeout(timer);
      finish({ ok: false, reason: err?.message || 'Could not register for push notifications.' });
    });
  });
}

export async function subscribeToWebPush({ disguised = false, notifText = 'A new song was added', promptPermission = true } = {}) {
  if (typeof window !== 'undefined' && Capacitor.isNativePlatform()) {
    return subscribeNativeFcm({ disguised, notifText, promptPermission });
  }

  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { ok: false, reason: 'Push notifications are not supported in this browser.' };
  }

  let permission = Notification.permission;
  if (permission !== 'granted') {
    if (!promptPermission) return { ok: false, reason: 'Permission not granted yet.' };
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    return { ok: false, reason: 'Permission denied. Enable notifications in browser or Android App Info.' };
  }

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { publicKey } = await apiFetch('/api/account/push/vapid-key');
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey)
    });
  }

  await apiFetch('/api/account/push/subscribe', {
    method: 'POST',
    body: JSON.stringify({
      subscription: sub.toJSON(),
      disguised: Boolean(disguised),
      notifText: notifText || 'A new song was added'
    })
  });

  return { ok: true, subscription: sub };
}

export async function sendTestWebPush() {
  return apiFetch('/api/account/push/test', { method: 'POST' });
}
