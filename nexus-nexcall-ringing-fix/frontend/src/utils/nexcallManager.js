import { Room, RoomEvent, Track, ExternalE2EEKeyProvider } from 'livekit-client';
import { loadCachedRelaySession, connectRelayWebSocket, DEFAULT_RELAY_URL } from './relayClient.js';

const UNSYNCED_LOGS_KEY = 'nexcall:unsynced_call_logs';
const TEMP_SESSION_KEY = 'nexcall:temp_session_state';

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

async function deriveRoomE2eePassphrase(callId, roomName) {
  const enc = new TextEncoder();
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(`nx-e2ee:${callId}:${roomName}`));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

class NexCallManager {
  constructor() {
    this.listeners = new Set();
    this.room = null;
    this.keyProvider = null;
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
      remoteVideoTrack: null,
      remoteAudioTracks: []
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

  async connectLiveKit({ livekitUrl, token, callId, roomName, callType }) {
    await this.cleanupRoomOnly();

    let e2eeOptions = undefined;
    let e2eeActive = false;
    try {
      if (typeof RTCRtpSender !== 'undefined' && ('createEncodedStreams' in RTCRtpSender.prototype || 'transform' in RTCRtpSender.prototype)) {
        const provider = new ExternalE2EEKeyProvider();
        const keyStr = await deriveRoomE2eePassphrase(callId, roomName);
        await provider.setKey(keyStr);
        this.keyProvider = provider;
        e2eeOptions = { keyProvider: provider };
        e2eeActive = true;
      }
    } catch {
      e2eeActive = false;
    }

    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      ...(e2eeOptions ? { e2ee: e2eeOptions } : {})
    });
    this.room = room;

    if (e2eeActive) {
      try {
        await room.setE2EEEnabled(true);
      } catch {
        e2eeActive = false;
      }
    }

    room.on(RoomEvent.ConnectionStateChanged, (connState) => {
      this.setState({ connectionState: String(connState || 'connected') });
    });

    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === Track.Kind.Video) {
        this.setState({ remoteVideoTrack: track });
      } else if (track.kind === Track.Kind.Audio) {
        this.setState({ remoteAudioTracks: [...this.state.remoteAudioTracks, track] });
      }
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
      if (pub.kind === Track.Kind.Video && pub.track) {
        this.setState({ localVideoTrack: pub.track });
      }
    });

    room.on(RoomEvent.LocalTrackUnpublished, (pub) => {
      if (pub.kind === Track.Kind.Video) {
        this.setState({ localVideoTrack: null });
      }
    });

    room.on(RoomEvent.Disconnected, () => {
      if (this.state.status !== 'idle' && this.state.status !== 'ended') {
        this.cleanupRoom('disconnected');
      }
    });

    await room.connect(livekitUrl, token);
    await room.localParticipant.setMicrophoneEnabled(true);
    let camOn = false;
    if (callType === 'video') {
      await room.localParticipant.setCameraEnabled(true);
      camOn = true;
    }

    this.setState({
      e2eeActive,
      muted: false,
      cameraEnabled: camOn,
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
        callId: data.callId,
        roomName: data.roomName,
        callType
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
        callId: data.callId,
        roomName: data.roomName,
        callType: data.callType || this.state.callType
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
        this.room.disconnect();
      } catch {}
      this.room = null;
    }
    this.keyProvider = null;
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
    await this.room.localParticipant.setCameraEnabled(nextCam).catch(() => {});
    this.setState({ cameraEnabled: nextCam });
  }

  async switchCamera() {
    if (!this.room || !this.state.cameraEnabled) return;
    const nextFacing = this.state.facingMode === 'user' ? 'environment' : 'user';
    try {
      await this.room.localParticipant.setCameraEnabled(false);
      await this.room.localParticipant.setCameraEnabled(true, { facingMode: nextFacing });
      this.setState({ facingMode: nextFacing });
    } catch {}
  }

  setMinimized(min) {
    this.setState({ isMinimized: Boolean(min) });
  }
}

export const nexcallManager = new NexCallManager();
