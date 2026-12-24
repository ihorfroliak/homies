import type { Metadata } from "next";

import { LegalPage } from "@/legal/document";
import { privacy } from "@/legal/terms";

export const metadata: Metadata = { title: "Polityka prywatności (projekt) | Homies", robots: { index: false, follow: false } };
export default function Page() { return <LegalPage document={privacy} />; }
