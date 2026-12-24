import { notFound } from "next/navigation";

import { RequireSession } from "@/engagement/session";
import { p } from "@/panel/copy";
import { ManageListing } from "@/panel/manage";
import styles from "@/panel/panel.module.css";

export const metadata = { title: `${p.manage} | Homies`, robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[A-Za-z0-9-]{1,64}$/.test(id)) notFound();
  return <div className={`container ${styles.page}`}><RequireSession><ManageListing id={id} /></RequireSession></div>;
}
