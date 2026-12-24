/** Polish names for stored values. An unknown value is shown as it is, never hidden. */
export const CATEGORY = {
  FAKE: "Fałszywa oferta", DUPLICATE: "Duplikat", SCAM: "Oszustwo", DISCRIMINATION: "Dyskryminacja", ILLEGAL_CONTENT: "Treść niezgodna z prawem",
  STOLEN_MEDIA: "Cudze zdjęcia", HARASSMENT: "Nękanie", SAFETY: "Zagrożenie bezpieczeństwa", MISLEADING_PRICE: "Myląca cena", IMPERSONATION: "Podszywanie się", SPAM: "Spam", OTHER: "Inne",
} as const;
export type Category = keyof typeof CATEGORY;

export const LABEL: Record<string, string> = {
  ...CATEGORY,
  NOT_A_VIOLATION: "Brak naruszenia", REINSTATED_REMEDIED: "Problem naprawiony", REINSTATED_DECISION_ERROR: "Nasza decyzja była błędna",
  NO_ACTION: "Bez działania", CONTENT_EDIT_REQUIRED: "Wstrzymana do poprawy", VISIBILITY_LIMITED: "Ukryta", CONTENT_REMOVED: "Treść usunięta", FEATURE_RESTRICTED: "Rozmowa zamknięta",
  NORMAL: "Zwykłe", HIGH: "Pilne", URGENT: "Bardzo pilne", OPEN: "Nowe", IN_REVIEW: "W trakcie",
  LISTING: "Oferta", MESSAGE: "Wiadomość", MEDIA: "Zdjęcie", CONVERSATION: "Rozmowa",
  PENDING: "Czeka", APPROVED: "Zatwierdzone", REJECTED: "Odrzucone", RESTRICTED: "Zablokowane",
  draft: "Szkic", active: "Opublikowana", paused: "Wstrzymana", stale: "Nieaktualna", archived: "Zarchiwizowana",
  OWNER: "Właściciel", AUTHORIZED_REPRESENTATIVE: "Pełnomocnik", guest: "Najemca", host: "Właściciel", admin: "Administrator",
};
export const label = (value: string | null | undefined): string => value ? LABEL[value] ?? value : "—";

const DATE = new Intl.DateTimeFormat("pl-PL", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Warsaw" });
export const when = (iso: string | null | undefined): string => iso ? DATE.format(new Date(/(Z|[+-]\d\d:?\d\d)$/.test(iso) ? iso : `${iso}Z`)) : "—";
const ZL = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" });
export const money = (minor: unknown): string => typeof minor === "number" && Number.isInteger(minor) ? ZL.format(minor / 100) : "—";

/** What a listing said, field by field, so a change after the report stands out. */
export const FIELDS: readonly (readonly [string, string, ((v: unknown) => string)?])[] = [
  ["title", "Tytuł"], ["description", "Opis"], ["status", "Status", (v) => label(v as string)], ["city", "Miasto"], ["district", "Okolica"],
  ["rent_amount", "Najem", money], ["admin_fee", "Czynsz administracyjny", money], ["utilities_amount", "Media", money], ["parking_fee", "Parking", money],
  ["deposit_amount", "Kaucja", money], ["monthly_total_estimate", "Razem miesięcznie", money],
];
export const shown = (value: unknown, format?: (v: unknown) => string): string => value === null || value === undefined || value === "" ? "—" : format ? format(value) : String(value);
