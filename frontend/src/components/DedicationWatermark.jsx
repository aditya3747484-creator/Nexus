import { Heart } from 'lucide-react';

export default function DedicationWatermark() {
  return (
    <>
      <style>{`
        @keyframes nxDedicationShimmer {
          0% { background-position: 0% 50%; }
          100% { background-position: 200% 50%; }
        }
        @keyframes nxDedicationFloat {
          0%, 100% { transform: translate(-50%, 0px); opacity: 0.78; }
          50% { transform: translate(-50%, -2px); opacity: 0.96; }
        }
        @keyframes nxDedicationBeat {
          0%, 100% { transform: scale(1); }
          18% { transform: scale(1.24); }
          36% { transform: scale(0.95); }
          54% { transform: scale(1.16); }
        }
        .nx-dedication-wrap {
          animation: nxDedicationFloat 4.8s ease-in-out infinite;
        }
        .nx-dedication-text {
          background-image: linear-gradient(90deg, #f43f5e, #c084fc, #60a5fa, #ec4899, #f43f5e);
          background-size: 200% auto;
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          animation: nxDedicationShimmer 6s linear infinite;
          filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.28));
        }
        .nx-dedication-heart {
          animation: nxDedicationBeat 2.1s ease-in-out infinite;
          filter: drop-shadow(0 1px 4px rgba(244, 63, 94, 0.45));
        }
      `}</style>
      <div
        aria-hidden="true"
        className="nx-dedication-wrap pointer-events-none select-none fixed left-1/2 bottom-[max(0.35rem,env(safe-area-inset-bottom))] z-[25] max-w-[96vw] px-3 py-0.5 rounded-full text-center"
      >
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[9.5px] sm:text-[11px] font-semibold tracking-wide">
          <span className="nx-dedication-text">
            The creation of a mad man for the woman he loves truly
          </span>
          <Heart className="nx-dedication-heart h-3 w-3 sm:h-3.5 sm:w-3.5 text-rose-500 fill-rose-500 shrink-0" />
        </span>
      </div>
    </>
  );
}
