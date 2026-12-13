import { SiteFooter, SiteNav } from "@/components/landing/site-chrome";
import { SlowServerNotice } from "@/components/layout/slow-server";

function Backdrop() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[46rem] overflow-hidden"
    >
      <div className="bg-dots absolute inset-0 [mask-image:radial-gradient(ellipse_70%_70%_at_50%_0%,#000_20%,transparent_75%)]" />
      <div className="absolute -top-48 left-1/2 h-[30rem] w-[56rem] -translate-x-[75%] rounded-full bg-(--glow-1) blur-3xl" />
      <div className="absolute -top-40 left-1/2 h-[26rem] w-[44rem] -translate-x-[10%] rounded-full bg-(--glow-2) blur-3xl" />
      <div className="absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent via-brand/40 to-transparent" />
    </div>
  );
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteNav />
      <div className="relative isolate flex flex-1 flex-col">
        <Backdrop />
        {children}
      </div>
      <SiteFooter />
      <SlowServerNotice />
    </>
  );
}
