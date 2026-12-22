import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AuthForm, EngagementProvider } from "./session";
import { toE164 } from "./phone";

const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const fetchMock = vi.fn<typeof fetch>();
let signedIn = false;
let confirmStatus = 200;

beforeEach(() => {
  signedIn = false; confirmStatus = 200;
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset().mockImplementation(async (path) => {
    if (path === "/bff/auth/session") return response(signedIn ? { authenticated: true, user: { id: "a", name: "", phoneVerified: true, emailVerified: false } } : { authenticated: false });
    if (path === "/bff/auth/code/start") return response({ channel: "phone", destination_masked: "+48***200", expires_in: 600 });
    if (path === "/bff/auth/code/confirm") { signedIn = confirmStatus === 200; return response(signedIn ? { authenticated: true, created: true } : { detail: "Invalid or expired code" }, confirmStatus); }
    return response({ items: [], total: 0 });
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const sent = (path: string) => fetchMock.mock.calls.filter(([p]) => p === path).map(([, init]) => JSON.parse(String(init!.body)));
const mount = () => render(<EngagementProvider><AuthForm /></EngagementProvider>);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("sign in with a code", () => {
  it("takes a Polish number as people write it, then the code, and is in", async () => {
    mount();
    click("Telefon");
    fireEvent.change(screen.getByLabelText("Numer telefonu"), { target: { value: "600 100 200" } });
    click("Wyślij kod");
    const code = await screen.findByLabelText(/^Kod z wiadomości/);
    expect(code).toHaveFocus();
    expect(screen.getByText("+48***200")).toBeInTheDocument();
    expect(sent("/bff/auth/code/start")).toEqual([{ phone: "+48600100200" }]);
    fireEvent.change(code, { target: { value: "12 34-56" } });
    click("Wejdź");
    expect(await screen.findByText(/Zalogowano/, { selector: "p:has(a)" })).toBeInTheDocument();
    expect(sent("/bff/auth/code/confirm")).toEqual([{ phone: "+48600100200", code: "123456" }]);
  });

  it("explains a refused code, keeps the step and does not resend at once", async () => {
    confirmStatus = 400;
    mount();
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "anna@example.com" } });
    click("Wyślij kod");
    fireEvent.change(await screen.findByLabelText(/^Kod z wiadomości/), { target: { value: "000000" } });
    click("Wejdź");
    expect(await screen.findByRole("alert")).toHaveTextContent("Kod jest nieprawidłowy lub wygasł");
    expect(screen.getByRole("button", { name: /^Wyślij kod ponownie \(\d+ s\)$/ })).toBeDisabled();
    click("Zmień adres e-mail");
    expect(screen.getByLabelText("E-mail")).toHaveValue("anna@example.com");
  });

  it("keeps the typed address when switching to a password", async () => {
    mount();
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "anna@example.com" } });
    click("Mam hasło");
    await waitFor(() => expect(screen.getByLabelText("Hasło")).toBeInTheDocument());
    expect(screen.getByLabelText("E-mail")).toHaveValue("anna@example.com");
  });
});

it.each([
  ["600 100 200", "+48600100200"], ["+48 600-100-200", "+48600100200"],
  ["0048600100200", "+48600100200"], ["+380 50 123 45 67", "+380501234567"],
])("reads the number %s as %s", (typed, e164) => expect(toE164(typed)).toBe(e164));
