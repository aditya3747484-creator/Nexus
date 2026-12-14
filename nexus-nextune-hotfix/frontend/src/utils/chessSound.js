let audioCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(freq, duration, type = 'triangle', gainVal = 0.14, delay = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.6), now + duration);
  gain.gain.setValueAtTime(gainVal, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration);
}

export function playChessSound(kind) {
  try {
    if (kind === 'capture') {
      tone(220, 0.07, 'square', 0.12, 0);
      tone(150, 0.09, 'triangle', 0.16, 0.03);
    } else if (kind === 'castle') {
      tone(260, 0.06, 'triangle', 0.14, 0);
      tone(310, 0.07, 'triangle', 0.14, 0.07);
    } else if (kind === 'check') {
      tone(520, 0.11, 'sine', 0.15, 0);
      tone(660, 0.14, 'sine', 0.12, 0.07);
    } else if (kind === 'checkmate' || kind === 'end') {
      tone(440, 0.14, 'triangle', 0.15, 0);
      tone(554, 0.14, 'triangle', 0.15, 0.09);
      tone(659, 0.24, 'triangle', 0.18, 0.18);
    } else {
      tone(280, 0.06, 'triangle', 0.13, 0);
    }
  } catch {
    // Ignore audio errors
  }
}
