import { load, type Schema } from "@/lib/api";
import { when } from "@/lib/labels";
import { PhotoForm } from "@/ui/forms";
import { PAGE_SIZE, Pager, Shell, pageOf } from "@/ui/shell";

export const metadata = { title: "Nowe zdjęcia" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const page = pageOf((await searchParams).strona);
  const photos = await load<Schema<"PhotoPage">>(`/v1/admin/media?limit=${PAGE_SIZE}&offset=${(page - 1) * PAGE_SIZE}`);
  return (
    <Shell here="zdjecia" title="Nowe zdjęcia" lead="Zatwierdź, jeśli widać mieszkanie. Odrzuć, gdy są na nim osoby, dokumenty, numery telefonów, znaki wodne innych portali albo coś, co nie jest mieszkaniem.">
      {photos.items.length === 0 ? <p className="panel">Nie ma nowych zdjęć.</p> : null}
      <ul className="photos">{photos.items.map((x, i) => {
        const about = x.listings.map((l) => l.title).join(", ") || "Mieszkanie bez oferty";
        return (
          <li key={x.id} className="panel">
            {/* eslint-disable-next-line @next/next/no-img-element -- private bytes, never the optimiser */}
            <a href={`/media/${x.id}`} target="_blank" rel="noopener"><img src={`/media/${x.id}`} alt={`Zdjęcie ${i + 1}: ${about}. Otwórz w pełnym rozmiarze`} loading="lazy" /></a>
            <div><h2>{about}</h2><p className="note">{when(x.created_at)}{x.width_px ? `, ${x.width_px}×${x.height_px}` : ""}</p></div>
            <PhotoForm id={x.id} about={`Zdjęcie ${i + 1}: ${about}`} />
          </li>
        );
      })}</ul>
      <Pager page={page} more={photos.total > page * PAGE_SIZE} href={(n) => `/zdjecia?strona=${n}`} />
    </Shell>
  );
}
