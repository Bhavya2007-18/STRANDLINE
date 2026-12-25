import React from 'react';

interface TitleScreenProps {
  bestScore: number;
  muted: boolean;
  onStartTutorial: () => void;
  onStartDirect: () => void;
  onToggleMute: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  bestScore,
  muted,
  onStartTutorial,
  onStartDirect,
  onToggleMute,
}) => {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none">
      {/* Measured directional scrim over left third so sunlit 3D arena shines cleanly on right */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(95deg, rgba(12, 19, 27, 0.86) 0%, rgba(12, 19, 27, 0.56) 34%, rgba(12, 19, 27, 0.12) 64%, rgba(12, 19, 27, 0) 100%)',
        }}
      />
      <div
        className="absolute inset-x-0 bottom-0 h-28 pointer-events-none"
        style={{
          background: 'linear-gradient(0deg, rgba(12, 19, 27, 0.82) 0%, rgba(12, 19, 27, 0) 100%)',
        }}
      />

      {/* Top safe row: Audio toggle only */}
      <div className="relative z-10 flex items-center justify-end px-8 pt-6">
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="pointer-events-auto hud-chamfer-sm flex h-10 w-10 items-center justify-center bg-[#121c27]/90 border border-[#f4f1ea]/20 text-[#f4f1ea] hover:bg-[#1e2d3d] hover:border-[#0ea5e9] transition-colors cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M11 5L6 9H3v6h3l5 4V5z" fill="currentColor" fillOpacity="0.2" />
            {muted ? (
              <path d="M16 9l5 6M21 9l-5 6" stroke="#f97316" strokeLinecap="round" />
            ) : (
              <>
                <path d="M15.5 8.5a5 5 0 010 7" strokeLinecap="round" />
                <path d="M18.5 5.5a9 9 0 010 13" strokeLinecap="round" strokeOpacity="0.6" />
              </>
            )}
          </svg>
        </button>
      </div>

      {/* Asymmetric Left-Third Hero Lockup over Calm Negative Space */}
      <main className="relative z-10 flex flex-col items-start px-8 sm:px-14 max-w-2xl">
        {/* Bespoke Inline SVG Title Emblem & Architectural Lockup */}
        <svg
          viewBox="0 0 540 156"
          className="w-full max-w-[500px] h-auto mb-6 overflow-visible"
          role="img"
          aria-label="STRANDLINE"
        >
          {/* Twin Interlocking Portal Arcs (Cobalt Blue & Solar Orange) */}
          <path
            d="M 24 114 A 42 52 0 1 1 68 30"
            fill="none"
            stroke="#0ea5e9"
            strokeWidth="6.5"
            strokeLinecap="square"
          />
          <path
            d="M 88 32 A 42 52 0 1 1 44 118"
            fill="none"
            stroke="#f97316"
            strokeWidth="6.5"
            strokeLinecap="square"
          />
          {/* Taut Diagonal Grapple Strand Vector */}
          <line x1="12" y1="132" x2="108" y2="18" stroke="#f4f1ea" strokeWidth="3.5" />
          <polygon points="108,18 96,21 104,29" fill="#f4f1ea" />
          <circle cx="56" cy="74" r="6" fill="#101820" stroke="#f4f1ea" strokeWidth="2.5" />

          {/* Chamfered Display Wordmark */}
          <text
            x="128"
            y="84"
            fill="#f4f1ea"
            fontFamily="'Chakra Petch', sans-serif"
            fontWeight="700"
            fontSize="66"
            letterSpacing="4"
          >
            STRANDLINE
          </text>
          {/* Architectural structural rule */}
          <line x1="130" y1="100" x2="412" y2="100" stroke="#0ea5e9" strokeWidth="3" />
          <line x1="418" y1="100" x2="526" y2="100" stroke="#f97316" strokeWidth="3" />
          <text
            x="130"
            y="128"
            fill="#cbd5e1"
            fontFamily="'Plus Jakarta Sans', sans-serif"
            fontWeight="600"
            fontSize="16"
            letterSpacing="3.4"
          >
            GRAPPLE · PORTAL · PARKOUR ARENA
          </text>
        </svg>

        {/* Primary Action Row (2 clean actions: Guided Training & Arena Direct) */}
        <div className="flex flex-wrap items-center gap-4 pointer-events-auto">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStartTutorial();
            }}
            className="hud-chamfer group flex items-center gap-3 bg-[#f97316] hover:bg-[#fb923c] active:translate-y-[1px] text-[#0d151e] font-display font-bold text-xl tracking-wider px-8 py-3.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38bdf8]"
          >
            <span>PLAY TRAINING</span>
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5 transition-transform group-hover:translate-x-0.5"
              fill="currentColor"
            >
              <path d="M7 5l12 7-12 7V5z" />
            </svg>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onStartDirect();
            }}
            className="hud-chamfer bg-[#13202f]/92 hover:bg-[#1d3045] border border-[#f4f1ea]/26 hover:border-[#38bdf8] text-[#f4f1ea] font-display font-bold text-base tracking-wider px-6 py-3.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38bdf8]"
          >
            ARENA DIRECT
          </button>

          {bestScore > 0 && (
            <div className="flex flex-col text-left pl-2">
              <span className="text-[11px] font-semibold tracking-widest text-[#94a3b8]">
                BEST SCORE
              </span>
              <span className="font-mono-hud text-2xl font-bold text-[#f4f1ea]">
                {bestScore.toLocaleString()}
              </span>
            </div>
          )}
        </div>
      </main>

      {/* Single Flat Borderless Control-Hint Line in Bottom Safe Margin */}
      <footer className="relative z-10 px-8 sm:px-14 pb-6 pt-3">
        <p className="text-xs sm:text-sm font-medium tracking-wide text-[#dbe5ef]/90">
          WASD Move · Shift Sprint · C / Ctrl Slide · Space Jump / Wall-Kick · Right-Click or E Swing · Q / F Portals · Click Shoot · Tab Map · P Pause
        </p>
      </footer>
    </div>
  );
};
