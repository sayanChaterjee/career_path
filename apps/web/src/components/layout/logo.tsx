import Link from "next/link";

export function LogoMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b7cff" />
          <stop offset="1" stopColor="#5ad1ff" />
        </linearGradient>
      </defs>
      <rect
        x="0.5"
        y="0.5"
        width="31"
        height="31"
        rx="9"
        fill="#0b0b0e"
        stroke="rgb(255 255 255 / 0.14)"
      />
      <path
        d="M8 22.5c3.5 0 4.5-6.5 8-6.5s4.5-6.5 8-6.5"
        fill="none"
        stroke="url(#logo-g)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="8" cy="22.5" r="2.3" fill="#fafafa" />
      <circle cx="24" cy="9.5" r="2.3" fill="url(#logo-g)" />
    </svg>
  );
}

export function Logo() {
  return (
    <Link href="/" className="group flex items-center gap-2.5 font-semibold tracking-tight">
      <LogoMark className="size-7 transition-transform duration-500 ease-out-expo group-hover:rotate-[-8deg]" />
      <span className="text-[15px]">
        Career<span className="text-gradient">Path</span>
      </span>
    </Link>
  );
}
