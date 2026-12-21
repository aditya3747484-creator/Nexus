import { useMemo } from 'react';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const THEME_PALETTES = {
  midnight: {
    sky: ['#090d1f', '#172047', '#2b2b6b'],
    glow: 'rgba(129, 140, 248, 0.34)',
    hill1: '#1a2350',
    hill2: '#0f1636',
    accent: '#a5b4fc',
    moon: '#e0e7ff',
    light: false,
    stars: 46,
    motes: '✦',
    scene: 'mountains'
  },
  lavender: {
    // Cozy Dusk Pastel Lavender — rich & eye-friendly, zero white glare
    sky: ['#b8a4e3', '#9e86d4', '#7e65b8'],
    glow: 'rgba(196, 181, 253, 0.38)',
    hill1: '#7a5fb5',
    hill2: '#61489b',
    accent: '#3b1d7a',
    moon: '#efe7ff',
    light: true,
    stars: 12,
    motes: '✦',
    scene: 'dreamy-light'
  },
  aurora: {
    sky: ['#041317', '#082c36', '#0e454f'],
    glow: 'rgba(45, 212, 191, 0.38)',
    hill1: '#0a333b',
    hill2: '#051e24',
    accent: '#5eead4',
    moon: '#ccfbf1',
    light: false,
    stars: 40,
    motes: '·',
    scene: 'aurora'
  },
  ocean: {
    sky: ['#051526', '#0a3052', '#145a82'],
    glow: 'rgba(56, 189, 248, 0.36)',
    hill1: '#0e4c75',
    hill2: '#072a45',
    accent: '#7dd3fc',
    moon: '#e0f2fe',
    light: false,
    stars: 30,
    motes: '○',
    scene: 'ocean'
  },
  crimson: {
    sky: ['#16050c', '#3d0e22', '#701a38'],
    glow: 'rgba(251, 113, 133, 0.36)',
    hill1: '#360c1d',
    hill2: '#1f0611',
    accent: '#fda4af',
    moon: '#ffe4e6',
    light: false,
    stars: 34,
    motes: '·',
    scene: 'crimson'
  },
  cyber: {
    sky: ['#090418', '#1d0b3b', '#3f1266'],
    glow: 'rgba(232, 121, 249, 0.42)',
    hill1: '#1a0a36',
    hill2: '#0a0417',
    accent: '#22d3ee',
    moon: '#f0abfc',
    light: false,
    stars: 28,
    motes: '✦',
    scene: 'cyber'
  },
  sunset: {
    sky: ['#1e102e', '#752947', '#de6c45'],
    glow: 'rgba(251, 146, 60, 0.44)',
    hill1: '#592038',
    hill2: '#2d1022',
    accent: '#fdba74',
    moon: '#ffedd5',
    light: false,
    stars: 20,
    motes: '·',
    scene: 'sunset'
  },
  amoled: {
    sky: ['#000000', '#020807', '#04120e'],
    glow: 'rgba(16, 185, 129, 0.22)',
    hill1: '#051a14',
    hill2: '#010504',
    accent: '#34d399',
    moon: '#d1fae5',
    light: false,
    stars: 44,
    motes: '·',
    scene: 'amoled'
  },
  paper: {
    // Calm Matte Paper — soft overcast blue-grey, zero flashbang
    sky: ['#b7c8e0', '#98b0d0', '#7c98be'],
    glow: 'rgba(191, 219, 254, 0.34)',
    hill1: '#748fb5',
    hill2: '#5c779d',
    accent: '#1e3a8a',
    moon: '#e8effa',
    light: true,
    stars: 0,
    motes: '○',
    scene: 'paper'
  },
  warm: {
    // Cozy Toasted Chai / Terracotta Warm — soft amber parchment, zero glare
    sky: ['#cfa884', '#b98962', '#9e6d48'],
    glow: 'rgba(253, 212, 168, 0.34)',
    hill1: '#996a47',
    hill2: '#7c5133',
    accent: '#5c2414',
    moon: '#f5dfc7',
    light: true,
    stars: 0,
    motes: '·',
    scene: 'warm'
  }
};

export default function ThemeGlassBackdrop({ themeId = 'midnight' }) {
  const key = THEME_PALETTES[themeId] ? themeId : 'midnight';
  const pal = THEME_PALETTES[key];

  const { stars, motes } = useMemo(() => {
    const rand = mulberry32(key.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 31, 13));
    const starList = pal.stars
      ? Array.from({ length: pal.stars }, (_, i) => ({
          id: i,
          x: rand() * 1200,
          y: rand() * 380,
          r: 0.8 + rand() * 1.8,
          o: 0.25 + rand() * 0.65,
          d: 2.5 + rand() * 4,
          delay: rand() * 3
        }))
      : [];
    const moteList = Array.from({ length: pal.light ? 12 : 10 }, (_, i) => ({
      id: i,
      left: 5 + rand() * 90,
      top: 10 + rand() * 75,
      dur: 8 + rand() * 10,
      delay: rand() * 5,
      size: pal.light ? 10 + rand() * 8 : 8 + rand() * 7
    }));
    return { stars: starList, motes: moteList };
  }, [key, pal.stars, pal.light]);

  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden select-none z-0" aria-hidden="true">
      <div
        className="absolute inset-0 transition-all duration-700"
        style={{ background: `linear-gradient(165deg, ${pal.sky[0]} 0%, ${pal.sky[1]} 52%, ${pal.sky[2]} 100%)` }}
      />

      {/* Slowly breathing ambient glow */}
      <div
        className="absolute -top-24 right-[10%] w-[55vw] h-[55vw] max-w-[680px] max-h-[680px] rounded-full opacity-85"
        style={{
          background: `radial-gradient(circle, ${pal.glow} 0%, transparent 68%)`,
          animation: 'nxBackdropBreathe 9s ease-in-out infinite'
        }}
      />

      <svg className="absolute inset-0 w-full h-full" viewBox="0 0 1200 720" preserveAspectRatio="xMidYMax slice">
        <defs>
          <radialGradient id={`nx-moon-${key}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={pal.moon} stopOpacity="0.98" />
            <stop offset="65%" stopColor={pal.moon} stopOpacity="0.45" />
            <stop offset="100%" stopColor={pal.moon} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`nx-aurora-${key}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0" />
            <stop offset="35%" stopColor="#2dd4bf" stopOpacity="0.34" />
            <stop offset="70%" stopColor="#38bdf8" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#a78bfa" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Twinkling stars */}
        {stars.map((s) => (
          <circle
            key={s.id}
            cx={s.x}
            cy={s.y}
            r={s.r}
            fill="#ffffff"
            opacity={s.o}
            style={{ animation: `nxStarTwinkle ${s.d}s ease-in-out ${s.delay}s infinite` }}
          />
        ))}

        {/* Dark moon / shooting star themes */}
        {(pal.scene === 'mountains' || pal.scene === 'crimson' || pal.scene === 'amoled') && (
          <>
            <circle cx="940" cy="175" r="92" fill={`url(#nx-moon-${key})`} />
            <circle cx="940" cy="175" r="36" fill={pal.moon} opacity="0.92" />
            {pal.scene !== 'amoled' && (
              <line x1="650" y1="68" x2="735" y2="122" stroke={pal.accent} strokeWidth="2" strokeLinecap="round" opacity="0.55" />
            )}
          </>
        )}

        {/* Pastel Lavender Light World */}
        {pal.scene === 'dreamy-light' && (
          <>
            <circle cx="920" cy="175" r="130" fill={`url(#nx-moon-${key})`} opacity="0.95" />
            <circle cx="920" cy="175" r="44" fill="#e9dcff" opacity="0.78" />
            <g style={{ animation: 'nxCloudDrift 18s ease-in-out infinite' }}>
              <path d="M130,210 Q180,165 245,205 Q295,175 340,210 Q360,228 320,236 L150,236 Q105,232 130,210 Z" fill="#dfd0fb" opacity="0.62" />
            </g>
            <g style={{ animation: 'nxCloudDrift 24s ease-in-out reverse infinite' }}>
              <path d="M720,275 Q765,235 830,270 Q875,245 920,275 Q940,292 900,298 L740,298 Q700,295 720,275 Z" fill="#d5c2f7" opacity="0.54" />
            </g>
          </>
        )}

        {/* Aurora */}
        {pal.scene === 'aurora' && (
          <g style={{ animation: 'nxBackdropBreathe 11s ease-in-out infinite' }}>
            <path d="M-50,240 Q280,100 580,210 T1260,150 L1260,310 Q900,240 580,320 T-50,330 Z" fill={`url(#nx-aurora-${key})`} />
            <path d="M-50,310 Q320,180 650,275 T1260,210 L1260,390 Q880,320 620,380 T-50,410 Z" fill={`url(#nx-aurora-${key})`} opacity="0.7" />
          </g>
        )}

        {/* Cyber */}
        {pal.scene === 'cyber' && (
          <>
            <circle cx="600" cy="360" r="145" fill={`url(#nx-moon-${key})`} opacity="0.78" />
            <circle cx="600" cy="360" r="88" fill="#e879f9" opacity="0.52" />
            <g stroke={pal.accent} strokeWidth="1" opacity="0.28">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <line key={i} x1="0" y1={485 + i * 38} x2="1200" y2={485 + i * 38} />
              ))}
              {[-600, -420, -240, -60, 120, 300, 480, 660, 840, 1020, 1200, 1380, 1560, 1740].map((x, i) => (
                <line key={i} x1="600" y1="455" x2={x} y2="720" />
              ))}
            </g>
          </>
        )}

        {/* Sunset */}
        {pal.scene === 'sunset' && (
          <>
            <circle cx="600" cy="400" r="175" fill={`url(#nx-moon-${key})`} opacity="0.88" />
            <circle cx="600" cy="400" r="82" fill="#fdba74" opacity="0.86" />
          </>
        )}

        {/* Paper Light World */}
        {pal.scene === 'paper' && (
          <>
            <circle cx="960" cy="155" r="110" fill={`url(#nx-moon-${key})`} opacity="0.95" />
            <g style={{ animation: 'nxCloudDrift 22s ease-in-out infinite' }}>
              <path d="M120,190 Q175,145 240,185 Q295,155 340,190 Q360,210 320,218 L145,218 Q100,215 120,190 Z" fill="#dce6f4" opacity="0.62" />
            </g>
            <g style={{ animation: 'nxCloudDrift 28s ease-in-out reverse infinite' }}>
              <path d="M740,245 Q790,205 855,240 Q905,215 950,245 Q970,262 930,270 L765,270 Q725,268 740,245 Z" fill="#cfdcef" opacity="0.54" />
            </g>
          </>
        )}

        {/* Warm Light World */}
        {pal.scene === 'warm' && (
          <>
            <circle cx="910" cy="200" r="135" fill={`url(#nx-moon-${key})`} opacity="0.95" />
            <circle cx="910" cy="200" r="48" fill="#f2cca0" opacity="0.68" />
            <g style={{ animation: 'nxCloudDrift 26s ease-in-out infinite' }}>
              <path d="M160,220 Q210,180 275,215 Q325,190 365,220 Q385,238 345,246 L175,246 Q135,242 160,220 Z" fill="#ecd2b4" opacity="0.55" />
            </g>
          </>
        )}

        {/* Layered landscape / waves */}
        {pal.scene === 'ocean' ? (
          <>
            <path d="M0,455 Q180,415 360,455 T720,455 T1080,455 T1440,455 L1200,720 L0,720 Z" fill={pal.hill1} opacity="0.72" />
            <path d="M0,535 Q200,490 400,535 T800,535 T1200,535 L1200,720 L0,720 Z" fill={pal.hill2} opacity="0.92" />
            <circle cx="920" cy="180" r="42" fill={pal.moon} opacity="0.88" />
            <ellipse cx="920" cy="520" rx="68" ry="8" fill={pal.accent} opacity="0.28" />
            <ellipse cx="920" cy="560" rx="95" ry="6" fill={pal.accent} opacity="0.18" />
          </>
        ) : (
          <>
            <path d="M0,505 Q260,395 540,480 T1020,435 T1200,475 L1200,720 L0,720 Z" fill={pal.hill1} opacity={pal.light ? '0.58' : '0.74'} />
            <path d="M0,585 Q320,485 650,565 T1200,535 L1200,720 L0,720 Z" fill={pal.hill2} opacity={pal.light ? '0.70' : '0.92'} />
          </>
        )}

        {/* Cozy pine silhouettes for aurora/midnight */}
        {(pal.scene === 'aurora' || pal.scene === 'midnight') && (
          <g fill={pal.hill2} opacity="0.85">
            {[90, 140, 185, 995, 1045, 1110].map((px, i) => (
              <polygon key={i} points={`${px - 22},610 ${px},${535 - (i % 3) * 18} ${px + 22},610`} />
            ))}
          </g>
        )}
      </svg>

      {/* Gentle floating ambient motes */}
      {motes.map((m) => (
        <span
          key={m.id}
          className="absolute select-none"
          style={{
            left: `${m.left}%`,
            top: `${m.top}%`,
            fontSize: `${m.size}px`,
            color: pal.accent,
            opacity: pal.light ? 0.35 : 0.45,
            animation: `nxMoteFloat ${m.dur}s ease-in-out ${m.delay}s infinite`
          }}
        >
          {pal.motes}
        </span>
      ))}

      <style>{`
        @keyframes nxBackdropBreathe {
          0%, 100% { transform: scale(1); opacity: 0.8; }
          50% { transform: scale(1.06); opacity: 1; }
        }
        @keyframes nxCloudDrift {
          0%, 100% { transform: translateX(0px); }
          50% { transform: translateX(28px); }
        }
        @keyframes nxStarTwinkle {
          0%, 100% { opacity: 0.3; }
          50% { opacity: 0.95; }
        }
        @keyframes nxMoteFloat {
          0%, 100% { transform: translateY(0px) translateX(0px); }
          50% { transform: translateY(-16px) translateX(8px); }
        }
        @media (prefers-reduced-motion: reduce) {
          .nx-backdrop-anim, [style*="nxCloudDrift"], [style*="nxStarTwinkle"], [style*="nxMoteFloat"], [style*="nxBackdropBreathe"] {
            animation: none !important;
          }
        }
      `}</style>
    </div>
  );
}
