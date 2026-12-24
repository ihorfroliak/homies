import { randomInt, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/** ADM-001 against the real API and the synthetic seed. Owners and tenants act through the API, the team through the screens. */
const API = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:8000";
type Person = { email: string; password: string };
const manifest = () => (JSON.parse(readFileSync(process.env.E2E_ENGAGEMENT_MANIFEST!, "utf8")) as { projects: { desktop: { accounts: Record<string, Person>; listings: Record<string, string>; messages: Record<string, string> } } }).projects.desktop;
function team(): Person {
  const seed = readFileSync(join(process.cwd(), "../../backend/app/scripts/seed_e2e.py"), "utf8");
  const value = (name: string) => new RegExp(`^${name} = "([^"]+)"`, "m").exec(seed)![1]!;
  return { email: value("ADMIN_EMAIL"), password: value("ADMIN_PASSWORD") };
}
async function api<T>(request: APIRequestContext, method: string, path: string, token?: string, data?: unknown): Promise<T> {
  const reply = await request.fetch(API + path, { method, data, headers: token ? { authorization: `Bearer ${token}` } : {} });
  expect(reply.ok(), `${method} ${path}: ${reply.status()} ${(await reply.text()).slice(0, 200)}`).toBe(true);
  return (reply.status() === 204 ? undefined : await reply.json()) as T;
}
const token = async (request: APIRequestContext, who: Person) => (await api<{ access_token: string }>(request, "POST", "/v1/auth/login", undefined, who)).access_token;
async function signIn(page: Page, who: Person) {
  await page.goto("/logowanie");
  await page.getByLabel("E-mail").fill(who.email); await page.getByLabel("Hasło").fill(who.password);
  await page.getByRole("button", { name: "Zaloguj się" }).click();
}
async function scan(page: Page) {
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
}
const publicStatus = async (request: APIRequestContext, listing: string) => (await request.get(`${API}/v1/classifieds/${listing}`)).status();

test.describe.configure({ mode: "serial" });

test("only an administrator gets in, and the session is out of reach of scripts", async ({ page, context }) => {
  await page.goto("/wlasnosc"); await expect(page).toHaveURL(/\/logowanie$/); await scan(page);
  await signIn(page, manifest().accounts.provider!);
  await expect(page.getByRole("alert").filter({ hasText: "Nie udało się zalogować" })).toBeVisible();
  expect(await context.cookies()).toEqual([]);
  expect((await page.request.get(`/media/${randomUUID()}`)).status()).toBe(401);
  await signIn(page, team());
  await expect(page.getByRole("heading", { level: 1, name: "Do zrobienia" })).toBeVisible(); await scan(page);
  expect((await context.cookies()).map((c) => [c.name, c.httpOnly, c.secure, c.sameSite])).toEqual([["__Host-hm_admin", true, true, "Strict"]]);
  const reply = await page.request.get("/uzytkownicy");
  expect(reply.headers()["cache-control"]).toContain("no-store"); expect(reply.headers()["x-robots-tag"]).toContain("noindex"); expect(reply.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  await page.goto("/"); await page.getByRole("button", { name: "Wyloguj się" }).click(); await expect(page).toHaveURL(/\/logowanie$/);
  await page.goto("/uzytkownicy"); await expect(page).toHaveURL(/\/logowanie$/);
});

test("a claim and a photo are checked, and the owner can publish", async ({ page, request }) => {
  const owner = { email: `adm-${randomUUID()}@example.com`, password: `Fictional-${randomUUID()}!` }, number = String(randomInt(1000, 999_999));
  await api(request, "POST", "/v1/auth/register", undefined, { ...owner, full_name: "Próba Syntetyczna", role: "host" });
  const mine = await token(request, owner);
  await api(request, "PUT", "/v1/me/legal-identity", mine, { legal_first_name: "Anna", legal_last_name: "Fikcyjna" });
  const flat = await api<{ id: string }>(request, "POST", "/v1/properties", mine, { category: "APARTMENT", city: "Lublin", address: `ul. Próbna ${number}`, unit_number: "3", postcode: "20-001", area_m2: 30, rooms: 1 });
  const offer = await api<{ id: string }>(request, "POST", `/v1/properties/${flat.id}/classifieds`, mine, { title: `Kawalerka ${number}`, rent_amount: 200_000, open_ended: true });
  const seeded = await api<{ items: { media: { url: string }[] }[] }>(request, "GET", "/v1/classifieds?limit=50");
  const picture = await (await request.get(API + seeded.items.find((i) => i.media.length)!.media[0]!.url)).body();
  expect((await request.post(`${API}/v1/properties/${flat.id}/media?rights_declared=true`, { data: picture, headers: { authorization: `Bearer ${mine}`, "content-type": "image/jpeg" } })).status()).toBe(201);

  await signIn(page, team());
  await page.getByRole("link", { name: /^Nowe zdjęcia/ }).first().click();
  const photo = page.getByRole("listitem").filter({ hasText: `Kawalerka ${number}` });
  await expect.poll(() => photo.locator("img").evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
  await scan(page); await photo.getByRole("button", { name: "Zatwierdź" }).click(); await expect(photo).toHaveCount(0);

  await page.getByRole("link", { name: /^Prawo do mieszkania/ }).click();
  const claim = page.getByRole("listitem").filter({ hasText: `Próbna ${number}` });
  await expect(claim).toContainText("Anna Fikcyjna"); await scan(page);
  await expect(claim.getByRole("button", { name: "Potwierdź prawo" })).toBeDisabled();
  await claim.getByRole("checkbox").check(); await claim.getByRole("button", { name: "Potwierdź prawo" }).click(); await expect(claim).toHaveCount(0);
  await api(request, "POST", `/v1/classifieds/${offer.id}/publish`, mine); expect(await publicStatus(request, offer.id)).toBe(200);

  await page.getByRole("link", { name: "Potwierdzone" }).click();
  await claim.getByRole("checkbox").check(); await claim.getByRole("button", { name: "Cofnij prawo" }).click(); await expect(claim).toHaveCount(0);
  expect(await publicStatus(request, offer.id)).toBe(404);
});

test("a reported listing is reviewed on request, hidden, and a decision made meanwhile is never overwritten", async ({ page, request }) => {
  const { accounts, listings } = manifest(), id = listings.phone!;
  const admin = await token(request, team());
  await api(request, "POST", "/v1/reports", await token(request, accounts.phone_seeker!), { target_type: "LISTING", target_id: id, reason: "FAKE", text: "Fikcyjne zgłoszenie: mieszkanie nie istnieje." });
  const reviews = async () => (await api<{ entity_id: string; action: string }[]>(request, "GET", "/v1/admin/audit?limit=50", admin)).filter((x) => x.entity_id === id && /view|review/.test(x.action)).length;
  const before = await reviews();

  await signIn(page, team()); await page.waitForURL("**/"); await page.goto("/zgloszenia"); await scan(page);
  const row = page.getByRole("row").filter({ hasText: id.slice(0, 8) });
  await row.getByRole("link").hover(); await page.waitForTimeout(500); expect(await reviews()).toBe(before); // looking at the list is not a review
  await row.getByRole("link", { name: /^Rozpocznij przegląd/ }).click();
  await expect(page.getByText("mieszkanie nie istnieje")).toBeVisible(); expect(await reviews()).toBe(before + 1); await scan(page);

  await page.getByLabel(/^Ukryj ofertę/).check(); await page.getByLabel("Powód").selectOption("FAKE"); await page.getByLabel(/^Notatka/).fill("Sprawdzone, adres nie istnieje.");
  await api(request, "POST", "/v1/admin/moderation/decisions", admin, { target_type: "LISTING", target_id: id, action: "CONTENT_EDIT_REQUIRED", reason_code: "FAKE", expected_head_decision_id: null });
  await page.getByRole("button", { name: "Zapisz decyzję" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Ktoś zdecydował przed Tobą" })).toBeVisible();
  await expect(page.getByText("Wstrzymana do poprawy", { exact: true })).toBeVisible(); // the new state is on screen
  await expect(page.getByLabel(/^Ukryj ofertę/)).toBeChecked(); await expect(page.getByLabel(/^Notatka/)).toHaveValue("Sprawdzone, adres nie istnieje.");
  await page.getByRole("button", { name: "Zapisz decyzję" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Decyzja zapisana." })).toBeVisible(); expect(await publicStatus(request, id)).toBe(404);

  await page.goto(`/zgloszenia/LISTING/${id}`);
  await page.getByLabel(/^Zdejmij blokadę/).check(); await page.getByLabel("Powód").selectOption("REINSTATED_DECISION_ERROR"); await page.getByRole("button", { name: "Zapisz decyzję" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Decyzja zapisana." })).toBeVisible();
  await page.goto("/historia"); await expect(page.getByRole("cell", { name: /^moderation\./ }).first()).toBeVisible(); await scan(page);
});

test("a reported message is removed only after confirming it is final", async ({ page, request }) => {
  const { accounts, messages } = manifest(), id = messages.reportable!;
  await api(request, "POST", "/v1/reports", await token(request, accounts.seeker!), { target_type: "MESSAGE", target_id: id, reason: "HARASSMENT" });
  await signIn(page, team()); await page.waitForURL("**/"); await page.goto("/zgloszenia");
  await page.getByRole("row").filter({ hasText: id.slice(0, 8) }).getByRole("link").click();
  await expect(page.getByText("Fikcyjna odpowiedź FE003")).toBeVisible(); await scan(page);
  await page.getByLabel(/^Usuń wiadomość/).check(); await page.getByLabel("Powód").selectOption("HARASSMENT");
  await page.getByRole("button", { name: "Zapisz decyzję" }).click(); await expect(page).toHaveURL(new RegExp(id)); // stopped: not confirmed
  await page.getByLabel(/nie da się cofnąć/).check(); await page.getByRole("button", { name: "Zapisz decyzję" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Decyzja zapisana." })).toBeVisible();
  await page.goto(`/zgloszenia/MESSAGE/${id}`); await expect(page.getByText("Ta wiadomość jest już usunięta.")).toBeVisible(); await expect(page.getByText("Fikcyjna odpowiedź FE003")).toBeVisible();
  await page.goto("/zgloszenia/MESSAGE/nie-ma-takiej"); await expect(page.getByRole("heading", { name: "Tego tu nie ma" })).toBeVisible();
});
