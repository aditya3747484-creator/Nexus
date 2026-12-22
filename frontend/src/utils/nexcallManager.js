import { Room, RoomEvent, Track, ExternalE2EEKeyProvider, isE2EESupported } from 'livekit-client';
import { loadCachedRelaySession, connectRelayWebSocket, DEFAULT_RELAY_URL } from './relayClient.js';
import { apiFetch } from '../api/client.js';

const UNSYNCED_LOGS_KEY = 'nexcall:unsynced_call_logs';
const TEMP_SESSION_KEY = 'nexcall:temp_session_state';
const CACHED_HISTORY_KEY = 'nexcall:cached_history';

async function getRelayBaseAndToken() {
  const session = await loadCachedRelaySession().catch(() => null);
  const relayUrl = String(session?.relayUrl || DEFAULT_RELAY_URL || '').replace(/\/+$/, '');
  const token = session?.token || '';
  return { relayUrl, token, session };
}

function readUnsyncedLogs() {
  try {
    const raw = localStorage.getItem(UNSYNCED_LOGS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveUnsyncedLog(entry) {
  try {
    const cur = readUnsyncedLogs().filter((x) => x.callId !== entry.callId);
    localStorage.setItem(UNSYNCED_LOGS_KEY, JSON.stringify([entry, ...cur].slice(0, 50)));
  } catch {
    // Ignore storage errors
  }
}

function cleanupTemporarySessionData() {
  try {
    sessionStorage.removeItem(TEMP_SESSION_KEY);
  } catch {}
}

function readSharedChatE2eeKeyMaterial() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('nexus_e2ee_enabled_') && localStorage.getItem(k) === '1') {
        const userId = k.replace('nexus_e2ee_enabled_', '');
        const rawJwk = localStorage.getItem(`nexus_e2ee_jwk_${userId}`);
        if (rawJwk) {
          const jwk = JSON.parse(rawJwk);
          if (jwk && typeof jwk.k === 'string' && jwk.k.length >= 16) {
            return jwk.k;
          }
        }
      }
    }
  } catch {}
  return null;
}

class NexCallManager {
  constructor() {
    this.listeners = new Set();
    this.room = null;
    this.durationTimer = null;
    this.pollTimer = null;
    this.disconnectWs = null;
    this.ringTimer = null;
    this.state = {
      status: 'idle', // 'idle' | 'outgoing' | 'incoming' | 'connecting' | 'connected' | 'ended'
      callId: null,
      conversationId: 'direct',
      roomName: null,
      callType: 'audio',
      partner: null,
      muted: false,
      cameraEnabled: false,
      facingMode: 'user',
      isMinimized: false,
      durationSec: 0,
      e2eeActive: false,
      connectionState: 'disconnected',
      error: '',
      localVideoTrack: null,
      screenShareEnabled: false,
      remoteVideoTrack: null,
      remoteAudioTracks: [],
      screenShareEnabled: false
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('nexus:call-signal', (ev) => this.handleSignal(ev.detail));
    }
  }

  startGlobalListener() {
    if (this.pollTimer) return () => {};
    let stopped = false;

    const init = async () => {
      const { relayUrl, token, session } = await getRelayBaseAndToken();
      if (stopped || !relayUrl || !token) return;

      if (!this.disconnectWs && session) {
        this.disconnectWs = connectRelayWebSocket(session);
      }

      const checkIncoming = async () => {
        if (stopped || (this.state.status !== 'idle' && this.state.status !== 'ended')) return;
        try {
          const res = await fetch(`${relayUrl}/relay/calls/incoming`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(4000)
          });
          if (!res.ok) return;
          const data = await res.json().catch(() => null);
          const inc = data?.incoming;
          if (inc?.call_id) {
            this.handleSignal({
              type: 'call:incoming',
              callId: inc.call_id,
              conversationId: inc.conversation_id,
              callerId: inc.caller_id,
              callerName: inc.caller_name || 'Partner',
              callerAvatarUrl: inc.caller_avatar_url || null,
              calleeId: inc.callee_id,
              callType: inc.call_type,
              roomName: inc.room_name,
              startedAt: inc.started_at
            });
          }
        } catch {}
      };

      checkIncoming();
      this.pollTimer = setInterval(checkIncoming, 3500);
    };

    init();
    return () => {
      stopped = true;
      if (this.pollTimer) {
        clearInterval(this.pollTimer);
        this.pollTimer = null;
      }
      if (this.disconnectWs) {
        this.disconnectWs();
        this.disconnectWs = null;
      }
    };
  }

  startRingtone() {
    if (this.ringTimer || typeof window === 'undefined') return;
    const playBeep = () => {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        [523.25, 659.25].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.001, now + idx * 0.18);
          gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.18 + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.18 + 0.35);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.18);
          osc.stop(now + idx * 0.18 + 0.38);
        });
        setTimeout(() => ctx.close().catch(() => {}), 900);
      } catch {}
    };
    playBeep();
    this.ringTimer = setInterval(playBeep, 2400);
  }

  stopRingtone() {
    if (this.ringTimer) {
      clearInterval(this.ringTimer);
      this.ringTimer = null;
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  setState(patch) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) {
      try {
        fn(this.state);
      } catch {}
    }
  }

  handleSignal(sig) {
    if (!sig || !sig.type) return;
    if (sig.type === 'call:incoming') {
      if (this.state.status !== 'idle' && this.state.status !== 'ended') return;
      this.setState({
        status: 'incoming',
        callId: sig.callId,
        conversationId: sig.conversationId || 'direct',
        roomName: sig.roomName,
        callType: sig.callType === 'video' ? 'video' : 'audio',
        partner: {
          id: sig.callerId,
          displayName: sig.callerName || 'Partner',
          avatarUrl: sig.callerAvatarUrl || null
        },
        isMinimized: false,
        durationSec: 0,
        error: ''
      });
      this.startRingtone();
    } else if (sig.type === 'call:accepted' && sig.callId === this.state.callId) {
      this.stopRingtone();
      if (this.state.status === 'outgoing') {
        this.setState({ status: 'connected' });
        this.startTimer();
      }
    } else if (sig.type === 'call:ended' && sig.callId === this.state.callId) {
      this.stopRingtone();
      this.cleanupRoom(sig.reason || 'partner_ended');
    }
  }

  startTimer() {
    if (this.durationTimer) return;
    const started = Date.now();
    this.durationTimer = setInterval(() => {
      this.setState({ durationSec: Math.floor((Date.now() - started) / 1000) });
    }, 1000);
  }

  stopTimer() {
    if (this.durationTimer) {
      clearInterval(this.durationTimer);
      this.durationTimer = null;
    }
  }

  attachRemoteTrack(track) {
    if (!track) return;
    if (track.kind === Track.Kind.Video) {
      this.setState({ remoteVideoTrack: track });
    } else if (track.kind === Track.Kind.Audio) {
      const exists = this.state.remoteAudioTracks.some((t) => t === track || (t.sid && t.sid === track.sid));
      if (!exists) {
        this.setState({ remoteAudioTracks: [...this.state.remoteAudioTracks, track] });
      }
    }
  }

  async connectLiveKit({ livekitUrl, token, callType, roomName = '' }) {
    await this.cleanupRoomOnly();

    let e2eeActive = false;
    let e2eeOpts = undefined;
    let keyProvider = null;

    const sharedKeyMaterial = readSharedChatE2eeKeyMaterial();
    const canE2ee = Boolean(
      sharedKeyMaterial &&
      typeof Worker !== 'undefined' &&
      (typeof isE2EESupported !== 'function' || isE2EESupported())
    );

    if (canE2ee) {
      try {
        keyProvider = new ExternalE2EEKeyProvider();
        const worker = new Worker(
          new URL('livekit-client/e2ee-worker', import.meta.url),
          { type: 'module' }
        );
        const callSecret = `${sharedKeyMaterial}:${roomName || this.state.roomName || 'nexus-call'}`;
        await keyProvider.setKey(callSecret);
        e2eeOpts = { keyProvider, worker };
        e2eeActive = true;
      } catch (err) {
        console.warn('NexCall E2EE setup skipped, falling back to DTLS-SRTP:', err);
        e2eeOpts = undefined;
        e2eeActive = false;
      }
    }

    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      ...(e2eeOpts ? { e2ee: e2eeOpts } : {})
    });
    this.room = room;

    room.on(RoomEvent.ConnectionStateChanged, (connState) => {
      this.setState({ connectionState: String(connState || 'connected') });
    });

    room.on(RoomEvent.ParticipantConnected, () => {
      if (this.state.status === 'outgoing') {
        this.setState({ status: 'connected' });
        this.startTimer();
      }
    });

    room.on(RoomEvent.TrackSubscribed, (track) => {
      this.attachRemoteTrack(track);
    });

    room.on(RoomEvent.TrackUnsubscribed, (track) => {
      if (track.kind === Track.Kind.Video && this.state.remoteVideoTrack === track) {
        this.setState({ remoteVideoTrack: null });
      } else if (track.kind === Track.Kind.Audio) {
        this.setState({
          remoteAudioTracks: this.state.remoteAudioTracks.filter((t) => t !== track)
        });
      }
    });

    room.on(RoomEvent.LocalTrackPublished, (pub) => {
      if (pub.source === Track.Source.ScreenShare) {
        this.setState({ screenShareEnabled: true });
      } else if (pub.kind === Track.Kind.Video && pub.track) {
        this.setState({ localVideoTrack: pub.track });
      }
    });

    room.on(RoomEvent.LocalTrackUnpublished, (pub) => {
      if (pub.source === Track.Source.ScreenShare) {
        this.setState({ screenShareEnabled: false });
      } else if (pub.kind === Track.Kind.Video) {
        this.setState({ localVideoTrack: null });
      }
    });

    room.on(RoomEvent.Disconnected, () => {
      if (this.state.status !== 'idle' && this.state.status !== 'ended') {
        this.cleanupRoom('disconnected');
      }
    });

    await room.connect(livekitUrl, token);

    if (e2eeActive && typeof room.setE2EEEnabled === 'function') {
      try {
        await room.setE2EEEnabled(true);
      } catch (err) {
        console.warn('setE2EEEnabled failed, continuing with Encrypted Transport:', err);
        e2eeActive = false;
      }
    }

    // Ensure browser audio playback is unlocked on mobile & desktop
    await room.startAudio().catch(() => {});

    // Attach any already-published remote tracks
    for (const p of room.remoteParticipants.values()) {
      for (const pub of p.trackPublications.values()) {
        if (pub.isSubscribed && pub.track) {
          this.attachRemoteTrack(pub.track);
        }
      }
    }

    await room.localParticipant.setMicrophoneEnabled(true).catch(() => {});
    let camOn = false;
    let localVid = null;
    if (callType === 'video') {
      const pub = await room.localParticipant.setCameraEnabled(true).catch(() => null);
      if (pub?.track) {
        localVid = pub.track;
        camOn = true;
      }
    }

    this.setState({
      e2eeActive,
      muted: false,
      cameraEnabled: camOn,
      localVideoTrack: localVid,
      connectionState: 'connected'
    });
  }

  async startCall({ partner, callType = 'audio', conversationId = 'direct' }) {
    if (!partner?.id) return;
    const { relayUrl, token: relayJwt } = await getRelayBaseAndToken();
    if (!relayUrl || !relayJwt) {
      this.setState({ error: 'Cloud relay session unavailable. Sign in once while online to enable offline-ready NexCall.' });
      return;
    }

    this.setState({
      status: 'outgoing',
      callType,
      conversationId,
      partner,
      isMinimized: false,
      durationSec: 0,
      error: ''
    });

    try {
      const res = await fetch(`${relayUrl}/relay/calls/initiate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${relayJwt}`
        },
        body: JSON.stringify({ calleeId: partner.id, callType, conversationId })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Call failed (${res.status})`);

      this.setState({
        callId: data.callId,
        roomName: data.roomName,
        connectionState: 'connecting'
      });

      await this.connectLiveKit({
        livekitUrl: data.livekitUrl,
        token: data.token,
        callType,
        roomName: data.roomName || ''
      });
    } catch (err) {
      this.setState({ error: err.message || 'Could not start call', status: 'ended' });
      setTimeout(() => {
        if (this.state.status === 'ended') this.setState({ status: 'idle', error: '' });
      }, 3200);
    }
  }

  async acceptCall() {
    this.stopRingtone();
    if (!this.state.callId) return;
    const { relayUrl, token: relayJwt } = await getRelayBaseAndToken();
    if (!relayUrl || !relayJwt) return;

    this.setState({ status: 'connecting', error: '' });
    try {
      const res = await fetch(`${relayUrl}/relay/calls/accept`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${relayJwt}`
        },
        body: JSON.stringify({ callId: this.state.callId })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not accept call');

      await this.connectLiveKit({
        livekitUrl: data.livekitUrl,
        token: data.token,
        callType: data.callType || this.state.callType,
        roomName: data.roomName || this.state.roomName || ''
      });
      this.setState({ status: 'connected' });
      this.startTimer();
    } catch (err) {
      this.setState({ error: err.message || 'Accept failed' });
      await this.endCall('failed');
    }
  }

  async declineCall() {
    this.stopRingtone();
    const callId = this.state.callId;
    const { relayUrl, token: relayJwt } = await getRelayBaseAndToken();
    if (callId && relayUrl && relayJwt) {
      fetch(`${relayUrl}/relay/calls/decline`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${relayJwt}`
        },
        body: JSON.stringify({ callId, reason: 'declined' })
      }).catch(() => {});
    }
    await this.cleanupRoom('declined');
  }

  async endCall(reason = 'hangup') {
    this.stopRingtone();
    const callId = this.state.callId;
    const { relayUrl, token: relayJwt } = await getRelayBaseAndToken();
    if (callId) {
      saveUnsyncedLog({
        callId,
        conversationId: this.state.conversationId,
        callType: this.state.callType,
        durationSec: this.state.durationSec,
        reason,
        endedAt: new Date().toISOString()
      });
      if (relayUrl && relayJwt) {
        fetch(`${relayUrl}/relay/calls/end`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${relayJwt}`
          },
          body: JSON.stringify({ callId, reason })
        }).catch(() => {});
      }
    }
    await this.cleanupRoom(reason);
  }

  async cleanupRoomOnly() {
    if (this.room) {
      try {
        await this.room.localParticipant?.setMicrophoneEnabled(false).catch(() => {});
        await this.room.localParticipant?.setCameraEnabled(false).catch(() => {});
        await this.room.localParticipant?.setScreenShareEnabled(false).catch(() => {});
        this.room.disconnect();
      } catch {}
      this.room = null;
    }
  }

  async cleanupRoom() {
    this.stopRingtone();
    this.stopTimer();
    await this.cleanupRoomOnly();
    cleanupTemporarySessionData();
    this.setState({
      status: 'idle',
      callId: null,
      roomName: null,
      isMinimized: false,
      muted: false,
      cameraEnabled: false,
      durationSec: 0,
      e2eeActive: false,
      connectionState: 'disconnected',
      localVideoTrack: null,
      remoteVideoTrack: null,
      remoteAudioTracks: []
    });
    if (typeof window !== 'undefined') {
      setTimeout(() => window.dispatchEvent(new CustomEvent('nexus:call-history-updated')), 400);
    }
  }

  async toggleMute() {
    if (!this.room) return;
    const nextMuted = !this.state.muted;
    await this.room.localParticipant.setMicrophoneEnabled(!nextMuted).catch(() => {});
    this.setState({ muted: nextMuted });
  }

  async toggleCamera() {
    if (!this.room) return;
    const nextCam = !this.state.cameraEnabled;
    const pub = await this.room.localParticipant.setCameraEnabled(nextCam).catch(() => null);
    this.setState({
      cameraEnabled: nextCam,
      localVideoTrack: nextCam ? (pub?.track || this.state.localVideoTrack) : null
    });
  }

  async switchCamera() {
    if (!this.room || !this.state.cameraEnabled) return;
    const nextFacing = this.state.facingMode === 'user' ? 'environment' : 'user';
    const localPub = Array.from(this.room.localParticipant.videoTrackPublications.values())[0];
    const currentTrack = localPub?.track;

    // Strategy 1: LiveKit restartTrack with exact facingMode (keeps sender alive smoothly)
    if (currentTrack && typeof currentTrack.restartTrack === 'function') {
      try {
        await currentTrack.restartTrack({ facingMode: { exact: nextFacing } });
        this.setState({ facingMode: nextFacing, localVideoTrack: currentTrack });
        return;
      } catch {}
    }

    // Strategy 2: Enumerate actual camera hardware IDs (fixes Android APK/WebView ignoring facingMode!)
    try {
      const devices = navigator.mediaDevices?.enumerateDevices
        ? await navigator.mediaDevices.enumerateDevices()
        : [];
      const cams = devices.filter((d) => d.kind === 'videoinput');
      const curDeviceId = currentTrack?.mediaStreamTrack?.getSettings?.()?.deviceId;

      let targetCam = null;
      if (cams.length > 1) {
        const wantBack = nextFacing === 'environment';
        targetCam = cams.find((c) => {
          const lbl = String(c.label || '').toLowerCase();
          return wantBack
            ? /back|rear|environment|camera 0/.test(lbl)
            : /front|user|selfie|camera 1/.test(lbl);
        });
        if (!targetCam || (curDeviceId && targetCam.deviceId === curDeviceId)) {
          const curIdx = cams.findIndex((c) => c.deviceId === curDeviceId);
          targetCam = cams[(curIdx + 1) % cams.length];
        }
      }

      // Release old camera cleanly and give Android hardware ~180ms to unlock it
      await this.room.localParticipant.setCameraEnabled(false).catch(() => {});
      await new Promise((r) => setTimeout(r, 180));

      const opts = targetCam?.deviceId
        ? { deviceId: { exact: targetCam.deviceId } }
        : { facingMode: nextFacing };
      const pub = await this.room.localParticipant.setCameraEnabled(true, opts);
      this.setState({ facingMode: nextFacing, localVideoTrack: pub?.track || null });
    } catch {
      // Strategy 3: Soft fallback so camera never gets stuck off
      try {
        const pub = await this.room.localParticipant.setCameraEnabled(true, { facingMode: nextFacing });
        this.setState({ facingMode: nextFacing, localVideoTrack: pub?.track || null });
      } catch {}
    }
  }


  getCachedCallHistory() {
    try {
      const raw = localStorage.getItem(CACHED_HISTORY_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  async fetchCallHistory() {
    const normalize = (row, source) => {
      if (!row) return null;
      const callId = row.call_id || row.callId;
      if (!callId) return null;
      return {
        callId: String(callId),
        conversationId: row.conversation_id || row.conversationId || 'direct',
        callerId: row.caller_id || row.callerId || '',
        calleeId: row.callee_id || row.calleeId || '',
        callerName: row.caller_name || row.callerName || '',
        calleeName: row.callee_name || row.calleeName || '',
        callType: (row.call_type || row.callType) === 'video' ? 'video' : 'audio',
        status: row.status || (row.reason === 'declined' ? 'declined' : row.reason === 'missed' ? 'missed' : 'completed'),
        endReason: row.end_reason || row.endReason || row.reason || '',
        startedAt: row.started_at || row.startedAt || row.created_at || row.endedAt || new Date().toISOString(),
        answeredAt: row.answered_at || row.answeredAt || null,
        endedAt: row.ended_at || row.endedAt || null,
        durationSec: Number(row.duration_sec ?? row.durationSec ?? 0) || 0,
        syncStatus: source === 'fedora' ? 'synchronised' : (row.sync_status || row.syncStatus || 'pending')
      };
    };

    const { relayUrl, token } = await getRelayBaseAndToken();
    const [relayRes, fedoraRes] = await Promise.all([
      relayUrl && token
        ? fetch(`${relayUrl}/relay/calls/history`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(4500)
          }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
        : Promise.resolve(null),
      apiFetch('/api/calls/history', { timeoutMs: 4000 }).catch(() => null)
    ]);

    const byId = new Map();
    const put = (item) => {
      if (!item?.callId) return;
      const prev = byId.get(item.callId);
      if (!prev) {
        byId.set(item.callId, item);
        return;
      }
      byId.set(item.callId, {
        ...prev,
        ...item,
        callerName: item.callerName || prev.callerName,
        calleeName: item.calleeName || prev.calleeName,
        durationSec: Math.max(prev.durationSec || 0, item.durationSec || 0),
        syncStatus: prev.syncStatus === 'synchronised' || item.syncStatus === 'synchronised' ? 'synchronised' : item.syncStatus
      });
    };

    for (const c of this.getCachedCallHistory()) put(c);
    for (const c of readUnsyncedLogs()) put(normalize(c, 'local'));
    for (const c of (relayRes?.calls || [])) put(normalize(c, 'relay'));
    for (const c of (fedoraRes?.calls || [])) put(normalize(c, 'fedora'));

    const merged = Array.from(byId.values())
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())
      .slice(0, 100);

    try {
      localStorage.setItem(CACHED_HISTORY_KEY, JSON.stringify(merged));
    } catch {}

    return merged;
  }


  async deleteCallLog(callId) {
    if (!callId) return;
    const idStr = String(callId);
    try {
      const cached = this.getCachedCallHistory().filter((x) => x.callId !== idStr);
      localStorage.setItem(CACHED_HISTORY_KEY, JSON.stringify(cached));
    } catch {}
    try {
      const unsynced = readUnsyncedLogs().filter((x) => x.callId !== idStr);
      localStorage.setItem(UNSYNCED_LOGS_KEY, JSON.stringify(unsynced));
    } catch {}
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('nexus:call-history-updated'));
    }

    const { relayUrl, token } = await getRelayBaseAndToken();
    await Promise.all([
      relayUrl && token
        ? fetch(`${relayUrl}/relay/calls/history/${encodeURIComponent(idStr)}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(4500)
          }).catch(() => null)
        : Promise.resolve(null),
      apiFetch(`/api/calls/${encodeURIComponent(idStr)}`, {
        method: 'DELETE',
        timeoutMs: 4000
      }).catch(() => null)
    ]);
  }

  async clearCallHistory() {
    try {
      localStorage.setItem(CACHED_HISTORY_KEY, '[]');
      localStorage.setItem(UNSYNCED_LOGS_KEY, '[]');
    } catch {}
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('nexus:call-history-updated'));
    }

    const { relayUrl, token } = await getRelayBaseAndToken();
    await Promise.all([
      relayUrl && token
        ? fetch(`${relayUrl}/relay/calls/history`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(4500)
          }).catch(() => null)
        : Promise.resolve(null),
      apiFetch('/api/calls', {
        method: 'DELETE',
        timeoutMs: 4000
      }).catch(() => null)
    ]);
  }

  async toggleScreenShare() {
    if (!this.room || !this.room.localParticipant) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      this.setState({ error: 'Screen sharing is not supported on this device/browser.' });
      return;
    }
    const nextShare = !this.state.screenShareEnabled;
    try {
      if (nextShare) {
        try {
          await this.room.localParticipant.setScreenShareEnabled(true, { audio: true });
        } catch {
          await this.room.localParticipant.setScreenShareEnabled(true);
        }
        this.setState({ screenShareEnabled: true, error: '' });
      } else {
        await this.room.localParticipant.setScreenShareEnabled(false);
        this.setState({ screenShareEnabled: false });
      }
    } catch (err) {
      this.setState({
        screenShareEnabled: false,
        error: err?.name === 'NotAllowedError' ? 'Screen share cancelled.' : 'Could not start screen share.'
      });
    }
  }

  setMinimized(min) {
    this.setState({ isMinimized: Boolean(min) });
  }
}

export const nexcallManager = new NexCallManager();
