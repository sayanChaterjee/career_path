export function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-50 overflow-hidden bg-ink">
      <div className="bg-grid absolute inset-0 [mask-image:radial-gradient(ellipse_80%_60%_at_50%_0%,#000_40%,transparent_100%)]" />
      <div className="absolute -top-[30%] left-1/2 h-[70vh] w-[90vw] -translate-x-1/2 animate-aurora rounded-full bg-[radial-gradient(closest-side,rgb(139_124_255/0.18),transparent)] blur-3xl" />
      <div className="absolute top-[10%] -right-[20%] h-[50vh] w-[50vw] animate-aurora rounded-full bg-[radial-gradient(closest-side,rgb(90_209_255/0.10),transparent)] blur-3xl [animation-delay:-6s]" />
      <div className="absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent via-white/20 to-transparent" />
    </div>
  );
}

export function Spotlight({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 3787 2842"
      fill="none"
      className={`pointer-events-none absolute top-0 left-1/2 -z-10 h-[150%] w-[140%] max-w-none animate-spotlight opacity-0 lg:w-[90%] ${className}`}
    >
      <g filter="url(#spot-blur)">
        <ellipse
          cx="1924.71"
          cy="273.501"
          rx="1924.71"
          ry="273.501"
          transform="matrix(-0.822377 -0.568943 -0.568943 0.822377 3631.88 2291.09)"
          fill="url(#spot-fill)"
          fillOpacity="0.21"
        />
      </g>
      <defs>
        <radialGradient
          id="spot-fill"
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(1924 273) scale(1924 273)"
        >
          <stop stopColor="#ffffff" />
          <stop offset="0.6" stopColor="#c4b5fd" />
          <stop offset="1" stopColor="#8b7cff" stopOpacity="0" />
        </radialGradient>
        <filter
          id="spot-blur"
          x="0.86"
          y="0.84"
          width="3785.16"
          height="2840.26"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feFlood floodOpacity="0" result="bg" />
          <feBlend in="SourceGraphic" in2="bg" result="shape" />
          <feGaussianBlur stdDeviation="151" />
        </filter>
      </defs>
    </svg>
  );
}

export function GlowLine({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden className={`relative h-px w-full ${className}`}>
      <div className="absolute inset-0 bg-linear-to-r from-transparent via-brand/60 to-transparent" />
      <div className="absolute inset-x-[30%] -top-px h-[3px] bg-linear-to-r from-transparent via-brand-2/70 to-transparent blur-sm" />
    </div>
  );
}
