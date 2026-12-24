import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ decide: vi.fn(), decideClaim: vi.fn(), decidePhoto: vi.fn(), signIn: vi.fn() }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/lib/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { ClaimForm, DecisionForm } from "./forms";

afterEach(() => { cleanup(); vi.clearAllMocks(); });
const save = () => screen.getByRole("button", { name: "Zapisz decyzję" });

describe("decision form", () => {
  it("preselects nothing and asks for a reason only when one is needed", () => {
    render(<DecisionForm target="LISTING" id="l1" head={null} title="Twoja decyzja" />);
    expect(screen.getAllByRole("radio").every((r) => !(r as HTMLInputElement).checked)).toBe(true); expect(save()).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/^Zostaw bez zmian/)); expect(screen.queryByLabelText("Powód")).toBeNull(); expect(save()).toBeEnabled();
    fireEvent.click(screen.getByLabelText(/^Ukryj ofertę/)); expect(screen.queryByLabelText(/^Zamknij też rozmowy/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Powód"), { target: { value: "SPAM" } }); expect(screen.queryByLabelText(/^Zamknij też rozmowy/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Powód"), { target: { value: "SCAM" } }); expect(screen.getByLabelText(/^Zamknij też rozmowy/)).not.toBeChecked();
  });

  it("offers lifting the block only on a blocked listing", () => {
    render(<DecisionForm target="LISTING" id="l1" head="h1" held title="Twoja decyzja" />);
    expect(screen.getByLabelText(/^Zdejmij blokadę/)).toBeInTheDocument(); expect(screen.queryByLabelText(/^Zostaw bez zmian/)).toBeNull();
  });

  it("keeps the draft and shows the new state after somebody decided first", async () => {
    actions.decide.mockResolvedValue({ head: "h2", error: "Ktoś zdecydował przed Tobą." });
    render(<DecisionForm target="LISTING" id="l1" head="h1" title="Twoja decyzja" />);
    fireEvent.click(screen.getByLabelText(/^Wstrzymaj do poprawy/)); fireEvent.change(screen.getByLabelText("Powód"), { target: { value: "FAKE" } });
    fireEvent.change(screen.getByLabelText(/^Notatka/), { target: { value: "zdjęcia z innego portalu" } }); fireEvent.click(save());
    expect(await screen.findByRole("alert")).toHaveTextContent("Ktoś zdecydował przed Tobą.");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1)); expect(actions.decide).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/^Wstrzymaj do poprawy/)).toBeChecked(); expect(screen.getByLabelText("Powód")).toHaveValue("FAKE"); expect(screen.getByLabelText(/^Notatka/)).toHaveValue("zdjęcia z innego portalu");
  });
});

describe("claim form", () => {
  it("confirms only after the document check, and rejects only with a reason", () => {
    render(<ClaimForm id="c1" verified={false} about="ul. Próbna 1" />);
    expect(screen.getByRole("button", { name: "Potwierdź prawo" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox")); expect(screen.getByRole("button", { name: "Potwierdź prawo" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Odrzuć…" })); expect(screen.getByLabelText(/^Dlaczego odrzucasz/)).toBeRequired();
  });
});
