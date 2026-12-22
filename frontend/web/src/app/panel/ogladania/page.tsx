import { e } from "@/engagement/copy";
import { ViewingsPage } from "@/engagement/viewings";
export const metadata = { title: e.providerViewings + " | Homies", robots: { index: false, follow: false } };
export default function Page() { return <ViewingsPage provider />; }
