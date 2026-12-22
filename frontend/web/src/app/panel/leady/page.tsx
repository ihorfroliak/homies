import { e } from "@/engagement/copy";
import { ConversationWorkspace } from "@/engagement/conversations";
export const metadata = { title: e.inbox + " | Homies", robots: { index: false, follow: false } };
export default function Page() { return <ConversationWorkspace provider />; }
