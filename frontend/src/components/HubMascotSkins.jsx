import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export const HUB_SKINS = [
  {
    id: 'miss-nat',
    name: 'miss Nat',
    category: 'Classic',
    accent: '#f59e0b',
    badgeClass: 'bg-amber-500/15 text-amber-400',
    hubTitle: 'Cat Hub',
    musicDesc: 'Sings with glowing collar & notes',
    alertDesc: 'Throws yarn ball & cracks screen (>3 msgs)!',
    ultimateLabel: 'Yarn Crash',
    chatLines: ['Meow! Check Chat!', 'Hey! New msg!', 'Open Chat pls~'],
    angryLines: ['HMPH! Too many msgs!', 'I warned you...!', 'SMASH!! 🧶'],
    pokeLines: ['Mrrp?', 'Hey, tickles!', 'Stop poking me!', 'YOU ASKED FOR IT! 😾']
  },
  {
    id: 'pikachu',
    name: 'Pikachu',
    category: 'Pokémon',
    accent: '#facc15',
    badgeClass: 'bg-yellow-500/15 text-yellow-400',
    hubTitle: 'Spark Hub',
    musicDesc: 'Electric dance with glowing cheeks',
    alertDesc: 'Points to Chat & fries screen w/ Thunder!',
    ultimateLabel: 'Thunderbolt',
    chatLines: ['Pika! Check Chat!', 'Pika-pi! New msg!', 'Chat is buzzing!'],
    angryLines: ['PIKA... CHUUUUU! ⚡', 'Too much noise!', 'THUNDERBOLT!!'],
    pokeLines: ['Pika?', 'Pika-chuu~', 'Hey! Sparks!', 'PIKA-CHUUUUU!! ⚡']
  },
  {
    id: 'eevee',
    name: 'Eevee',
    category: 'Pokémon',
    accent: '#c08457',
    badgeClass: 'bg-orange-500/15 text-orange-300',
    hubTitle: 'Star Hub',
    musicDesc: 'Fluffy twirl with floating sparkles',
    alertDesc: 'Golden star burst across the screen',
    ultimateLabel: 'Star Burst',
    chatLines: ['Vee! New msg!', 'Look at Chat!', 'Someone texted~'],
    angryLines: ['EVOI!! Star Blast!', 'So many alerts!', 'Dazzle Flash! ✦'],
    pokeLines: ['Vee?', 'Fluffy pats!', 'Okay enough~', 'STAR SHOWER!! ✦']
  },
  {
    id: 'gengar',
    name: 'Gengar',
    category: 'Pokémon',
    accent: '#a855f7',
    badgeClass: 'bg-purple-500/15 text-purple-300',
    hubTitle: 'Shadow Hub',
    musicDesc: 'Spooky vibe bounce & neon waves',
    alertDesc: 'Shadow curse & giant ghost eyes!',
    ultimateLabel: 'Shadow Curse',
    chatLines: ['Heehee! Check Chat', 'Boo! New msg!', 'A message lurks...'],
    angryLines: ['SHADOW CURSE! 👻', 'You bothered me!', 'BOO!!'],
    pokeLines: ['Heehee~', 'Careful mortal!', 'Last warning...', 'CURSED!! 👻']
  },
  {
    id: 'panda',
    name: 'Mochi Panda',
    category: 'Cute Animal',
    accent: '#34d399',
    badgeClass: 'bg-emerald-500/15 text-emerald-400',
    hubTitle: 'Bamboo Hub',
    musicDesc: 'Happy head-bop dance to the beat',
    alertDesc: 'Bamboo leaf storm & grumpy shake!',
    ultimateLabel: 'Bamboo Bonk',
    chatLines: ['Hey! Check Chat!', 'New msg arrived!', 'Bamboo break?'],
    angryLines: ['BAMBOO BONK! 🌿', 'Don\'t ignore msgs!', 'GRRR cute!'],
    pokeLines: ['Nom?', 'Tickles!', 'No more pokes!', 'BONK!! 🌿']
  },
  {
    id: 'shiba',
    name: 'Kiko Shiba',
    category: 'Cute Animal',
    accent: '#fb923c',
    badgeClass: 'bg-orange-500/15 text-orange-400',
    hubTitle: 'Shiba Hub',
    musicDesc: 'Rapid tail wag & happy hop',
    alertDesc: 'Mega zoomies & paw prints everywhere!',
    ultimateLabel: 'Mega Zoomies',
    chatLines: ['Bork! Check Chat!', 'Woof! New msg!', 'Over there! Chat!'],
    angryLines: ['MEGA ZOOMIES!! 🐾', 'Much unread. Wow.', 'SO FAST!!'],
    pokeLines: ['Bork?', 'Belly rub?', 'Hey watch it!', 'ZOOMIES!! 🐾']
  },
  {
    id: 'axolotl',
    name: 'Bubbles',
    category: 'Cute Animal',
    accent: '#f472b6',
    badgeClass: 'bg-pink-500/15 text-pink-400',
    hubTitle: 'Bubble Hub',
    musicDesc: 'Swim-dance with musical bubbles',
    alertDesc: 'Rainbow bubble flood across screen!',
    ultimateLabel: 'Bubble Flood',
    chatLines: ['Bloop! Check Chat', 'Splash! New msg!', 'Bubble mail!'],
    angryLines: ['BUBBLE TSUNAMI! 🫧', 'Glub glub overflow', 'POP!!'],
    pokeLines: ['Bloop?', 'Squishy!', 'No poking!', 'TSUNAMI!! 🫧']
  }
];

export function getHubSkinMeta(skinId) {
  return HUB_SKINS.find((s) => s.id === skinId) || HUB_SKINS[0];
}

export function getHubSkinStorageKey(userId) {
  return userId ? `nexus_hub_skin_${userId}` : 'nexus_hub_skin';
}

export function loadHubSkin(userId) {
  try {
    const val = localStorage.getItem(getHubSkinStorageKey(userId)) || localStorage.getItem('nexus_hub_skin');
    if (val && HUB_SKINS.some((s) => s.id === val)) return val;
  } catch {}
  return 'miss-nat';
}

export function saveHubSkin(userId, skinId) {
  const safeId = HUB_SKINS.some((s) => s.id === skinId) ? skinId : 'miss-nat';
  try {
    localStorage.setItem(getHubSkinStorageKey(userId), safeId);
    localStorage.setItem('nexus_hub_skin', safeId);
  } catch {}
  try {
    window.dispatchEvent(new CustomEvent('nexus:hub-skin-changed', { detail: { skinId: safeId } }));
  } catch {}
  return safeId;
}

export function triggerHubSkinReaction(type = 'spark') {
  try {
    window.dispatchEvent(new CustomEvent('nexus:hub-skin-action', { detail: { type } }));
  } catch {}
}

export const HUB_EMOTIONS = {
  happy: {
    label: 'Happy',
    emoji: '😊',
    bubbleClass: 'bg-emerald-600/95 text-white border-emerald-300/60',
    lines: ['Feeling awesome today!', 'Yay! Good vibes ♪', 'Smile! You got this!', 'Best day ever!']
  },
  sad: {
    label: 'Sad',
    emoji: '😢',
    bubbleClass: 'bg-sky-900/95 text-sky-100 border-sky-400/50',
    lines: ['Feeling a bit blue...', 'Stay with me for a sec?', 'Headpats pls... sniff', 'So quiet in here...']
  },
  chatting: {
    label: 'Chatting',
    emoji: '💬',
    bubbleClass: 'bg-zinc-950/92 text-white border-white/25',
    lines: ['Drink some water!', 'What song next?', 'Quick break maybe?', 'Check on your friend!', 'I’m bored—tap me!']
  },
  playful: {
    label: 'Playful',
    emoji: '😜',
    bubbleClass: 'bg-amber-500/95 text-zinc-950 border-amber-200/70',
    lines: ['Catch me if you can!', 'Tag! You’re it!', 'Bet you can’t poke 4x!', 'Hehe, sneaky mode!']
  },
  lovely: {
    label: 'Lovely',
    emoji: '🥰',
    bubbleClass: 'bg-pink-600/95 text-white border-pink-300/70',
    lines: ['Missed you ♡', 'You’re doing great ♡', 'Sending warm hugs ♡', 'My favorite human ♡']
  },
  angry: {
    label: 'Angry',
    emoji: '😠',
    bubbleClass: 'bg-orange-600/95 text-white border-orange-300/60',
    lines: ['Hmph! Pay attention!', 'Not in the mood...', 'Don’t test me today!']
  },
  furious: {
    label: 'SO ANGRY',
    emoji: '🤬',
    bubbleClass: 'bg-rose-700 text-white border-rose-300/80',
    lines: ['THAT’S IT!!', 'BRACE YOURSELF!!', 'MAX RAGE MODE!!']
  }
};

export function pickRandomEmotion(current) {
  const weighted = [
    'happy', 'happy', 'chatting', 'chatting', 'playful', 'playful',
    'lovely', 'lovely', 'sad', 'angry', 'furious'
  ];
  const pool = weighted.filter((e) => e !== current);
  return pool[Math.floor(Math.random() * pool.length)] || 'happy';
}

export function triggerHubSkinUltimate(skinId, reason = 'manual') {
  try {
    window.dispatchEvent(new CustomEvent('nexus:hub-skin-ultimate', { detail: { skinId, reason } }));
  } catch {}
}

function HubSkinStyles() {
  return (
    <style>{`
      @keyframes nxSkinDance {
        0%, 100% { transform: translateY(0) rotate(0deg) scale(1); }
        25% { transform: translateY(-5px) rotate(-7deg) scale(1.04); }
        50% { transform: translateY(-1px) rotate(0deg) scale(0.98); }
        75% { transform: translateY(-5px) rotate(7deg) scale(1.04); }
      }
      @keyframes nxSkinFloat {
        0%, 100% { transform: translateY(0px); }
        50% { transform: translateY(-4px); }
      }
      @keyframes nxSkinAngryShake {
        0%, 100% { transform: translate(0, 0) rotate(0deg) scale(1.08); }
        20% { transform: translate(-3px, -1px) rotate(-6deg) scale(1.1); }
        40% { transform: translate(3px, 1px) rotate(6deg) scale(1.1); }
        60% { transform: translate(-3px, 1px) rotate(-4deg) scale(1.08); }
        80% { transform: translate(3px, -1px) rotate(4deg) scale(1.1); }
      }
      @keyframes nxSkinBolt {
        0%, 100% { opacity: 0; transform: scale(0.6) translateY(2px); }
        18%, 36% { opacity: 1; transform: scale(1.12) translateY(-3px); }
        52% { opacity: 0.2; transform: scale(0.85) translateY(-5px); }
        70% { opacity: 1; transform: scale(1.16) translateY(-2px); }
      }
      @keyframes nxSkinOrb {
        0% { opacity: 0; transform: translateY(6px) scale(0.6); }
        35% { opacity: 1; }
        100% { opacity: 0; transform: translateY(-22px) scale(1.25); }
      }
      @keyframes nxSkinWag {
        0%, 100% { transform: rotate(-12deg); }
        50% { transform: rotate(16deg); }
      }
      @keyframes nxSkinSpark {
        0%, 100% { opacity: 0; transform: scale(0.4) rotate(0deg); }
        50% { opacity: 1; transform: scale(1.2) rotate(30deg); }
      }
      @keyframes nxSkinCheekGlow {
        0%, 100% { opacity: 0.7; }
        50% { opacity: 1; filter: drop-shadow(0 0 6px #fde047); }
      }
      @keyframes nxSkinZoomie {
        0%, 100% { transform: translateX(0) rotate(0deg); }
        25% { transform: translateX(-3px) rotate(-9deg); }
        50% { transform: translateX(3px) rotate(9deg); }
        75% { transform: translateX(-2px) rotate(-5deg); }
      }
      @keyframes nxSkinPointArrow {
        0%, 100% { transform: translateX(0); opacity: 0.9; }
        50% { transform: translateX(-5px); opacity: 1; }
      }
      @keyframes nxFxScreenShake {
        0%, 100% { transform: translate(0, 0); }
        12% { transform: translate(-8px, 6px); }
        24% { transform: translate(9px, -5px); }
        36% { transform: translate(-6px, -6px); }
        48% { transform: translate(7px, 4px); }
        60% { transform: translate(-4px, 3px); }
        72% { transform: translate(3px, -2px); }
      }
      @keyframes nxFxBallThrow {
        0% { transform: translate(36vw, 32vh) scale(0.25) rotate(0deg); opacity: 1; }
        32% { transform: translate(0vw, 0vh) scale(2.8) rotate(340deg); opacity: 1; }
        55% { transform: translate(-2vw, 4vh) scale(2.4) rotate(420deg); opacity: 0.95; }
        100% { transform: translate(-4vw, 22vh) scale(1.8) rotate(560deg); opacity: 0; }
      }
      @keyframes nxFxCrackFade {
        0%, 24% { opacity: 0; }
        32% { opacity: 1; }
        82% { opacity: 0.95; }
        100% { opacity: 0; }
      }
      @keyframes nxFxThunderFlash {
        0%, 100% { opacity: 0; }
        8% { opacity: 0.92; }
        16% { opacity: 0.15; }
        28% { opacity: 0.96; }
        42% { opacity: 0.1; }
        56% { opacity: 0.82; }
        72% { opacity: 0.15; }
        88% { opacity: 0.55; }
      }
      @keyframes nxFxBubbleRise {
        0% { transform: translateY(110vh) scale(0.5); opacity: 0; }
        18% { opacity: 0.92; }
        100% { transform: translateY(-20vh) scale(1.3); opacity: 0; }
      }
      @keyframes nxFxZoomStreak {
        0% { transform: translateX(-30vw) rotate(-8deg); opacity: 0; }
        20% { opacity: 1; }
        85% { opacity: 0.95; }
        100% { transform: translateX(120vw) rotate(6deg); opacity: 0; }
      }
      .nx-skin-dance { animation: nxSkinDance 0.78s ease-in-out infinite; transform-origin: 50% 85%; }
      .nx-skin-float { animation: nxSkinFloat 2.6s ease-in-out infinite; }
      .nx-skin-angry { animation: nxSkinAngryShake 0.42s ease-in-out infinite; transform-origin: 50% 85%; }
      .nx-skin-wag { animation: nxSkinWag 0.34s ease-in-out infinite; transform-origin: 18px 42px; }
      .nx-skin-wag-slow { animation: nxSkinWag 1.9s ease-in-out infinite; transform-origin: 18px 42px; }
      .nx-skin-zoomie { animation: nxSkinZoomie 0.55s ease-in-out infinite; }
      .nx-skin-bolt-1 { animation: nxSkinBolt 1s ease-in-out infinite; }
      .nx-skin-bolt-2 { animation: nxSkinBolt 1s ease-in-out infinite 0.3s; }
      .nx-skin-orb-1 { animation: nxSkinOrb 1.7s ease-out infinite; }
      .nx-skin-orb-2 { animation: nxSkinOrb 1.7s ease-out infinite 0.55s; }
      .nx-skin-orb-3 { animation: nxSkinOrb 1.7s ease-out infinite 1.1s; }
      .nx-skin-spark-1 { animation: nxSkinSpark 1.3s ease-in-out infinite; }
      .nx-skin-spark-2 { animation: nxSkinSpark 1.3s ease-in-out infinite 0.4s; }
      .nx-skin-cheek-glow { animation: nxSkinCheekGlow 0.75s ease-in-out infinite; }
      .nx-skin-point-arrow { animation: nxSkinPointArrow 0.9s ease-in-out infinite; }
      @keyframes nxSkinSadSway {
        0%, 100% { transform: translateY(1px) rotate(-1.5deg); }
        50% { transform: translateY(2.5px) rotate(1.5deg); }
      }
      @keyframes nxSkinTearDrop {
        0% { opacity: 0; transform: translateY(0) scale(0.7); }
        30% { opacity: 1; }
        100% { opacity: 0; transform: translateY(16px) scale(1.05); }
      }
      @keyframes nxSkinPlayfulHop {
        0%, 100% { transform: translateY(0) rotate(0deg); }
        25% { transform: translateY(-6px) rotate(-8deg); }
        50% { transform: translateY(0) rotate(0deg); }
        75% { transform: translateY(-4px) rotate(8deg); }
      }
      .nx-skin-sad { animation: nxSkinSadSway 3.4s ease-in-out infinite; }
      .nx-skin-playful { animation: nxSkinPlayfulHop 1.15s ease-in-out infinite; }
      .nx-skin-tear { animation: nxSkinTearDrop 1.9s ease-in infinite; }
      .nx-fx-shake { animation: nxFxScreenShake 0.65s ease-in-out 2; }
    `}</style>
  );
}

/**
 * Full-screen 2-second cinematic effect overlay triggered when a skin is angry / >3 notifications / poked too much.
 */
export function HubSkinScreenFX({ skinId = null, onDone }) {
  useEffect(() => {
    if (!skinId) return undefined;
    const t = setTimeout(() => {
      onDone?.();
    }, 2150);
    return () => clearTimeout(t);
  }, [skinId, onDone]);

  if (!skinId || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] pointer-events-none overflow-hidden flex items-center justify-center nx-fx-shake"
      aria-hidden="true"
    >
      <HubSkinStyles />

      {/* MISS NAT: Yarn ball thrown straight at the screen + cracked broken glass for 2s */}
      {skinId === 'miss-nat' && (
        <>
          <div
            className="absolute inset-0 bg-rose-950/20"
            style={{ animation: 'nxFxCrackFade 2.1s ease-out forwards' }}
          />
          <svg
            className="absolute inset-0 w-full h-full"
            viewBox="0 0 1000 1000"
            preserveAspectRatio="xMidYMid slice"
            style={{ animation: 'nxFxCrackFade 2.1s ease-out forwards' }}
          >
            <g stroke="rgba(255,255,255,0.92)" strokeWidth="2.8" fill="none" strokeLinecap="round">
              <circle cx="500" cy="480" r="32" fill="rgba(255,255,255,0.12)" />
              <path d="M500 448 L470 300 L420 120 M470 300 L360 220" />
              <path d="M522 456 L640 310 L790 140 M640 310 L730 330" />
              <path d="M532 486 L740 520 L950 560 M740 520 L830 670" />
              <path d="M510 510 L560 720 L610 960 M560 720 L460 800" />
              <path d="M475 500 L300 640 L90 790 M300 640 L240 510" />
              <path d="M468 470 L250 420 L40 360 M250 420 L180 280" />
              <path d="M430 410 L520 385 L595 430 L575 545 L455 565 L405 495 Z" strokeWidth="1.8" opacity="0.85" />
            </g>
            <g stroke="rgba(15,23,42,0.55)" strokeWidth="1.2" fill="none">
              <path d="M502 448 L472 300 L422 120" />
              <path d="M524 456 L642 310 L792 140" />
              <path d="M477 500 L302 640 L92 790" />
            </g>
          </svg>
          <div style={{ animation: 'nxFxBallThrow 1.95s cubic-bezier(0.2, 0.9, 0.3, 1) forwards' }}>
            <svg width="96" height="96" viewBox="0 0 64 64" fill="none">
              <defs>
                <radialGradient id="nxFxYarnGrad" cx="35%" cy="30%" r="70%">
                  <stop offset="0%" stopColor="#ff9494" />
                  <stop offset="55%" stopColor="#ef4444" />
                  <stop offset="100%" stopColor="#7f1d1d" />
                </radialGradient>
              </defs>
              <circle cx="32" cy="32" r="28" fill="url(#nxFxYarnGrad)" />
              <path d="M10 28 Q32 10 54 34" stroke="#fecaca" strokeWidth="3.5" strokeLinecap="round" opacity="0.85" />
              <path d="M16 48 Q32 22 50 14" stroke="#7f1d1d" strokeWidth="3" strokeLinecap="round" opacity="0.65" />
              <path d="M12 18 Q32 36 52 46" stroke="#fee2e2" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
              <circle cx="22" cy="20" r="5" fill="#ffffff" opacity="0.72" />
            </svg>
          </div>
          <div className="absolute top-14 px-5 py-2 rounded-full bg-rose-600/95 text-white font-extrabold text-sm tracking-wide shadow-2xl">
            😾 miss Nat cracked your screen! Check Chat!
          </div>
        </>
      )}

      {/* PIKACHU: Full-screen Thunderbolt lightning flash & crackling bolts */}
      {skinId === 'pikachu' && (
        <>
          <div
            className="absolute inset-0 bg-gradient-to-br from-yellow-200/85 via-amber-300/75 to-sky-300/70 mix-blend-screen"
            style={{ animation: 'nxFxThunderFlash 2.05s ease-out forwards' }}
          />
          <svg
            className="absolute inset-0 w-full h-full"
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            style={{ animation: 'nxFxThunderFlash 2.05s ease-out forwards' }}
          >
            <g stroke="#fef08a" strokeWidth="14" fill="none" strokeLinejoin="round" strokeLinecap="round" filter="drop-shadow(0 0 18px #facc15)">
              <path d="M210 0 L150 240 L270 280 L190 540 L310 590 L220 1000" />
              <path d="M780 0 L840 220 L710 270 L810 530 L680 580 L760 1000" />
              <path d="M510 0 L430 290 L570 330 L470 610 L580 650 L490 1000" stroke="#38bdf8" strokeWidth="10" />
            </g>
            <g stroke="#ffffff" strokeWidth="5" fill="none" strokeLinejoin="round">
              <path d="M210 0 L150 240 L270 280 L190 540 L310 590 L220 1000" />
              <path d="M780 0 L840 220 L710 270 L810 530 L680 580 L760 1000" />
              <path d="M510 0 L430 290 L570 330 L470 610 L580 650 L490 1000" />
            </g>
          </svg>
          <div className="absolute top-14 px-5 py-2 rounded-full bg-yellow-400 text-zinc-950 font-extrabold text-sm tracking-wide shadow-2xl">
            ⚡ PIKA-CHUUUU!! THUNDERBOLT!
          </div>
        </>
      )}

      {/* EEVEE: Radiant golden star burst */}
      {skinId === 'eevee' && (
        <>
          <div
            className="absolute inset-0 bg-gradient-to-tr from-amber-500/40 via-yellow-200/50 to-orange-400/35"
            style={{ animation: 'nxFxThunderFlash 2s ease-out forwards' }}
          />
          {['15%,25%', '78%,22%', '24%,72%', '74%,68%', '50%,45%', '42%,18%', '60%,82%'].map((pos, idx) => {
            const [left, top] = pos.split(',');
            return (
              <span
                key={idx}
                className="absolute text-yellow-200 drop-shadow-[0_0_16px_rgba(251,191,36,0.95)]"
                style={{ left, top, fontSize: 34 + (idx % 3) * 18, animation: `nxSkinSpark 0.9s ease-in-out infinite ${idx * 0.12}s` }}
              >
                ✦
              </span>
            );
          })}
          <div className="absolute top-14 px-5 py-2 rounded-full bg-amber-400 text-zinc-950 font-extrabold text-sm shadow-2xl">
            ✦ Eevee unleashed a Golden Star Burst!
          </div>
        </>
      )}

      {/* GENGAR: Shadow curse vignette + glowing ghost eyes */}
      {skinId === 'gengar' && (
        <>
          <div
            className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(88,28,135,0.28),rgba(24,0,46,0.88))]"
            style={{ animation: 'nxFxCrackFade 2.05s ease-out forwards' }}
          />
          <div className="flex flex-col items-center gap-4" style={{ animation: 'nxFxCrackFade 2.05s ease-out forwards' }}>
            <svg width="260" height="120" viewBox="0 0 260 120" fill="none">
              <path d="M24 22 L106 60 L30 76 Z" fill="#ef4444" filter="drop-shadow(0 0 18px #ef4444)" />
              <path d="M236 22 L154 60 L230 76 Z" fill="#ef4444" filter="drop-shadow(0 0 18px #ef4444)" />
              <path d="M36 92 Q130 132 224 92 Q130 106 36 92 Z" fill="#ffffff" filter="drop-shadow(0 0 16px #a855f7)" />
            </svg>
          </div>
          <div className="absolute top-14 px-5 py-2 rounded-full bg-purple-700 text-white font-extrabold text-sm shadow-2xl border border-fuchsia-400/50">
            👻 Gengar cast Shadow Curse!
          </div>
        </>
      )}

      {/* MOCHI PANDA: Bamboo leaf storm */}
      {skinId === 'panda' && (
        <>
          <div className="absolute inset-0 bg-emerald-950/25" style={{ animation: 'nxFxCrackFade 2s ease-out forwards' }} />
          {[8, 22, 36, 52, 68, 82, 92].map((left, idx) => (
            <span
              key={idx}
              className="absolute text-4xl drop-shadow-lg"
              style={{ left: `${left}%`, bottom: '-8vh', animation: `nxFxBubbleRise 1.75s ease-out ${idx * 0.1}s forwards` }}
            >
              {idx % 2 === 0 ? '🌿' : '🎋'}
            </span>
          ))}
          <div className="absolute top-14 px-5 py-2 rounded-full bg-emerald-500 text-zinc-950 font-extrabold text-sm shadow-2xl">
            🌿 Mochi Panda threw Bamboo Leaves!
          </div>
        </>
      )}

      {/* KIKO SHIBA: Mega zoomie paw streaks */}
      {skinId === 'shiba' && (
        <>
          <div className="absolute inset-0 bg-orange-500/15" style={{ animation: 'nxFxCrackFade 2s ease-out forwards' }} />
          {[18, 36, 56, 74].map((top, idx) => (
            <div
              key={idx}
              className="absolute left-0 text-4xl whitespace-nowrap drop-shadow-lg"
              style={{ top: `${top}%`, animation: `nxFxZoomStreak 1.4s ease-out ${idx * 0.15}s forwards` }}
            >
              🐾 ✦ 🐾 ✦ 💨
            </div>
          ))}
          <div className="absolute top-14 px-5 py-2 rounded-full bg-orange-500 text-white font-extrabold text-sm shadow-2xl">
            🐾 Kiko Shiba activated Mega Zoomies!
          </div>
        </>
      )}

      {/* BUBBLES AXOLOTL: Rainbow bubble tsunami */}
      {skinId === 'axolotl' && (
        <>
          <div className="absolute inset-0 bg-gradient-to-t from-pink-500/30 via-cyan-400/20 to-violet-500/20" style={{ animation: 'nxFxCrackFade 2s ease-out forwards' }} />
          {[6, 16, 26, 38, 48, 58, 68, 78, 88].map((left, idx) => (
            <span
              key={idx}
              className="absolute rounded-full border-2 border-white/80 bg-gradient-to-tr from-pink-300/50 via-cyan-200/40 to-violet-300/50 shadow-xl"
              style={{
                width: 34 + (idx % 3) * 20,
                height: 34 + (idx % 3) * 20,
                left: `${left}%`,
                bottom: '-12vh',
                animation: `nxFxBubbleRise 1.85s ease-out ${idx * 0.08}s forwards`
              }}
            />
          ))}
          <div className="absolute top-14 px-5 py-2 rounded-full bg-pink-500 text-white font-extrabold text-sm shadow-2xl">
            🫧 Bubbles unleashed a Bubble Tsunami!
          </div>
        </>
      )}
    </div>,
    document.body
  );
}

function EyePair({
  cxL = 25,
  cxR = 37,
  cy = 24.5,
  r = 3,
  gaze = { x: 0, y: 0 },
  happy = false,
  angry = false,
  pupilColor = '#0f172a',
  sclera = '#ffffff',
  stroke = '#1e293b'
}) {
  if (happy && !angry) {
    return (
      <>
        <path d={`M${cxL - 3} ${cy + 0.5} Q${cxL} ${cy - 3} ${cxL + 3} ${cy + 0.5}`} stroke={stroke} strokeWidth="2.1" strokeLinecap="round" fill="none" />
        <path d={`M${cxR - 3} ${cy + 0.5} Q${cxR} ${cy - 3} ${cxR + 3} ${cy + 0.5}`} stroke={stroke} strokeWidth="2.1" strokeLinecap="round" fill="none" />
      </>
    );
  }
  return (
    <>
      <ellipse cx={cxL} cy={cy} rx={r} ry={r + 0.25} fill={sclera} stroke={stroke} strokeWidth="0.6" />
      <ellipse cx={cxR} cy={cy} rx={r} ry={r + 0.25} fill={sclera} stroke={stroke} strokeWidth="0.6" />
      <g style={{ transform: `translate(${gaze.x}px, ${gaze.y}px)`, transition: 'transform 85ms ease-out' }}>
        <circle cx={cxL} cy={cy} r={r * 0.64} fill={pupilColor} />
        <circle cx={cxL + r * 0.25} cy={cy - r * 0.25} r={r * 0.24} fill="#ffffff" />
      </g>
      <g style={{ transform: `translate(${gaze.x}px, ${gaze.y}px)`, transition: 'transform 85ms ease-out' }}>
        <circle cx={cxR} cy={cy} r={r * 0.64} fill={pupilColor} />
        <circle cx={cxR + r * 0.25} cy={cy - r * 0.25} r={r * 0.24} fill="#ffffff" />
      </g>
      {angry && (
        <>
          <path d={`M${cxL - 3.6} ${cy - 4.2} L${cxL + 3.4} ${cy - 1.6}`} stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />
          <path d={`M${cxR + 3.6} ${cy - 4.2} L${cxR - 3.4} ${cy - 1.6}`} stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />
        </>
      )}
    </>
  );
}

export default function HubMascotAvatar({
  skinId = 'miss-nat',
  playingWithBall = false,
  musicPlaying = false,
  burstActive = false,
  angry = false,
  emotion = 'happy',
  unreadCount = 0,
  speechText = '',
  pointToChat = false,
  anchorRef = null,
  preview = false
}) {
  const [gaze, setGaze] = useState({ x: 0, y: 0, tilt: 0 });
  const [action, setAction] = useState('idle');
  const meta = getHubSkinMeta(skinId);

  useEffect(() => {
    if (preview) return;
    const onMove = (e) => {
      const el = anchorRef?.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.42;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, dist / 180);
      const nx = (dx / dist) * reach;
      const ny = (dy / dist) * reach;
      setGaze({ x: nx * 1.45, y: ny * 1.0, tilt: nx * 6.5 });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [anchorRef, preview]);

  useEffect(() => {
    if (playingWithBall || preview || angry) {
      setAction('idle');
      return;
    }
    const seq = ['idle', 'wave', 'idle', 'happy', 'idle', 'stretch'];
    let i = 0;
    const t = setInterval(() => {
      i = (i + 1) % seq.length;
      setAction(seq[i]);
    }, 3900);
    return () => clearInterval(t);
  }, [playingWithBall, preview, angry]);

  const effectiveEmotion = angry ? 'furious' : emotion;
  const isSad = effectiveEmotion === 'sad';
  const isLovely = effectiveEmotion === 'lovely';
  const isPlayful = effectiveEmotion === 'playful';
  const isAngryMood = angry || effectiveEmotion === 'angry' || effectiveEmotion === 'furious';
  const isFurious = angry || effectiveEmotion === 'furious';
  const emotionMeta = HUB_EMOTIONS[effectiveEmotion] || HUB_EMOTIONS.happy;
  const energized = playingWithBall || burstActive || isAngryMood;
  const isHappy = (action === 'happy' || effectiveEmotion === 'happy' || isLovely) && !isAngryMood && !isSad;
  const motionClass = isFurious
    ? 'nx-skin-angry'
    : effectiveEmotion === 'angry'
    ? 'nx-skin-angry'
    : musicPlaying && !energized
    ? 'nx-skin-dance'
    : isPlayful
    ? 'nx-skin-playful'
    : isSad
    ? 'nx-skin-sad'
    : skinId === 'axolotl' && !energized
    ? 'nx-skin-float'
    : skinId === 'shiba' && energized
    ? 'nx-skin-zoomie'
    : '';
  const sizeW = preview ? 56 : 70;
  const sizeH = preview ? 52 : 66;

  return (
    <span
      className={`relative inline-flex items-end justify-center select-none ${motionClass}`}
      style={{ width: sizeW, height: sizeH }}
    >
      <HubSkinStyles />

      {/* Live dynamic mini speech bubble */}
      {!preview && speechText && (
        <span
          className={`pointer-events-none absolute bottom-full mb-1.5 right-0 w-max max-w-[230px] whitespace-normal break-words text-center leading-snug px-3 py-1.5 rounded-2xl text-[11px] font-bold shadow-xl border backdrop-blur-md transition-all z-10 ${emotionMeta.bubbleClass}`}
        >
          {speechText}
        </span>
      )}

      {/* Animated pointer pointing toward the Chat panel when unread messages exist */}
      {!preview && pointToChat && unreadCount > 0 && (
        <span className="nx-skin-point-arrow pointer-events-none absolute -left-11 bottom-6 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-extrabold shadow-lg ring-1 ring-white/70">
          <span>←</span>
          <span>Chat</span>
        </span>
      )}

      {/* Ambient glow aura tied to skin accent */}
      <span
        className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 w-12 h-8 rounded-full blur-xl opacity-45 transition-opacity"
        style={{ backgroundColor: angry ? '#ef4444' : meta.accent, opacity: energized || musicPlaying ? 0.65 : 0.25 }}
        aria-hidden="true"
      />

      {/* Grounded shadow */}
      <span
        className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 w-11 h-2.5 rounded-full bg-black/40 blur-[3px]"
        aria-hidden="true"
      />

      {/* === SKIN-SPECIFIC FLOATING EFFECTS === */}
      {skinId === 'miss-nat' && isHappy && !energized && (
        <>
          <span className="nx-skin-orb-1 pointer-events-none absolute -top-1 left-2 text-[11px] text-rose-400">♥</span>
          <span className="nx-skin-orb-2 pointer-events-none absolute top-0 right-2 text-[9px] text-pink-300">♥</span>
        </>
      )}

      {skinId === 'pikachu' && (energized || musicPlaying) && (
        <>
          <svg className="nx-skin-bolt-1 pointer-events-none absolute -top-2 -left-1.5" width="16" height="20" viewBox="0 0 16 20" fill="none">
            <path d="M9 1L2 11h5l-1 8 8-11H9l0-7z" fill="#fde047" stroke="#f59e0b" strokeWidth="0.8" />
          </svg>
          <svg className="nx-skin-bolt-2 pointer-events-none absolute -top-2 -right-1.5" width="15" height="19" viewBox="0 0 16 20" fill="none">
            <path d="M9 1L2 11h5l-1 8 8-11H9l0-7z" fill="#fef08a" stroke="#38bdf8" strokeWidth="0.8" />
          </svg>
          {energized && (
            <span className="nx-skin-spark-1 pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 text-[12px] text-yellow-300 drop-shadow">⚡</span>
          )}
        </>
      )}

      {skinId === 'eevee' && (energized || musicPlaying || isHappy) && (
        <>
          <span className="nx-skin-spark-1 pointer-events-none absolute -top-1.5 left-1 text-[11px] text-amber-300 drop-shadow">✦</span>
          <span className="nx-skin-spark-2 pointer-events-none absolute top-0 right-1 text-[10px] text-yellow-200 drop-shadow">✧</span>
        </>
      )}

      {skinId === 'gengar' && (energized || musicPlaying) && (
        <>
          <span className="nx-skin-orb-1 pointer-events-none absolute top-2 left-1 h-2.5 w-2.5 rounded-full bg-purple-400 shadow-[0_0_8px_#a855f7]" />
          <span className="nx-skin-orb-2 pointer-events-none absolute top-3 right-1 h-2 w-2 rounded-full bg-fuchsia-400 shadow-[0_0_8px_#e879f9]" />
          {energized && <span className="nx-skin-orb-3 pointer-events-none absolute top-0 left-1/2 h-2 w-2 rounded-full bg-violet-300 shadow-[0_0_8px_#c084fc]" />}
        </>
      )}

      {skinId === 'panda' && (energized || isHappy) && (
        <>
          <span className="nx-skin-orb-1 pointer-events-none absolute -top-1 left-2 text-[11px] text-emerald-400 drop-shadow">🌿</span>
          <span className="nx-skin-orb-2 pointer-events-none absolute top-0 right-2 text-[10px] text-rose-400 drop-shadow">♥</span>
        </>
      )}

      {skinId === 'shiba' && (energized || isHappy) && (
        <>
          <span className="nx-skin-spark-1 pointer-events-none absolute -top-1 left-1.5 text-[10px] text-amber-300">✦</span>
          <span className="nx-skin-spark-2 pointer-events-none absolute -top-1 right-1.5 text-[10px] text-orange-300">♥</span>
        </>
      )}

      {skinId === 'axolotl' && (energized || musicPlaying || isHappy) && (
        <>
          <span className="nx-skin-orb-1 pointer-events-none absolute top-1 left-2 h-2.5 w-2.5 rounded-full border border-pink-200 bg-pink-300/40" />
          <span className="nx-skin-orb-2 pointer-events-none absolute top-2 right-2 h-3 w-3 rounded-full border border-cyan-200 bg-cyan-300/40" />
          <span className="nx-skin-orb-3 pointer-events-none absolute top-0 left-1/2 h-2 w-2 rounded-full border border-violet-200 bg-violet-300/40" />
        </>
      )}

      {musicPlaying && !energized && (
        <span className="nx-skin-orb-1 pointer-events-none absolute -top-2 right-3 text-[11px] text-emerald-300 drop-shadow">♪</span>
      )}

      {/* Emotion particles */}
      {!preview && isSad && (
        <span className="nx-skin-tear pointer-events-none absolute top-5 left-4 text-[11px] text-sky-400 drop-shadow">💧</span>
      )}
      {!preview && isLovely && (
        <>
          <span className="nx-skin-orb-1 pointer-events-none absolute -top-1 left-2 text-[12px] text-pink-400 drop-shadow">♥</span>
          <span className="nx-skin-orb-2 pointer-events-none absolute top-0 right-1 text-[10px] text-rose-300 drop-shadow">♡</span>
        </>
      )}
      {!preview && isPlayful && (
        <span className="nx-skin-spark-1 pointer-events-none absolute -top-1 left-1 text-[12px] text-amber-300 drop-shadow">✦</span>
      )}
      {isAngryMood && !preview && (
        <span className={`pointer-events-none absolute -top-1 right-0 text-[13px] font-black text-rose-500 drop-shadow ${isFurious ? 'animate-ping' : ''}`}>💢</span>
      )}

      {/* === SVG CHARACTER ART === */}
      <svg
        width={preview ? 54 : 66}
        height={preview ? 49 : 60}
        viewBox="0 0 64 58"
        fill="none"
        aria-hidden="true"
        className="overflow-visible drop-shadow-[0_7px_14px_rgba(0,0,0,0.48)]"
      >
        <defs>
          <linearGradient id="nxCatFurSkin" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fffaf3" />
            <stop offset="65%" stopColor="#fde6c4" />
            <stop offset="100%" stopColor="#f8c98a" />
          </linearGradient>
          <linearGradient id="nxCatStripeSkin" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fb923c" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
          <linearGradient id="nxPikaFur" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="60%" stopColor="#facc15" />
            <stop offset="100%" stopColor="#eab308" />
          </linearGradient>
          <linearGradient id="nxEeveeFur" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e5b887" />
            <stop offset="65%" stopColor="#c68e53" />
            <stop offset="100%" stopColor="#925e2e" />
          </linearGradient>
          <linearGradient id="nxGengarFur" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#7e22ce" />
            <stop offset="55%" stopColor="#6b21a8" />
            <stop offset="100%" stopColor="#3b0764" />
          </linearGradient>
          <linearGradient id="nxShibaFur" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fdba74" />
            <stop offset="65%" stopColor="#ea580c" />
            <stop offset="100%" stopColor="#c2410c" />
          </linearGradient>
          <linearGradient id="nxAxoSkin" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fce7f3" />
            <stop offset="65%" stopColor="#f9a8d4" />
            <stop offset="100%" stopColor="#f472b6" />
          </linearGradient>
        </defs>

        {skinId === 'miss-nat' && (
          <>
            <path className={musicPlaying || angry ? 'nx-skin-wag' : 'nx-skin-wag-slow'} d="M17 44 C5 42, 4 27, 11 22" stroke="url(#nxCatStripeSkin)" strokeWidth="5.2" strokeLinecap="round" />
            <ellipse cx="31" cy="42.5" rx="14.5" ry="11.2" fill="url(#nxCatFurSkin)" stroke="#d97706" strokeWidth="1.5" />
            <path d="M21 37 C23.5 34, 28 35, 27.5 40 C25 41.8, 21 41, 21 37Z" fill="#f59e0b" opacity="0.55" />
            <ellipse cx="31.5" cy="45" rx="7.8" ry="6.2" fill="#fffdf9" opacity="0.92" />
            <path d="M20.5 34.5 Q31 39 41.5 34.5" stroke={angry ? '#ef4444' : musicPlaying ? '#10b981' : '#0ea5e9'} strokeWidth="2.8" strokeLinecap="round" />
            <circle cx="31" cy="37.6" r="2.6" fill={angry ? '#fb7185' : musicPlaying ? '#34d399' : '#38bdf8'} stroke="#ffffff" strokeWidth="0.9" />
            <ellipse cx="24" cy="51.2" rx="4.2" ry="2.7" fill="#fffaf3" stroke="#d97706" strokeWidth="1.2" />
            <ellipse cx="38" cy="51.2" rx="4.2" ry="2.7" fill="#fffaf3" stroke="#d97706" strokeWidth="1.2" />
            <g style={{ transform: `rotate(${gaze.tilt}deg)`, transformOrigin: '31px 32px', transition: 'transform 140ms ease-out' }}>
              <path d="M18.5 22 L15 7.5 L27.5 16 Z" fill="url(#nxCatFurSkin)" stroke="#d97706" strokeWidth="1.4" strokeLinejoin="round" />
              <path d="M18.8 19.2 L16.9 10.8 L24.6 16 Z" fill="#fda4af" />
              <path d="M43.5 22 L47 7.5 L34.5 16 Z" fill="url(#nxCatFurSkin)" stroke="#d97706" strokeWidth="1.4" strokeLinejoin="round" />
              <path d="M43.2 19.2 L45.1 10.8 L37.4 16 Z" fill="#fda4af" />
              <ellipse cx="31" cy="24.5" rx="14.5" ry="11.8" fill="url(#nxCatFurSkin)" stroke="#d97706" strokeWidth="1.5" />
              <path d="M27.2 14.3 L28.2 17.8 M31 13.4 L31 17.3 M34.8 14.3 L33.8 17.8" stroke="url(#nxCatStripeSkin)" strokeWidth="1.8" strokeLinecap="round" opacity="0.88" />
              <ellipse cx="21.5" cy="27.5" rx="2.7" ry="1.5" fill="#fb7185" opacity={angry ? 0.85 : 0.5} />
              <ellipse cx="40.5" cy="27.5" rx="2.7" ry="1.5" fill="#fb7185" opacity={angry ? 0.85 : 0.5} />
              <EyePair gaze={gaze} happy={isHappy} angry={angry} stroke="#d97706" />
              <path d="M29.6 27 L32.4 27 L31 28.6 Z" fill="#f43f5e" />
              {angry ? (
                <path d="M27.5 30.8 Q31 28.8 34.5 30.8" stroke="#78350f" strokeWidth="1.4" strokeLinecap="round" fill="none" />
              ) : (
                <path d="M28.2 29.6 Q29.6 31.1 31 29.6 Q32.4 31.1 33.8 29.6" stroke="#78350f" strokeWidth="1.25" strokeLinecap="round" fill="none" />
              )}
              <path d="M17.5 25.8 L11.5 24.8 M17.7 28.1 L12 28.9" stroke="#b45309" strokeWidth="1.1" strokeLinecap="round" opacity="0.78" />
              <path d="M44.5 25.8 L50.5 24.8 M44.3 28.1 L50 28.9" stroke="#b45309" strokeWidth="1.1" strokeLinecap="round" opacity="0.78" />
            </g>
          </>
        )}

        {skinId === 'pikachu' && (
          <>
            <path className={energized || musicPlaying ? 'nx-skin-wag' : 'nx-skin-wag-slow'} d="M18 43 L11 39 L14 33 L6 28 L12 26 L16 32 L13 37 L20 40 Z" fill="#facc15" stroke="#a16207" strokeWidth="1.2" strokeLinejoin="round" />
            <ellipse cx="32" cy="43" rx="13.5" ry="11" fill="url(#nxPikaFur)" stroke="#a16207" strokeWidth="1.4" />
            <ellipse cx="25" cy="51.5" rx="4" ry="2.4" fill="#fde047" stroke="#a16207" strokeWidth="1.1" />
            <ellipse cx="39" cy="51.5" rx="4" ry="2.4" fill="#fde047" stroke="#a16207" strokeWidth="1.1" />
            <g style={{ transform: `rotate(${gaze.tilt}deg)`, transformOrigin: '32px 32px', transition: 'transform 140ms ease-out' }}>
              <path d="M21 19 L11 3 L26 14 Z" fill="url(#nxPikaFur)" stroke="#a16207" strokeWidth="1.3" strokeLinejoin="round" />
              <path d="M14.5 8.5 L11 3 L18 7.5 Z" fill="#18181b" />
              <path d="M43 19 L53 3 L38 14 Z" fill="url(#nxPikaFur)" stroke="#a16207" strokeWidth="1.3" strokeLinejoin="round" />
              <path d="M49.5 8.5 L53 3 L46 7.5 Z" fill="#18181b" />
              <ellipse cx="32" cy="24.5" rx="14.2" ry="11.5" fill="url(#nxPikaFur)" stroke="#a16207" strokeWidth="1.4" />
              <circle className={energized || musicPlaying ? 'nx-skin-cheek-glow' : ''} cx="21.5" cy="27.5" r="3.6" fill={angry ? '#fde047' : energized ? '#fb7185' : '#ef4444'} stroke={angry ? '#ef4444' : 'none'} strokeWidth="1.4" />
              <circle className={energized || musicPlaying ? 'nx-skin-cheek-glow' : ''} cx="42.5" cy="27.5" r="3.6" fill={angry ? '#fde047' : energized ? '#fb7185' : '#ef4444'} stroke={angry ? '#ef4444' : 'none'} strokeWidth="1.4" />
              <EyePair cxL={26} cxR={38} cy={23.5} r={2.8} gaze={gaze} happy={isHappy} angry={angry} stroke="#713f12" />
              <ellipse cx="32" cy="26.4" rx="1.1" ry="0.7" fill="#18181b" />
              {angry ? (
                <path d="M28.2 30.8 Q32 28.4 35.8 30.8" stroke="#713f12" strokeWidth="1.4" strokeLinecap="round" fill="none" />
              ) : (
                <path d="M28.6 29.2 Q30.3 31 32 29.2 Q33.7 31 35.4 29.2" stroke="#713f12" strokeWidth="1.3" strokeLinecap="round" fill="none" />
              )}
            </g>
          </>
        )}

        {skinId === 'eevee' && (
          <>
            <path className={musicPlaying || energized ? 'nx-skin-wag' : 'nx-skin-wag-slow'} d="M19 43 C6 40, 3 25, 13 21 C18 20, 21 30, 19 43 Z" fill="url(#nxEeveeFur)" stroke="#78350f" strokeWidth="1.3" />
            <path d="M9 26 C11 22, 14 21, 16 23 C14 27, 11 28, 9 26 Z" fill="#fef3c7" />
            <ellipse cx="32" cy="43" rx="12.8" ry="10.5" fill="url(#nxEeveeFur)" stroke="#78350f" strokeWidth="1.3" />
            <path d="M17 34 Q24 41 32 39 Q40 41 47 34 Q42 30 32 31 Q22 30 17 34 Z" fill="#fef3c7" stroke="#b45309" strokeWidth="1.1" strokeLinejoin="round" />
            <ellipse cx="25" cy="51.2" rx="3.8" ry="2.4" fill="#c68e53" stroke="#78350f" strokeWidth="1.1" />
            <ellipse cx="39" cy="51.2" rx="3.8" ry="2.4" fill="#c68e53" stroke="#78350f" strokeWidth="1.1" />
            <g style={{ transform: `rotate(${gaze.tilt}deg)`, transformOrigin: '32px 32px', transition: 'transform 140ms ease-out' }}>
              <path d="M20 20 L10 4 L27 14 Z" fill="url(#nxEeveeFur)" stroke="#78350f" strokeWidth="1.3" strokeLinejoin="round" />
              <path d="M19.5 17.5 L13.5 8.5 L24 14 Z" fill="#5c3317" />
              <path d="M44 20 L54 4 L37 14 Z" fill="url(#nxEeveeFur)" stroke="#78350f" strokeWidth="1.3" strokeLinejoin="round" />
              <path d="M44.5 17.5 L50.5 8.5 L40 14 Z" fill="#5c3317" />
              <ellipse cx="32" cy="24.5" rx="13.8" ry="11.2" fill="url(#nxEeveeFur)" stroke="#78350f" strokeWidth="1.3" />
              <path d="M28 13.8 Q32 9 36 13.8" fill="url(#nxEeveeFur)" stroke="#78350f" strokeWidth="1.1" />
              <EyePair cxL={26} cxR={38} cy={24.5} r={3.1} gaze={gaze} happy={isHappy} angry={angry} pupilColor="#3b1d0a" stroke="#78350f" />
              <circle cx="32" cy="27.2" r="1.1" fill="#3b1d0a" />
              <path d={angry ? 'M29 30.8 Q32 29 35 30.8' : 'M29.4 29.8 Q32 31.8 34.6 29.8'} stroke="#5c3317" strokeWidth="1.25" strokeLinecap="round" fill="none" />
            </g>
          </>
        )}

        {skinId === 'gengar' && (
          <>
            <ellipse cx="32" cy="34" rx="19" ry="18" fill="url(#nxGengarFur)" stroke="#3b0764" strokeWidth="1.5" />
            <path d="M17 22 L12 8 L25 16 Z" fill="url(#nxGengarFur)" stroke="#3b0764" strokeWidth="1.3" strokeLinejoin="round" />
            <path d="M47 22 L52 8 L39 16 Z" fill="url(#nxGengarFur)" stroke="#3b0764" strokeWidth="1.3" strokeLinejoin="round" />
            <path d="M26 17 L29 10 L32 16 L35 10 L38 17" fill="url(#nxGengarFur)" stroke="#3b0764" strokeWidth="1.2" strokeLinejoin="round" />
            <ellipse cx="22" cy="50.5" rx="5.2" ry="3.2" fill="#581c87" stroke="#3b0764" strokeWidth="1.2" />
            <ellipse cx="42" cy="50.5" rx="5.2" ry="3.2" fill="#581c87" stroke="#3b0764" strokeWidth="1.2" />
            <g style={{ transform: `rotate(${gaze.tilt * 0.6}deg)`, transformOrigin: '32px 28px', transition: 'transform 140ms ease-out' }}>
              <path d="M19 24 L29 29 L20 31 Z" fill={angry ? '#fef08a' : '#ef4444'} stroke="#7f1d1d" strokeWidth="0.9" />
              <path d="M45 24 L35 29 L44 31 Z" fill={angry ? '#fef08a' : '#ef4444'} stroke="#7f1d1d" strokeWidth="0.9" />
              <circle cx={24 + gaze.x * 0.7} cy={28 + gaze.y * 0.5} r="1.2" fill="#fef2f2" />
              <circle cx={40 + gaze.x * 0.7} cy={28 + gaze.y * 0.5} r="1.2" fill="#fef2f2" />
              <path d="M19 36 Q32 45 45 36 Q32 39.5 19 36 Z" fill="#ffffff" stroke="#3b0764" strokeWidth="1.2" />
              <path d="M24 38 L24 40.5 M29 39.2 L29 42 M35 39.2 L35 42 M40 38 L40 40.5" stroke="#3b0764" strokeWidth="1" />
            </g>
          </>
        )}

        {skinId === 'panda' && (
          <>
            <ellipse cx="32" cy="43" rx="14.5" ry="11" fill="#ffffff" stroke="#27272a" strokeWidth="1.5" />
            <path d="M18 39 Q32 33 46 39 L44 43 Q32 39 20 43 Z" fill="#18181b" />
            <ellipse cx="23.5" cy="51.2" rx="4.6" ry="2.8" fill="#18181b" />
            <ellipse cx="40.5" cy="51.2" rx="4.6" ry="2.8" fill="#18181b" />
            <path d="M42 44 C49 41, 52 36, 48 34 C44 35, 42 40, 42 44 Z" fill="#22c55e" stroke="#15803d" strokeWidth="1" />
            <g style={{ transform: `rotate(${gaze.tilt}deg)`, transformOrigin: '32px 32px', transition: 'transform 140ms ease-out' }}>
              <circle cx="19" cy="14.5" r="5.2" fill="#18181b" />
              <circle cx="45" cy="14.5" r="5.2" fill="#18181b" />
              <ellipse cx="32" cy="24.5" rx="15" ry="12" fill="#ffffff" stroke="#27272a" strokeWidth="1.5" />
              <ellipse cx="25" cy="24.5" rx="4.6" ry="3.8" transform="rotate(-14 25 24.5)" fill="#18181b" />
              <ellipse cx="39" cy="24.5" rx="4.6" ry="3.8" transform="rotate(14 39 24.5)" fill="#18181b" />
              <EyePair cxL={25.5} cxR={38.5} cy={24.2} r={2.2} gaze={gaze} happy={isHappy} angry={angry} pupilColor="#09090b" sclera="#ffffff" stroke="#ffffff" />
              <ellipse cx="20.5" cy="28.5" rx="2.5" ry="1.4" fill="#fb7185" opacity="0.55" />
              <ellipse cx="43.5" cy="28.5" rx="2.5" ry="1.4" fill="#fb7185" opacity="0.55" />
              <ellipse cx="32" cy="27.2" rx="1.9" ry="1.3" fill="#18181b" />
              <path d={angry ? 'M29 31 Q32 29.2 35 31' : 'M29.4 29.8 Q32 31.6 34.6 29.8'} stroke="#18181b" strokeWidth="1.25" strokeLinecap="round" fill="none" />
            </g>
          </>
        )}

        {skinId === 'shiba' && (
          <>
            <path className={musicPlaying || energized ? 'nx-skin-wag' : 'nx-skin-wag-slow'} d="M18 42 C10 41, 8 31, 15 29 C19 28, 20 34, 16 35" stroke="#ea580c" strokeWidth="5" strokeLinecap="round" fill="none" />
            <ellipse cx="32" cy="43" rx="14" ry="10.8" fill="url(#nxShibaFur)" stroke="#9a3412" strokeWidth="1.4" />
            <ellipse cx="32" cy="45.5" rx="8.5" ry="6.2" fill="#fff7ed" />
            <path d="M20 34.5 Q32 39 44 34.5" stroke="#0d9488" strokeWidth="3.2" strokeLinecap="round" />
            <ellipse cx="24.5" cy="51.2" rx="4.1" ry="2.6" fill="#fff7ed" stroke="#9a3412" strokeWidth="1.1" />
            <ellipse cx="39.5" cy="51.2" rx="4.1" ry="2.6" fill="#fff7ed" stroke="#9a3412" strokeWidth="1.1" />
            <g style={{ transform: `rotate(${gaze.tilt}deg)`, transformOrigin: '32px 32px', transition: 'transform 140ms ease-out' }}>
              <path d="M19 21 L15 8 L28 16 Z" fill="url(#nxShibaFur)" stroke="#9a3412" strokeWidth="1.3" strokeLinejoin="round" />
              <path d="M19.5 18.2 L17.3 11.4 L25 16 Z" fill="#fed7aa" />
              <path d="M45 21 L49 8 L36 16 Z" fill="url(#nxShibaFur)" stroke="#9a3412" strokeWidth="1.3" strokeLinejoin="round" />
              <path d="M44.5 18.2 L46.7 11.4 L39 16 Z" fill="#fed7aa" />
              <ellipse cx="32" cy="24.5" rx="14.8" ry="11.8" fill="url(#nxShibaFur)" stroke="#9a3412" strokeWidth="1.4" />
              <path d="M18 26 Q24 23 32 25 Q40 23 46 26 Q45 35 32 35 Q19 35 18 26 Z" fill="#fff7ed" />
              <ellipse cx="26" cy="19.5" rx="2.2" ry="1.2" fill="#fff7ed" />
              <ellipse cx="38" cy="19.5" rx="2.2" ry="1.2" fill="#fff7ed" />
              <EyePair cxL={25.5} cxR={38.5} cy={24} r={2.6} gaze={gaze} happy={isHappy} angry={angry} stroke="#7c2d12" />
              <ellipse cx="32" cy="26.8" rx="1.9" ry="1.3" fill="#18181b" />
              <path d={angry ? 'M29 30.8 Q32 29 35 30.8' : 'M29.2 29.4 Q32 31.8 34.8 29.4'} stroke="#7c2d12" strokeWidth="1.3" strokeLinecap="round" fill="none" />
              {energized && !angry && <ellipse cx="32" cy="31.5" rx="2" ry="2.2" fill="#fb7185" />}
            </g>
          </>
        )}

        {skinId === 'axolotl' && (
          <>
            <g stroke="#ec4899" strokeWidth="2.8" strokeLinecap="round">
              <path d="M17 22 L9 18 M16 26 L7 26 M17 30 L9 33" />
              <path d="M47 22 L55 18 M48 26 L57 26 M47 30 L55 33" />
            </g>
            <path className={musicPlaying || energized ? 'nx-skin-wag' : 'nx-skin-wag-slow'} d="M18 45 C10 47, 7 39, 13 37" stroke="#f472b6" strokeWidth="6" strokeLinecap="round" fill="none" />
            <ellipse cx="32" cy="43" rx="13.5" ry="10.2" fill="url(#nxAxoSkin)" stroke="#db2777" strokeWidth="1.3" />
            <ellipse cx="32" cy="45" rx="8" ry="5.8" fill="#fdf2f8" />
            <ellipse cx="24.5" cy="51.2" rx="3.8" ry="2.2" fill="#fbcfe8" stroke="#db2777" strokeWidth="1" />
            <ellipse cx="39.5" cy="51.2" rx="3.8" ry="2.2" fill="#fbcfe8" stroke="#db2777" strokeWidth="1" />
            <g style={{ transform: `rotate(${gaze.tilt}deg)`, transformOrigin: '32px 32px', transition: 'transform 140ms ease-out' }}>
              <ellipse cx="32" cy="24.8" rx="15.5" ry="12" fill="url(#nxAxoSkin)" stroke="#db2777" strokeWidth="1.3" />
              <ellipse cx="21.5" cy="27.8" rx="2.8" ry="1.6" fill="#fb7185" opacity="0.55" />
              <ellipse cx="42.5" cy="27.8" rx="2.8" ry="1.6" fill="#fb7185" opacity="0.55" />
              <EyePair cxL={25.5} cxR={38.5} cy={24.2} r={2.6} gaze={gaze} happy={isHappy} angry={angry} pupilColor="#1e1b4b" stroke="#db2777" />
              <path d={angry ? 'M27.8 30.8 Q32 28.6 36.2 30.8' : 'M27.8 28.8 Q32 32.2 36.2 28.8'} stroke="#9d174d" strokeWidth="1.4" strokeLinecap="round" fill="none" />
            </g>
          </>
        )}
      </svg>

      {skinId === 'miss-nat' && energized && (
        <span className="nx-cat-ball-wrap absolute -right-4 bottom-0.5 pointer-events-none">
          <svg width="20" height="20" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="nx-cat-ball-spin drop-shadow-[0_3px_8px_rgba(239,68,68,0.75)]">
            <circle cx="9" cy="9" r="7.5" fill="#ef4444" />
            <path d="M3 8.5 Q9 4 15 9.5" stroke="#fecaca" strokeWidth="1.1" strokeLinecap="round" opacity="0.75" />
            <path d="M5 13.5 Q9 7 14 4" stroke="#7f1d1d" strokeWidth="1.05" strokeLinecap="round" opacity="0.55" />
            <circle cx="6.2" cy="5.8" r="1.5" fill="#ffffff" opacity="0.78" />
          </svg>
        </span>
      )}
    </span>
  );
}
