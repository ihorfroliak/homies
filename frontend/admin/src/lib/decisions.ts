/** Which decisions a target allows, mirroring trust/decisions.py; the backend still checks each one. */
export type Target = "LISTING" | "MESSAGE" | "MEDIA" | "CONVERSATION";
export interface Choice { action: string; name: string; effect: string; reasons: "category" | "release" | "none"; final?: boolean }

const REMOVE: Record<Exclude<Target, "LISTING">, Choice> = {
  MESSAGE: { action: "CONTENT_REMOVED", name: "Usuń wiadomość", effect: "Uczestnicy zobaczą, że wiadomość usunięto. Treść zostaje u nas jako dowód.", reasons: "category", final: true },
  MEDIA: { action: "CONTENT_REMOVED", name: "Zablokuj zdjęcie", effect: "Zdjęcie znika ze wszystkich ofert, a właściciel dostaje powiadomienie.", reasons: "category", final: true },
  CONVERSATION: { action: "FEATURE_RESTRICTED", name: "Zamknij rozmowę", effect: "Nikt nie napisze więcej w tej rozmowie.", reasons: "category", final: true },
};

export function choices(target: Target, held: boolean): Choice[] {
  if (target !== "LISTING") return [{ action: "NO_ACTION", name: "Zostaw bez zmian", effect: "Zamyka zgłoszenia, nic innego się nie zmienia.", reasons: "none" }, REMOVE[target]];
  return [
    held
      ? { action: "NO_ACTION", name: "Zdejmij blokadę", effect: "Właściciel znów może opublikować ofertę. Sama się nie opublikuje.", reasons: "release" }
      : { action: "NO_ACTION", name: "Zostaw bez zmian", effect: "Zamyka zgłoszenia, oferta działa dalej.", reasons: "none" },
    { action: "CONTENT_EDIT_REQUIRED", name: "Wstrzymaj do poprawy", effect: "Oferta znika z wyszukiwania. Właściciel ją poprawia i prosi o ponowne sprawdzenie.", reasons: "category" },
    { action: "VISIBILITY_LIMITED", name: "Ukryj ofertę", effect: "Oferta znika z wyszukiwania. Użyj przy oszustwie lub zagrożeniu.", reasons: "category" },
  ];
}
export const canCloseEngagement = (action: string, reason: string) => action === "VISIBILITY_LIMITED" && ["SCAM", "FAKE", "SAFETY"].includes(reason);
