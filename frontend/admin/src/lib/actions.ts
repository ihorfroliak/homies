"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { AdminError, SESSION_COOKIE, call, isId, type Schema } from "./api";
import { choices, canCloseEngagement, type Target } from "./decisions";
import { CATEGORY } from "./labels";

/** `head` is set when somebody decided first: the form keeps the draft and asks again. */
export interface Result { error?: string; done?: string; head?: string | null }

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

function explain(error: unknown): Result {
  if (!(error instanceof AdminError)) throw error;
  const { status, detail } = error;
  if (status === 401) return { error: "Sesja wygasła. Zaloguj się w nowej karcie i wyślij jeszcze raz, tekst zostaje." };
  if (status === 403) return { error: detail.startsWith("CONFLICT_OF_INTEREST") ? "Ta sprawa dotyczy Ciebie, musi zdecydować ktoś inny." : "Brak uprawnień." };
  if (status === 404) return { error: "Tego już nie ma. Wróć do listy." };
  if (status === 409) {
    const head = /current decision is ([A-Za-z0-9-]+)/.exec(detail)?.[1];
    if (head) return { head: head === "none" ? null : head, error: "Ktoś zdecydował przed Tobą. Sprawdź aktualny stan i, jeśli nadal trzeba, wyślij jeszcze raz." };
    return { error: "Stan zmienił się w międzyczasie. Odśwież stronę." };
  }
  if (status === 429) return { error: "Za dużo prób. Poczekaj chwilę." };
  if (status === 422) return { error: "Tej decyzji nie można teraz podjąć. Odśwież stronę i sprawdź stan." };
  return { error: "Nie wiemy, czy się zapisało. Odśwież stronę i sprawdź, zanim powtórzysz." };
}

export async function signIn(_: Result, form: FormData): Promise<Result> {
  const refused = { error: "Nieprawidłowy e-mail lub hasło albo konto bez dostępu." };
  try {
    const pair = await call<Schema<"TokenPair">>("/v1/auth/login", { method: "POST", body: { email: text(form, "email"), password: String(form.get("password") ?? "") } });
    const me = await call<Schema<"UserOut">>("/v1/me", { token: pair.access_token });
    if (me.role !== "admin") return refused;
    // Only the short access token is kept: no refresh token means a forgotten browser is signed out within 30 minutes.
    (await cookies()).set(SESSION_COOKIE, pair.access_token, { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: Math.max(1, pair.expires_in - 30) });
  } catch (error) {
    if (error instanceof AdminError && [400, 401, 403, 422].includes(error.status)) return refused;
    if (error instanceof AdminError && error.status >= 500) return { error: "Serwer nie odpowiada. Spróbuj za chwilę." };
    return explain(error);
  }
  redirect("/");
}

export async function signOut(): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, "", { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: 0 });
  redirect("/logowanie");
}

async function change(path: string, done: string, body?: unknown): Promise<Result> {
  try { await call(path, { method: "POST", body }); } catch (error) { return explain(error); }
  revalidatePath("/", "layout");
  return { done };
}

export async function decideClaim(_: Result, form: FormData): Promise<Result> {
  const id = form.get("id"), what = form.get("what");
  if (!isId(id)) return { error: "Nieprawidłowy identyfikator." };
  const path = `/v1/admin/property-authorities/${id}`;
  if (what === "verify") return form.get("checked") === "on" ? change(`${path}/verify`, "Prawo potwierdzone.") : { error: "Zaznacz, że dokument został sprawdzony." };
  if (what === "revoke") return form.get("checked") === "on" ? change(`${path}/revoke`, "Prawo cofnięte, oferty wstrzymane.") : { error: "Zaznacz, że chcesz wstrzymać oferty." };
  if (what !== "reject") return { error: "Nieznana decyzja." };
  const reason = text(form, "reason");
  return reason.length < 3 ? { error: "Napisz krótko, dlaczego." } : change(`${path}/reject`, "Odrzucono.", { reason });
}

export async function decidePhoto(_: Result, form: FormData): Promise<Result> {
  const id = form.get("id"), what = form.get("what");
  if (!isId(id) || (what !== "approve" && what !== "reject")) return { error: "Nieznana decyzja." };
  return change(`/v1/admin/media/${id}/${what}`, what === "approve" ? "Zatwierdzone." : "Odrzucone.");
}

export async function decide(_: Result, form: FormData): Promise<Result> {
  const target = text(form, "target") as Target, id = form.get("id"), action = text(form, "action");
  const choice = ["LISTING", "MESSAGE", "MEDIA", "CONVERSATION"].includes(target) ? choices(target, form.get("held") === "1").find((c) => c.action === action) : undefined;
  if (!isId(id) || !choice) return { error: "Wybierz decyzję." };
  const reason = choice.reasons === "none" ? "NOT_A_VIOLATION" : text(form, "reason");
  if (choice.reasons === "category" ? !(reason in CATEGORY) : choice.reasons === "release" && !["REINSTATED_REMEDIED", "REINSTATED_DECISION_ERROR"].includes(reason)) return { error: "Wybierz powód." };
  if (choice.final && form.get("sure") !== "on") return { error: "Potwierdź, że wiesz: tej decyzji nie da się cofnąć." };
  const head = text(form, "head"), listing = form.get("listing");
  try {
    await call("/v1/admin/moderation/decisions", { method: "POST", body: {
      target_type: target, target_id: id, action, reason_code: reason, expected_head_decision_id: head || null,
      explanation: text(form, "explanation") || null,
      ...(target === "LISTING" && canCloseEngagement(action, reason) ? { close_engagement: form.get("close") === "on" } : {}),
      ...(target === "MEDIA" && isId(listing) ? { listing_id: listing } : {}),
    } });
  } catch (error) { return explain(error); }
  revalidatePath("/", "layout");
  redirect("/zgloszenia?zapisano=1");
}
