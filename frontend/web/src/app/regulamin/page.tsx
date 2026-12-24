import type { Metadata } from "next";

import { LegalPage } from "@/legal/document";
import { terms } from "@/legal/terms";

export const metadata: Metadata = { title: "Regulamin (projekt) | Homies", robots: { index: false, follow: false } };
export default function Page() { return <LegalPage document={terms} />; }
