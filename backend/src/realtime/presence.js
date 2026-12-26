import { pool } from '../db/pool.js';
import { getPairKey } from '../utils/partner.js';
import { registerGamesHandlers } from './games.js';

// Map<userId, Map<socketId, { away: boolean }>>
const activeSocketsByUser = new Map();
// Map<userId, NodeJS.Timeout>
const offlineTimers = new Map();
// Map<userId, NodeJS.Timeout>
const typingTimers = new Map();

const DISCONNECT_GRACE_MS = 2500;
const TYPING_TIMEOUT_MS = 4500;
const sharedMusicStates = new Map();
const sharedJellyfinStates = new Map();
const sharedNextubeStates = new Map();

const STATUS_META = {
  active: { emoji: '🟢', label: 'Active Now' },
  away: { emoji: '🌙', label: 'Away' },
  busy: { emoji: '🔴', label: 'Busy' },
  dnd: { emoji: '🚫', label: 'Do Not Disturb' },
  studying: { emoji: '📚', label: 'Studying' },
  working: { emoji: '💻', label: 'Working' },
  gaming: { emoji: '🎮', label: 'Gaming' },
  sleeping: { emoji: '😴', label: 'Sleeping' },
  vacation: { emoji: '🏖️', label: 'On Vacation' },
  invisible: { emoji: '⚫', label: 'Invisible' },
  custom: { emoji: '✏️', label: 'Custom Status' }
};

export function resolveAvailabilityRow(row) {
  const defaultKey = row?.default_status && STATUS_META[row.default_status] ? row.default_status : 'active';
  const rawKey = row?.presence_status && STATUS_META[row.presence_status] ? row.presence_status : defaultKey;
  const expiresAt = row?.status_expires_at ? new Date(row.status_expires_at).getTime() : null;
  const isExpired = Boolean(expiresAt && expiresAt <= Date.now());
  const effectiveKey = isExpired ? defaultKey : rawKey;
  const meta = STATUS_META[effectiveKey] || STATUS_META.active;
  return {
    key: effectiveKey,
    emoji: !isExpired && row?.status_emoji ? row.status_emoji : meta.emoji,
    label: !isExpired && effectiveKey === 'custom' && row?.status_text ? row.status_text : meta.label,
    text: !isExpired && row?.status_text ? row.status_text : null,
    expiresAt: !isExpired && row?.status_expires_at ? row.status_expires_at : null,
    defaultStatus: defaultKey
  };
}

async function getUserPrivacyAndPartner(userId) {
  const { rows } = await pool.query(
    `SELECT
       u.id,
       COALESCE(us.share_online_status, TRUE) AS share_online_status,
       COALESCE(us.share_typing_indicator, TRUE) AS share_typing_indicator,
       COALESCE(us.share_last_seen, TRUE) AS share_last_seen,
       COALESCE(us.share_custom_status, TRUE) AS share_custom_status,
       COALESCE(us.presence_visibility, 'everyone') AS presence_visibility,
       COALESCE(us.invisible_mode, FALSE) AS invisible_mode,
       uls.presence_status,
       uls.status_expires_at,
       uls.default_status,
       p.id AS partner_id
     FROM users u
     LEFT JOIN user_settings us ON us.user_id = u.id
     LEFT JOIN user_live_status uls ON uls.user_id = u.id
     LEFT JOIN users p ON p.id = u.partner_id AND p.role = 'user' AND p.is_active = TRUE
     WHERE u.id = $1`,
    [userId]
  );
  return rows[0] || null;
}

function isPresenceHidden(row) {
  if (!row) return true;
  const avail = resolveAvailabilityRow(row);
  return Boolean(
    !row.share_online_status ||
    row.invisible_mode ||
    row.presence_visibility === 'nobody' ||
    avail.key === 'invisible'
  );
}

export function isUserConnected(userId) {
  const map = activeSocketsByUser.get(userId);
  if (!map || map.size === 0) return false;
  for (const state of map.values()) {
    if (!state.away) return true;
  }
  return false;
}

export async function getPartnerPresence(partnerId) {
  const { rows } = await pool.query(
    `SELECT
       u.last_seen_at,
       COALESCE(us.share_online_status, TRUE) AS share_online_status,
       COALESCE(us.share_last_seen, TRUE) AS share_last_seen,
       COALESCE(us.share_custom_status, TRUE) AS share_custom_status,
       COALESCE(us.presence_visibility, 'everyone') AS presence_visibility,
       COALESCE(us.invisible_mode, FALSE) AS invisible_mode,
       uls.presence_status,
       uls.status_emoji,
       uls.status_text,
       uls.status_expires_at,
       uls.default_status
     FROM users u
     LEFT JOIN user_settings us ON us.user_id = u.id
     LEFT JOIN user_live_status uls ON uls.user_id = u.id
     WHERE u.id = $1`,
    [partnerId]
  );
  const row = rows[0];
  if (!row) {
    return { isOnline: false, lastSeenAt: null, hidden: true, availability: null };
  }
  const hidden = isPresenceHidden(row);
  const avail = resolveAvailabilityRow(row);
  const canShowStatus = row.share_custom_status && row.presence_visibility !== 'nobody' && !row.invisible_mode && avail.key !== 'invisible';
  const canShowLastSeen = !hidden && row.share_last_seen;
  return {
    isOnline: hidden ? false : isUserConnected(partnerId),
    lastSeenAt: canShowLastSeen ? row.last_seen_at : null,
    hidden,
    availability: canShowStatus ? avail : null
  };
}

function scheduleOfflineIfInactive(io, userId) {
  if (isUserConnected(userId)) return;
  if (offlineTimers.has(userId)) return;

  const timer = setTimeout(async () => {
    offlineTimers.delete(userId);
    if (isUserConnected(userId)) return;

    try {
      const { rows } = await pool.query(
        'UPDATE users SET last_seen_at = NOW() WHERE id = $1 RETURNING last_seen_at',
        [userId]
      );
      const lastSeenAt = rows[0]?.last_seen_at || new Date().toISOString();
      const info = await getUserPrivacyAndPartner(userId);
      if (info?.partner_id) {
        io.to(`user:${info.partner_id}`).emit('typing:update', {
          userId,
          isTyping: false
        });
        if (!isPresenceHidden(info)) {
          io.to(`user:${info.partner_id}`).emit('presence:update', {
            userId,
            isOnline: false,
            lastSeenAt: info.share_last_seen ? lastSeenAt : null
          });
        }
      }
    } catch {
      // Ignore
    }
  }, DISCONNECT_GRACE_MS);

  offlineTimers.set(userId, timer);
}

function markOnlineNow(io, userId) {
  if (offlineTimers.has(userId)) {
    clearTimeout(offlineTimers.get(userId));
    offlineTimers.delete(userId);
  }
  getUserPrivacyAndPartner(userId)
    .then((info) => {
      if (info?.partner_id && !isPresenceHidden(info)) {
        io.to(`user:${info.partner_id}`).emit('presence:update', {
          userId,
          isOnline: true,
          lastSeenAt: null
        });
      }
    })
    .catch(() => {});
}

export function registerPresenceHandlers(io, socket) {
  const userId = socket.user.id;
  if (socket.user.role !== 'user') return;

  const wasOffline = !isUserConnected(userId);
  let sockets = activeSocketsByUser.get(userId);
  if (!sockets) {
    sockets = new Map();
    activeSocketsByUser.set(userId, sockets);
  }
  sockets.set(socket.id, { away: false });

  if (offlineTimers.has(userId)) {
    clearTimeout(offlineTimers.get(userId));
    offlineTimers.delete(userId);
  }

  if (wasOffline) {
    markOnlineNow(io, userId);
  }

  registerGamesHandlers(io, socket);

  socket.on('presence:away', () => {
    const userSockets = activeSocketsByUser.get(userId);
    if (userSockets && userSockets.has(socket.id)) {
      userSockets.set(socket.id, { away: true });
    }
    scheduleOfflineIfInactive(io, userId);
  });

  socket.on('presence:active', () => {
    const wasDown = !isUserConnected(userId);
    const userSockets = activeSocketsByUser.get(userId);
    if (userSockets && userSockets.has(socket.id)) {
      userSockets.set(socket.id, { away: false });
    }
    if (offlineTimers.has(userId)) {
      clearTimeout(offlineTimers.get(userId));
      offlineTimers.delete(userId);
    }
    if (wasDown) {
      markOnlineNow(io, userId);
    }
  });

  socket.on('presence:heartbeat', async () => {
    try {
      await pool.query('UPDATE users SET last_seen_at = NOW() WHERE id = $1', [userId]);
    } catch {
      // Ignore transient heartbeat errors
    }
  });

  socket.on('typing:start', async () => {
    try {
      const info = await getUserPrivacyAndPartner(userId);
      if (!info?.partner_id || !info.share_typing_indicator) return;

      io.to(`user:${info.partner_id}`).emit('typing:update', {
        userId,
        isTyping: true
      });

      if (typingTimers.has(userId)) {
        clearTimeout(typingTimers.get(userId));
      }
      typingTimers.set(
        userId,
        setTimeout(() => {
          typingTimers.delete(userId);
          io.to(`user:${info.partner_id}`).emit('typing:update', {
            userId,
            isTyping: false
          });
        }, TYPING_TIMEOUT_MS)
      );
    } catch {
      // Ignore
    }
  });

  socket.on('typing:stop', async () => {
    if (typingTimers.has(userId)) {
      clearTimeout(typingTimers.get(userId));
      typingTimers.delete(userId);
    }
    try {
      const info = await getUserPrivacyAndPartner(userId);
      if (!info?.partner_id || !info.share_typing_indicator) return;
      io.to(`user:${info.partner_id}`).emit('typing:update', {
        userId,
        isTyping: false
      });
    } catch {
      // Ignore
    }
  });

  socket.on('music:sync', async (payload) => {
    try {
      if (!payload || typeof payload !== 'object') return;
      const info = await getUserPrivacyAndPartner(userId);
      const pairKey = getPairKey(userId, info?.partner_id);
      const state = {
        track: payload.track || null,
        isPlaying: Boolean(payload.isPlaying),
        positionSec: Number(payload.positionSec) || 0,
        updatedAt: Number(payload.updatedAt) || Date.now(),
        senderId: userId,
        senderSocketId: socket.id
      };
      sharedMusicStates.set(pairKey, state);
      socket.to(`user:${userId}`).emit('music:sync_state', state);
      if (info?.partner_id) {
        io.to(`user:${info.partner_id}`).emit('music:sync_state', state);
      }
    } catch {
      // Ignore
    }
  });

  socket.on('music:request_sync', async () => {
    try {
      const info = await getUserPrivacyAndPartner(userId);
      const pairKey = getPairKey(userId, info?.partner_id);
      const state = sharedMusicStates.get(pairKey);
      if (state && state.track) {
        socket.emit('music:sync_state', state);
      }
    } catch {
      // Ignore
    }
  });

  socket.on('jellyfin:sync', async (payload) => {
    try {
      if (!payload || typeof payload !== 'object') return;
      const info = await getUserPrivacyAndPartner(userId);
      const pairKey = getPairKey(userId, info?.partner_id);
      if (payload.closed) {
        sharedJellyfinStates.delete(pairKey);
        if (info?.partner_id) {
          io.to(`user:${info.partner_id}`).emit('jellyfin:sync_state', {
            closed: true,
            senderId: userId,
            updatedAt: Date.now()
          });
        }
        return;
      }
      const state = {
        item: payload.item || null,
        transcode: Boolean(payload.transcode),
        isPlaying: Boolean(payload.isPlaying),
        positionSec: Number(payload.positionSec) || 0,
        updatedAt: Number(payload.updatedAt) || Date.now(),
        senderId: userId
      };
      sharedJellyfinStates.set(pairKey, state);
      if (info?.partner_id) {
        io.to(`user:${info.partner_id}`).emit('jellyfin:sync_state', state);
      }
    } catch {
      // Ignore
    }
  });

  socket.on('jellyfin:request_sync', async () => {
    try {
      const info = await getUserPrivacyAndPartner(userId);
      const pairKey = getPairKey(userId, info?.partner_id);
      const state = sharedJellyfinStates.get(pairKey);
      if (state && state.item) {
        socket.emit('jellyfin:sync_state', state);
      }
    } catch {
      // Ignore
    }
  });

  socket.on('nextube:sync', async (payload) => {
    try {
      if (!payload || typeof payload !== 'object') return;
      const info = await getUserPrivacyAndPartner(userId);
      const pairKey = getPairKey(userId, info?.partner_id);
      if (payload.closed) {
        sharedNextubeStates.delete(pairKey);
        const closedPayload = {
          closed: true,
          senderId: userId,
          senderSocketId: socket.id,
          updatedAt: Date.now()
        };
        socket.to(`user:${userId}`).emit('nextube:sync_state', closedPayload);
        if (info?.partner_id) {
          io.to(`user:${info.partner_id}`).emit('nextube:sync_state', closedPayload);
        }
        return;
      }
      const state = {
        video: payload.video || null,
        isPlaying: Boolean(payload.isPlaying),
        positionSec: Number(payload.positionSec) || 0,
        updatedAt: Number(payload.updatedAt) || Date.now(),
        senderId: userId,
        senderSocketId: socket.id
      };
      sharedNextubeStates.set(pairKey, state);
      socket.to(`user:${userId}`).emit('nextube:sync_state', state);
      if (info?.partner_id) {
        io.to(`user:${info.partner_id}`).emit('nextube:sync_state', state);
      }
    } catch {
      // Ignore
    }
  });

  socket.on('nextube:request_sync', async () => {
    try {
      const info = await getUserPrivacyAndPartner(userId);
      const pairKey = getPairKey(userId, info?.partner_id);
      const state = sharedNextubeStates.get(pairKey);
      if (state && state.video) {
        socket.emit('nextube:sync_state', state);
      }
    } catch {
      // Ignore
    }
  });

  socket.on('soundboard:play', async (payload) => {
    try {
      if (!payload?.clipId) return;
      const evt = {
        clipId: Number(payload.clipId),
        name: String(payload.name || '').slice(0, 80),
        emoji: String(payload.emoji || '🔊').slice(0, 16),
        senderId: userId,
        senderSocketId: socket.id
      };
      socket.to(`user:${userId}`).emit('soundboard:played', evt);
      const info = await getUserPrivacyAndPartner(userId);
      if (info?.partner_id) {
        io.to(`user:${info.partner_id}`).emit('soundboard:played', evt);
      }
    } catch {
      // Ignore
    }
  });

  socket.on('emoji:burst', async (payload) => {
    try {
      const emoji = String(payload?.emoji || '').trim().slice(0, 16);
      if (!emoji) return;
      const evt = {
        emoji,
        source: String(payload?.source || 'reaction').slice(0, 40),
        senderId: userId,
        senderSocketId: socket.id
      };
      socket.to(`user:${userId}`).emit('emoji:burst', evt);
      const info = await getUserPrivacyAndPartner(userId);
      if (info?.partner_id) {
        io.to(`user:${info.partner_id}`).emit('emoji:burst', evt);
      }
    } catch {
      // Ignore
    }
  });

  socket.on('disconnect', () => {
    const userSockets = activeSocketsByUser.get(userId);
    if (userSockets) {
      userSockets.delete(socket.id);
      if (userSockets.size === 0) {
        activeSocketsByUser.delete(userId);
      }
    }

    if (typingTimers.has(userId)) {
      clearTimeout(typingTimers.get(userId));
      typingTimers.delete(userId);
    }

    scheduleOfflineIfInactive(io, userId);
  });
}
