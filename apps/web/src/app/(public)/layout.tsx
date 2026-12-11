import { SmoothScroll } from "@/components/fx/smooth-scroll";
import { SiteFooter, SiteNav } from "@/components/landing/site-chrome";

export default function PublicLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SmoothScroll />
      <SiteNav />
      <div className="flex flex-1 flex-col">{children}</div>
      <SiteFooter />
    </>
  );
}
