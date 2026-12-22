import { e } from "@/engagement/copy";
import { ConversationWorkspace } from "@/engagement/conversations";
export const metadata = { title: e.inbox + " | Homies", robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <ConversationWorkspace provider conversationId={id} />; }
