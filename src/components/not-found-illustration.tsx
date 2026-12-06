import { useId } from "react";

interface NotFoundIllustrationProps {
  className?: string;
}

export function NotFoundIllustration({ className }: NotFoundIllustrationProps) {
  const uid = useId().replace(/:/g, "");
  const dotPatternId = `daybreak-dots-${uid}`;
  const radialFadeId = `daybreak-fade-${uid}`;
  const fadeMaskId = `daybreak-mask-${uid}`;
  const dawnGlowId = `daybreak-glow-${uid}`;

  return (
    <svg
      viewBox="0 0 360 200"
      fill="none"
      aria-hidden="true"
      className={
        className
          ? `w-full max-w-[340px] h-auto select-none ${className}`
          : "w-full max-w-[340px] h-auto select-none"
      }
    >
      <defs>
        <pattern
          id={dotPatternId}
          width="12"
          height="12"
          patternUnits="userSpaceOnUse"
        >
          <circle
            cx="1.5"
            cy="1.5"
            r="0.85"
            fill="var(--muted-foreground)"
            fillOpacity="0.28"
          />
        </pattern>

        <radialGradient id={radialFadeId} cx="50%" cy="54%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
          <stop offset="68%" stopColor="#ffffff" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>

        <mask id={fadeMaskId}>
          <rect width="360" height="200" fill={`url(#${radialFadeId})`} />
        </mask>

        <radialGradient id={dawnGlowId} cx="50%" cy="100%" r="70%">
          <stop offset="0%" stopColor="var(--selection)" stopOpacity="0.24" />
          <stop offset="55%" stopColor="var(--selection)" stopOpacity="0.08" />
          <stop offset="100%" stopColor="var(--selection)" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Subtle atmospheric dot field */}
      <rect
        x="12"
        y="8"
        width="336"
        height="184"
        fill={`url(#${dotPatternId})`}
        mask={`url(#${fadeMaskId})`}
      />

      {/* Soft Klein Periwinkle dawn glow above horizon */}
      <path d="M88 152 A64 64 0 0 1 216 152 Z" fill={`url(#${dawnGlowId})`} />

      {/* Minimal rising horizon arc */}
      <path
        d="M114 152 A38 38 0 0 1 190 152"
        stroke="var(--selection)"
        strokeWidth="1.25"
        strokeOpacity="0.58"
      />

      {/* Editorial horizon rule */}
      <line
        x1="44"
        y1="152"
        x2="316"
        y2="152"
        stroke="var(--border)"
        strokeWidth="1"
      />

      {/* Open broadsheet / book left page */}
      <path
        d="M152 152 C136 147 112 146 88 150 L88 106 C112 102 136 104 152 111 Z"
        fill="var(--background)"
        stroke="currentColor"
        strokeOpacity="0.82"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />

      {/* Left page editorial lines */}
      <line
        x1="99"
        y1="118"
        x2="138"
        y2="120"
        stroke="var(--muted-foreground)"
        strokeOpacity="0.55"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <line
        x1="99"
        y1="127"
        x2="142"
        y2="129"
        stroke="var(--muted-foreground)"
        strokeOpacity="0.4"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <line
        x1="99"
        y1="136"
        x2="131"
        y2="137.5"
        stroke="var(--muted-foreground)"
        strokeOpacity="0.35"
        strokeWidth="1.25"
        strokeLinecap="round"
      />

      {/* Missing right page (dashed outline) */}
      <path
        d="M152 152 C168 147 192 146 216 150 L216 106 C192 102 168 104 152 111"
        fill="var(--background)"
        fillOpacity="0.55"
        stroke="currentColor"
        strokeOpacity="0.38"
        strokeWidth="1.25"
        strokeDasharray="3 3"
        strokeLinejoin="round"
      />

      {/* Trajectory path where the missing sheet drifted */}
      <path
        d="M186 122 C196 92 222 86 244 74"
        stroke="var(--muted-foreground)"
        strokeOpacity="0.55"
        strokeWidth="1.25"
        strokeDasharray="3 4"
        strokeLinecap="round"
      />
      <circle cx="186" cy="122" r="2" fill="var(--selection)" fillOpacity="0.85" />

      {/* Drifting loose leaf */}
      <g className="not-found-page-drift">
        <g transform="translate(246 28) rotate(8)">
          <path
            d="M0 4 Q0 0 4 0 L34 0 L46 12 L46 58 Q46 62 42 62 L4 62 Q0 62 0 58 Z"
            fill="var(--card)"
            stroke="currentColor"
            strokeOpacity="0.86"
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          {/* Folded Klein Periwinkle dog-ear corner */}
          <path
            d="M34 0 L34 10 Q34 12 36 12 L46 12 Z"
            fill="var(--selection)"
            fillOpacity="0.92"
            stroke="currentColor"
            strokeOpacity="0.86"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          {/* Minimal lines on drifting sheet */}
          <line
            x1="9"
            y1="19"
            x2="31"
            y2="19"
            stroke="var(--foreground)"
            strokeOpacity="0.7"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <line
            x1="9"
            y1="28"
            x2="36"
            y2="28"
            stroke="var(--muted-foreground)"
            strokeOpacity="0.5"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
          <line
            x1="9"
            y1="36"
            x2="34"
            y2="36"
            stroke="var(--muted-foreground)"
            strokeOpacity="0.45"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
          <line
            x1="9"
            y1="44"
            x2="25"
            y2="44"
            stroke="var(--muted-foreground)"
            strokeOpacity="0.35"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
        </g>
      </g>
    </svg>
  );
}
