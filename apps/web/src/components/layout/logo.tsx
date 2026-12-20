import Link from "next/link";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link
      href={href}
      aria-label="CareerPath"
      className="-ml-1.5 inline-flex min-h-11 items-center text-lg font-semibold"
    >
      <span className="rounded-[3px_7px_4px_6px] bg-mark px-1.5 py-0.5 text-on-field">Career</span>
      <span className="pl-0.5">Path</span>
    </Link>
  );
}
