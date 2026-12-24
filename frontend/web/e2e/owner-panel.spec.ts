import { randomInt, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * OWN-001: a new owner adds a flat, the team checks it, the owner publishes and
 * a tenant sees it. The team's part goes to the API directly: the public web
 * never proxies admin routes. The flat is in Lublin, where no other spec counts
 * results.
 */
const API = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:8000";

/** The synthetic administrator of seed_e2e.py, read from the seed so it lives in one place. */
async function teamToken(request: APIRequestContext): Promise<string> {
  const seed = readFileSync(join(process.cwd(), "../../backend/app/scripts/seed_e2e.py"), "utf8");
  const value = (name: string) => new RegExp(`^${name} = "([^"]+)"`, "m").exec(seed)![1]!;
  const reply = await request.post(`${API}/v1/auth/login`, { data: { email: value("ADMIN_EMAIL"), password: value("ADMIN_PASSWORD") } });
  expect(reply.status()).toBe(200);
  return ((await reply.json()) as { access_token: string }).access_token;
}
async function scan(page: Page) {
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

test.use({ trace: "off", screenshot: "off", video: "off" });
test.skip(process.env.E2E_ENGAGEMENT !== "1", "Requires the disposable backend");

test("an owner adds a flat, the team checks it, the owner publishes and a tenant sees it", async ({ page, request, browser }) => {
  test.setTimeout(90_000);
  const building = String(randomInt(1000, 999_999));
  const title = `Mieszkanie próbne ${building}`;

  await page.goto("/panel/oferty/nowa");
  await page.getByRole("main").getByRole("button", { name: "Zaloguj się", exact: true }).click();
  const form = page.locator("dialog[open] form");
  await form.getByRole("button", { name: "Mam hasło", exact: true }).click();
  await form.getByRole("button", { name: "Utwórz konto", exact: true }).first().click();
  await form.getByLabel("E-mail", { exact: true }).fill(`owner-${randomUUID()}@example.com`);
  await form.getByLabel("Hasło", { exact: true }).fill(`Fictional-${randomUUID()}!`);
  await form.getByLabel("Imię i nazwisko", { exact: true }).fill("Próba Syntetyczna");
  await form.getByRole("button", { name: "Utwórz konto", exact: true }).last().click();

  await page.getByLabel("Miasto", { exact: true }).fill("Lublin");
  await page.getByLabel("Ulica", { exact: true }).fill("ul. Próbna");
  await page.getByLabel("Numer budynku", { exact: true }).fill(building);
  await page.getByLabel("Kod pocztowy", { exact: true }).fill("20-001");
  await page.getByLabel("Powierzchnia (m²)", { exact: true }).fill("42");
  await scan(page);
  await page.getByRole("button", { name: "Dalej" }).click();
  await expect(page.getByRole("heading", { name: /Koszty$/ })).toBeFocused();
  await page.getByLabel("Najem miesięcznie (zł)", { exact: true }).fill("2 100,50");
  await scan(page);
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByLabel(/^Tytuł oferty/).fill(title);
  await page.getByLabel("Imię", { exact: true }).fill("Anna");
  await page.getByLabel("Nazwisko", { exact: true }).fill("Fikcyjna");
  await scan(page);
  await page.getByRole("button", { name: "Zapisz szkic" }).click();
  await page.waitForURL(/\/panel\/oferty\/[0-9a-f-]{36}$/);
  const offer = page.url().split("/").at(-1)!;

  // A real picture: one the seed already publishes.
  const seeded = (await (await request.get(`${API}/v1/classifieds?limit=50`)).json()) as { items: { media: { url: string }[] }[] };
  const picture = await (await request.get(API + seeded.items.find((i) => i.media.length > 0)!.media[0]!.url)).body();
  await page.getByLabel("Mam prawo opublikować te zdjęcia").check();
  await page.locator("input[type=file]").setInputFiles({ name: "salon.jpg", mimeType: "image/jpeg", buffer: picture });
  await expect(page.getByText("Czeka na sprawdzenie", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Opublikuj", exact: true })).toHaveCount(0);
  await scan(page);

  const headers = { authorization: `Bearer ${await teamToken(request)}` };
  const claims = (await (await request.get(`${API}/v1/admin/property-authorities?limit=100`, { headers })).json()) as { items: { id: string; property_id: string; address: string; holder_name: string }[] };
  const claim = claims.items.find((c) => c.address.includes(`ul. Próbna ${building}`))!;
  expect(claim.holder_name).toBe("Anna Fikcyjna");
  const photos = (await (await request.get(`${API}/v1/admin/media?limit=100`, { headers })).json()) as { items: { id: string; property_id: string }[] };
  const photo = photos.items.find((x) => x.property_id === claim.property_id)!;
  expect((await request.post(`${API}/v1/admin/property-authorities/${claim.id}/verify`, { headers })).ok()).toBe(true);
  expect((await request.post(`${API}/v1/admin/media/${photo.id}/approve`, { headers })).ok()).toBe(true);

  await page.reload();
  await page.getByRole("button", { name: "Opublikuj", exact: true }).click();
  await expect(page.getByText("Oferta jest widoczna dla najemców")).toBeVisible();
  await expect(page.getByText("Główne", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Dodaj godziny" }).click();
  await expect(page.getByText("Poniedziałek, 17:00–19:00")).toBeVisible();
  await scan(page);

  const tenant = await (await browser.newContext()).newPage();
  await tenant.goto(`/oferta/${offer}`);
  await expect(tenant.getByRole("heading", { level: 1 })).toContainText(title);
  await expect(tenant.locator("main")).not.toContainText(building + ",");
  await expect(tenant.locator("main")).not.toContainText("Próbna");
  await tenant.context().close();

  await page.getByRole("button", { name: "Wstrzymaj", exact: true }).click();
  await expect(page.getByText("Oferta jest wstrzymana, nikt jej nie widzi")).toBeVisible();
});
