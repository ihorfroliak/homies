import { load } from "@/lib/api";
import { label } from "@/lib/labels";
import { PAGE_SIZE, Pager, Shell, pageOf } from "@/ui/shell";

export const metadata = { title: "Użytkownicy" };
interface Person { id: string; email: string | null; role: string; full_name: string }

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const page = pageOf((await searchParams).strona);
  const people = await load<Person[]>(`/v1/admin/users?limit=${PAGE_SIZE}&offset=${(page - 1) * PAGE_SIZE}`);
  return (
    <Shell here="uzytkownicy" title="Użytkownicy" lead="Od najnowszych. Tylko do odczytu.">
      <div className="scroll"><table>
        <thead><tr><th scope="col">Imię i nazwisko</th><th scope="col">E-mail</th><th scope="col">Rola</th><th scope="col">Numer konta</th></tr></thead>
        <tbody>{people.map((x) => <tr key={x.id}><td>{x.full_name || "—"}</td><td>{x.email ?? "Tylko telefon"}</td><td>{label(x.role)}</td><td><code>{x.id.slice(0, 8)}</code></td></tr>)}</tbody>
      </table></div>
      <Pager page={page} more={people.length === PAGE_SIZE} href={(n) => `/uzytkownicy?strona=${n}`} />
    </Shell>
  );
}
