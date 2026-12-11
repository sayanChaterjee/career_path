import Link from "next/link";

export function LogoMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="9" fill="var(--inverse)" />
      <path
        d="M8 22.5c3.5 0 4.5-6.5 8-6.5s4.5-6.5 8-6.5"
        fill="none"
        stroke="var(--inverse-fg)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="8" cy="22.5" r="2.4" fill="var(--inverse-fg)" />
      <circle cx="24" cy="9.5" r="2.4" fill="var(--brand)" />
    </svg>
  );
}

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="group flex items-center gap-2.5 font-semibold tracking-tight">
      <LogoMark className="size-7 transition-transform duration-500 ease-out-expo group-hover:rotate-[-8deg]" />
      <span className="text-[15px]">CareerPath</span>
    </Link>
  );
}
