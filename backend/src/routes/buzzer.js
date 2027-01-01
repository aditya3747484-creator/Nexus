import { Router } from 'express';
import { requireMessagingUser } from '../middleware/session.js';
import { getPartnerUser } from '../utils/partner.js';
import { sendPushToUser } from '../services/webPush.js';

export const buzzerRouter = Router();
buzzerRouter.use(requireMessagingUser);

// Track which users have their buzzer armed (enabled) and any active ring
const enabledByUser = new Map(); // userId -> boolean
const activeRings = new Map();   // targetUserId -> { fromUserId, fromName, startedAt }
const pendingSpeechByUser = new Map(); // targetUserId -> { text, fromName, sentAt }

function clearRing(targetUserId) {
  activeRings.delete(targetUserId);
}

function serializeRing(ring) {
  if (!ring) return null;
  return {
    fromUserId: ring.fromUserId,
    fromName: ring.fromName,
    startedAt: ring.startedAt
  };
}

// GET /api/buzzer/status — Check my buzzer state, partner's buzzer state, and any active ring
buzzerRouter.get('/status', async (req, res, next) => {
  try {
    const partner = await getPartnerUser(req.user.id);
    const myId = req.user.id;
    const partnerId = partner?.id || null;

    const myRing = activeRings.get(myId) || null;
    const partnerRing = partnerId ? activeRings.get(partnerId) || null : null;

    return res.json({
      myEnabled: Boolean(enabledByUser.get(myId)),
      partnerEnabled: partnerId ? Boolean(enabledByUser.get(partnerId)) : false,
      partnerName: partner?.displayName || partner?.username || 'Partner',
      incomingRing: serializeRing(myRing),
      outgoingRing: serializeRing(partnerRing)
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/buzzer/toggle — Arm or disarm your own account's buzzer
buzzerRouter.post('/toggle', async (req, res, next) => {
  try {
    const enabled = Boolean(req.body?.enabled);
    const myId = req.user.id;
    enabledByUser.set(myId, enabled);

    if (!enabled) clearRing(myId);

    const partner = await getPartnerUser(myId);
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${myId}`).emit('buzzer:state', { userId: myId, enabled });
      if (partner?.id) {
        io.to(`user:${partner.id}`).emit('buzzer:state', { userId: myId, enabled });
      }
      if (!enabled) {
        io.to(`user:${myId}`).emit('buzzer:stop', { targetUserId: myId });
        if (partner?.id) io.to(`user:${partner.id}`).emit('buzzer:stop', { targetUserId: myId });
      }
    }

    return res.json({ ok: true, enabled });
  } catch (err) {
    return next(err);
  }
});

// POST /api/buzzer/ring — Ring continuously until someone presses Stop Buzzer (NO auto-stop!)
buzzerRouter.post('/ring', async (req, res, next) => {
  try {
    const partner = await getPartnerUser(req.user.id);
    if (!partner?.id) {
      return res.status(404).json({ error: 'No partner account found.' });
    }
    if (!enabledByUser.get(partner.id)) {
      return res.status(409).json({ error: `${partner.displayName || 'Partner'} has not enabled their buzzer yet.` });
    }

    const fromName = req.user.displayName || req.user.username || 'Partner';
    const io = req.app.get('io');

    const ringObj = {
      fromUserId: req.user.id,
      fromName,
      startedAt: new Date().toISOString()
    };
    activeRings.set(partner.id, ringObj);

    const payload = serializeRing(ringObj);
    if (io) {
      io.to(`user:${partner.id}`).emit('buzzer:ring', payload);
      io.to(`user:${req.user.id}`).emit('buzzer:outgoing', payload);
    }

    // Fire high-priority Web Push so locked/background phones wake up & chime
    sendPushToUser(partner.id, {
      title: `🚨 BUZZER • ${fromName}`,
      body: `${fromName} is buzzing you to come to Chat right now!`,
      tag: 'nexus-buzzer',
      url: '/?buzzer=1'
    }).catch(() => {});

    return res.json({ ok: true, ring: payload });
  } catch (err) {
    return next(err);
  }
});

// POST /api/buzzer/stop — Stop ringing (only stops when manually pressed)
buzzerRouter.post('/stop', async (req, res, next) => {
  try {
    const partner = await getPartnerUser(req.user.id);
    const myId = req.user.id;
    const partnerId = partner?.id || null;

    clearRing(myId);
    if (partnerId) clearRing(partnerId);

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${myId}`).emit('buzzer:stop', { stoppedBy: myId });
      if (partnerId) io.to(`user:${partnerId}`).emit('buzzer:stop', { stoppedBy: myId });
    }

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// POST /api/buzzer/say — Print a live message in your partner's miss Nat speech bubble
buzzerRouter.post('/say', async (req, res, next) => {
  try {
    const text = String(req.body?.text || '').trim().slice(0, 140);
    if (!text) return res.status(400).json({ error: 'Message cannot be empty.' });

    const partner = await getPartnerUser(req.user.id);
    const io = req.app.get('io');
    const payload = {
      text,
      fromUserId: req.user.id,
      fromName: req.user.displayName || req.user.username || 'Partner',
      sentAt: new Date().toISOString()
    };

    if (partner?.id) {
      pendingSpeechByUser.set(partner.id, payload);
      if (io) {
        io.to(`user:${partner.id}`).emit('missnat:say', payload);
      }
    }

    return res.json({ ok: true, deliveredToPartner: Boolean(partner?.id), ...payload });
  } catch (err) {
    return next(err);
  }
});

// GET /api/buzzer/say/pending — Fetch & clear any waiting miss Nat message for this user
buzzerRouter.get('/say/pending', (req, res) => {
  const pending = pendingSpeechByUser.get(req.user.id) || null;
  if (pending) {
    pendingSpeechByUser.delete(req.user.id);
    const ageMs = Date.now() - new Date(pending.sentAt).getTime();
    if (Number.isFinite(ageMs) && ageMs < 6 * 60 * 60 * 1000) {
      return res.json({ ok: true, message: pending });
    }
  }
  return res.json({ ok: true, message: null });
});
