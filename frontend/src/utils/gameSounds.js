let sharedCtx = null;

const MUTE_KEY = 'nexus_games_muted_v1';

export function getGamesMuted() {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setGamesMuted(muted) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

function getCtx() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) sharedCtx = new Ctx();
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function tone(freq, duration, { type = 'triangle', gain = 0.09, delay = 0, endFreq = null } = {}) {
  const ctx = getCtx();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq ?? freq * 0.72), start + duration);
  gainNode.gain.setValueAtTime(0.0001, start);
  gainNode.gain.linearRampToValueAtTime(gain, start + 0.01);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gainNode);
  gainNode.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export function playGameSound(kind, muted = false) {
  if (muted) return;
  try {
    switch (kind) {
      case 'move':
      case 'pop':
        tone(340, 0.065, { type: 'sine', gain: 0.08, endFreq: 210 });
        break;
      case 'lock':
        tone(420, 0.07, { type: 'triangle', gain: 0.07, endFreq: 520 });
        break;
      case 'capture':
        tone(220, 0.08, { type: 'square', gain: 0.06, endFreq: 130 });
        tone(170, 0.09, { type: 'triangle', gain: 0.08, delay: 0.03, endFreq: 110 });
        break;
      case 'hit':
        tone(240, 0.11, { type: 'sawtooth', gain: 0.07, endFreq: 95 });
        tone(520, 0.08, { type: 'triangle', gain: 0.06, delay: 0.03, endFreq: 300 });
        break;
      case 'miss':
        tone(190, 0.11, { type: 'sine', gain: 0.06, endFreq: 120 });
        break;
      case 'sunk':
        tone(310, 0.14, { type: 'sawtooth', gain: 0.08, endFreq: 120 });
        tone(210, 0.16, { type: 'triangle', gain: 0.09, delay: 0.09, endFreq: 80 });
        tone(140, 0.25, { type: 'sine', gain: 0.08, delay: 0.18, endFreq: 60 });
        break;
      case 'correct':
        tone(523, 0.09, { type: 'triangle', gain: 0.09, endFreq: 587 });
        tone(659, 0.14, { type: 'triangle', gain: 0.1, delay: 0.07, endFreq: 784 });
        break;
      case 'wrong':
        tone(240, 0.12, { type: 'triangle', gain: 0.08, endFreq: 185 });
        tone(185, 0.16, { type: 'triangle', gain: 0.07, delay: 0.08, endFreq: 140 });
        break;
      case 'reveal':
        tone(392, 0.09, { type: 'sine', gain: 0.07, endFreq: 523 });
        tone(523, 0.14, { type: 'sine', gain: 0.08, delay: 0.07, endFreq: 659 });
        break;
      case 'tick':
        tone(760, 0.035, { type: 'sine', gain: 0.04, endFreq: 680 });
        break;
      case 'chat':
        tone(580, 0.055, { type: 'sine', gain: 0.045, endFreq: 760 });
        break;
      case 'invite':
        tone(523, 0.09, { type: 'sine', gain: 0.06, endFreq: 523 });
        tone(659, 0.11, { type: 'sine', gain: 0.065, delay: 0.09, endFreq: 659 });
        break;
      case 'win':
        tone(523.25, 0.12, { type: 'triangle', gain: 0.09, endFreq: 523.25 });
        tone(659.25, 0.12, { type: 'triangle', gain: 0.09, delay: 0.09, endFreq: 659.25 });
        tone(783.99, 0.24, { type: 'triangle', gain: 0.11, delay: 0.18, endFreq: 783.99 });
        break;
      case 'lose':
        tone(330, 0.14, { type: 'triangle', gain: 0.07, endFreq: 294 });
        tone(262, 0.22, { type: 'triangle', gain: 0.07, delay: 0.12, endFreq: 220 });
        break;
      case 'draw':
        tone(440, 0.11, { type: 'sine', gain: 0.07, endFreq: 440 });
        tone(440, 0.15, { type: 'sine', gain: 0.065, delay: 0.12, endFreq: 415 });
        break;
      default:
        tone(320, 0.06, { type: 'sine', gain: 0.07, endFreq: 220 });
    }
  } catch {
    // Ignore audio errors
  }
}
