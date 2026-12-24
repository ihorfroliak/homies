import { SignInForm } from "@/ui/forms";

export const metadata = { title: "Logowanie" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { wygasla } = await searchParams;
  return <main className="login"><div className="panel"><div><h1>Panel zespołu</h1><p className="lead">Tylko dla osób, które pracują w Homies.</p></div><SignInForm expired={wygasla === "1"} /></div></main>;
}
