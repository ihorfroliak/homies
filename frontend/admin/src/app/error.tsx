"use client";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <main className="login"><div className="panel" role="alert"><h1>Nie udało się wczytać</h1><p>Serwer nie odpowiedział. Nic się nie zmieniło.</p><button className="b" data-kind="go" onClick={reset}>Spróbuj ponownie</button></div></main>;
}
