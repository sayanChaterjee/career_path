import { SiteFooter, SiteNav } from "@/components/landing/site-chrome";
import { SlowServerNotice } from "@/components/layout/slow-server";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteNav />
      <div className="flex flex-1 flex-col">{children}</div>
      <SiteFooter />
      <SlowServerNotice />
    </>
  );
}
