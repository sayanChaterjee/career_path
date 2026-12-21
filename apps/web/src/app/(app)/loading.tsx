import { Page } from "@/components/layout/shell";
import { Loading } from "@/components/ui/feedback";

export default function AppLoading() {
  return (
    <Page>
      <Loading className="pt-4 sm:pt-10" lines={6} />
    </Page>
  );
}
