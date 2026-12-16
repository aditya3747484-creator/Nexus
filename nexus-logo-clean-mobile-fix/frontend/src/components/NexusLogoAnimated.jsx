export default function NexusLogoAnimated({ size = 'md', className = '' }) {
  const dims =
    size === 'hero'
      ? 'h-24 w-24 rounded-3xl'
      : size === 'sm'
      ? 'h-9 w-9 rounded-xl'
      : 'h-14 w-14 rounded-2xl';

  const svgSize = size === 'hero' ? 'h-14 w-14' : size === 'sm' ? 'h-5 w-5' : 'h-8 w-8';

  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 ${dims} ${className}`}>
      {/* Rotating Gemini-style conic aurora halo */}
      <div
        className={`absolute -inset-[2px] ${size === 'hero' ? 'rounded-[26px]' : size === 'sm' ? 'rounded-[13px]' : 'rounded-[18px]'} nx-logo-halo opacity-85 blur-[4px]`}
        aria-hidden="true"
      />
      <div
        className={`absolute inset-0 ${dims} bg-zinc-950/95 border border-white/15 shadow-xl overflow-hidden flex items-center justify-center`}
      >
        <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/20 via-cyan-500/10 to-violet-500/25 pointer-events-none" />
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`${svgSize} relative z-10 overflow-visible`}
        >
          <defs>
            <linearGradient id="nxLogoGrad" x1="6" y1="16" x2="58" y2="48" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#34d399" />
              <stop offset="50%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#a78bfa" />
            </linearGradient>
          </defs>
          {/* Glowing infinity orbit */}
          <path
            d="M21 20C13.8 20 8 25.4 8 32C8 38.6 13.8 44 21 44C27.2 44 30.8 37.8 32 32C33.2 26.2 36.8 20 43 20C50.2 20 56 25.4 56 32C56 38.6 50.2 44 43 44C36.8 44 33.2 37.8 32 32C30.8 26.2 27.2 20 21 20Z"
            stroke="url(#nxLogoGrad)"
            strokeWidth="4.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="nx-logo-infinity"
          />
          {/* Central 4-point Gemini-inspired spark */}
          <path
            d="M32 21L34.2 29.8L43 32L34.2 34.2L32 43L29.8 34.2L21 32L29.8 29.8L32 21Z"
            fill="url(#nxLogoGrad)"
            className="nx-logo-spark"
          />
          {/* Orbiting sparkle dot */}
          <circle cx="32" cy="10" r="2.2" fill="#e0f2fe" className="nx-logo-orbit" />
        </svg>
      </div>
    </div>
  );
}
