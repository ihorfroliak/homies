import Link from "next/link";

import { load } from "@/lib/api";
import { Shell, type Work } from "@/ui/shell";

export default async function Page() {
  const work = await load<Work>("/v1/admin/work");
  const tiles = [["/wlasnosc", work.ownership_claims, "Prawo do mieszkania", "Bez tego właściciel nie opublikuje oferty."], ["/zdjecia", work.photos, "Nowe zdjęcia", "Pojawią się w ofercie po zatwierdzeniu."], ["/zgloszenia", work.moderation_targets, "Zgłoszenia", "Najpilniejsze są na górze listy."]] as const;
  const empty = tiles.every(([, n]) => n === 0);
  return (
    <Shell here="start" title="Do zrobienia" lead={empty ? "Wszystko zrobione. Nic nie czeka." : "Zacznij od lewej: właściciele czekają na nas."}>
      <div className="tiles">{tiles.map(([href, n, name, why]) => <Link key={href} prefetch={false} className="tile" href={href}><b>{n}</b><h2>{name}</h2><span>{why}</span></Link>)}</div>
    </Shell>
  );
}
