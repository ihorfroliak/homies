import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { p } from "./copy";
import { ManageListing } from "./manage";
import { fromMinor, toMinor } from "./money";
import { NewListing } from "./new-listing";

const harness = vi.hoisted(() => ({ push: vi.fn(), session: { user: { id: "account-1" }, ready: true, ensure: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: harness.push }) }));
vi.mock("@/engagement/session", () => ({ useSession: () => harness.session }));

const response = (body: unknown, status = 200) => status === 204 ? new Response(null, { status }) : new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const fetchMock = vi.fn<typeof fetch>();
type Handler = (path: string, body: Record<string, unknown> | undefined) => Response | undefined;
let answer: Handler;
const calls = (method: string, path: string) => fetchMock.mock.calls.filter(([url, init]) => url === `/bff${path}` && (init?.method ?? "GET") === method).map(([, init]) => typeof init?.body === "string" ? JSON.parse(init.body) : undefined);

beforeEach(() => {
  harness.push.mockReset(); harness.session.ensure.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset().mockImplementation(async (url, init) => answer(`${init?.method ?? "GET"} ${String(url).replace("/bff", "")}`, typeof init?.body === "string" ? JSON.parse(init.body) : undefined) ?? response({ detail: `unexpected ${String(url)}` }, 500));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const fill = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("amounts", () => {
  it.each([["3200", 320000], ["3 200,50", 320050], ["3\u00a0200", 320000], ["0,1", 10], ["19.99", 1999], ["0", 0]])("reads %s", (typed, minor) => expect(toMinor(typed)).toBe(minor));
  it.each(["", "abc", "-5", "1,234", "1.2.3", "1e5", "999999999"])("refuses %j", (typed) => expect(toMinor(typed)).toBeUndefined());
  it("writes back what it can read", () => { for (const minor of [0, 5, 320000, 28050]) expect(toMinor(fromMinor(minor))).toBe(minor); });
});

describe("adding a flat", () => {
  let draftStatus: number, identityStatus: number;
  beforeEach(() => {
    draftStatus = 201; identityStatus = 200;
    answer = (call) => {
      if (call.startsWith("GET /v1/geo/localities?")) return response(call.includes("Krak%C3%B3w") ? [{ id: "krk", name: "Kraków", kind: "CITY" }] : []);
      if (call === "GET /v1/geo/localities/krk/areas") return response([{ id: "kaz", name: "Kazimierz" }]);
      if (call === "POST /v1/me/host") return response({});
      if (call === "PUT /v1/me/legal-identity") return response({}, identityStatus);
      if (call === "POST /v1/properties") return response({ id: "flat-1" }, 201);
      if (call === "POST /v1/properties/flat-1/classifieds") return response({ id: "offer-1" }, draftStatus);
    };
  });
  async function toLastStep() {
    render(<NewListing />);
    fill(p.street, "ul. Parkowa"); fill(p.building, "7"); fill(p.postcode, "30-001"); fill(p.m2, "42");
    click(p.next); await screen.findByLabelText(p.rent);
    fill(p.rent, "3 200,50"); fill(p.adminFee, "450"); click(p.next); await screen.findByLabelText(p.firstName);
    fill(/^Tytuł oferty/, "Jasne 2 pokoje"); fill(p.firstName, "Anna"); fill(p.lastName, "Nowak");
  }

  it("creates the flat, then the draft with exact amounts, and opens it", async () => {
    await toLastStep();
    expect(fetchMock.mock.calls.every(([, init]) => (init?.method ?? "GET") === "GET")).toBe(true); // nothing saved before the last step
    click(p.save);
    await waitFor(() => expect(harness.push).toHaveBeenCalledWith("/panel/oferty/offer-1"));
    expect(calls("POST", "/v1/properties")).toEqual([expect.objectContaining({ locality_id: "krk", thoroughfare: "ul. Parkowa", area_m2: 42, authority_type: "OWNER", floor: null })]);
    expect(calls("POST", "/v1/properties/flat-1/classifieds")).toEqual([expect.objectContaining({ rent_amount: 320050, admin_fee: 45000, utilities_amount: 0, min_term_months: 12, open_ended: false })]);
  });

  it("does not make a second flat when only the draft failed", async () => {
    draftStatus = 503; await toLastStep(); click(p.save);
    await screen.findByRole("alert"); expect(harness.push).not.toHaveBeenCalled();
    draftStatus = 201; click(p.save);
    await waitFor(() => expect(harness.push).toHaveBeenCalled());
    expect(calls("POST", "/v1/properties")).toHaveLength(1);
  });

  it("saves a flat corrected after a failure instead of keeping the old address", async () => {
    draftStatus = 503; await toLastStep(); click(p.save); await screen.findByRole("alert");
    click(p.back); await screen.findByLabelText(p.rent); click(p.back);
    fill(p.building, "9"); click(p.next); await screen.findByLabelText(p.rent); click(p.next); await screen.findByLabelText(p.firstName);
    draftStatus = 201; click(p.save); await waitFor(() => expect(harness.push).toHaveBeenCalled());
    expect(calls("POST", "/v1/properties").map((b) => b.building_number)).toEqual(["7", "9"]);
  });

  it("goes on when the legal name is locked, and stops on any other refusal", async () => {
    identityStatus = 409; await toLastStep(); click(p.save);
    await waitFor(() => expect(harness.push).toHaveBeenCalled());
    cleanup(); harness.push.mockReset(); identityStatus = 422; await toLastStep(); click(p.save);
    await screen.findByRole("alert"); expect(harness.push).not.toHaveBeenCalled();
  });

  it("stays on the first step for an unknown city", async () => {
    render(<NewListing />); fill(p.city, "Atlantyda"); fill(p.street, "ul. Parkowa"); fill(p.building, "7"); fill(p.postcode, "30-001"); fill(p.m2, "42"); click(p.next);
    expect(await screen.findByRole("alert")).toHaveTextContent(p.cityUnknown);
    expect(screen.getByLabelText(p.street)).toBeInTheDocument();
  });
});

describe("managing a listing", () => {
  const base = { id: "o1", property_id: "f1", title: "Jasne 2 pokoje", description: "Opis", version: 4, status: "draft", city: "Kraków", district: null, currency: "PLN", rent_amount: 320000, admin_fee: 45000, utilities_included: false, utilities_amount: 0, parking_fee: 0, deposit_amount: 0, monthly_total_estimate: 365000, utilities_basis: "NOT_STATED", media: [] as { id: string; is_cover: boolean }[], moderation: null as unknown };
  let offer: typeof base, claim: string, photos: { id: string; moderation_state: string }[], write: Handler;
  beforeEach(() => {
    offer = { ...base }; claim = "UNVERIFIED"; photos = []; write = () => response({});
    answer = (call, body) => {
      if (call === "GET /v1/me/classifieds") return response([offer]);
      if (call === "GET /v1/properties") return response([{ id: "f1", authorities: [{ status: "ACTIVE", verification_state: claim }] }]);
      if (call === "GET /v1/properties/f1/media") return response(photos);
      if (call === "GET /v1/classifieds/o1/viewing-schedule") return response({ settings: null, windows: [] });
      return write(call, body);
    };
  });
  const todo = () => screen.findByRole("heading", { name: p.todo }).then(() => screen.findByText(p.dataDone));

  it("offers publishing only after the claim is verified", async () => {
    render(<ManageListing id="o1" />); await todo();
    expect(screen.getByText(p.claimWait)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: p.publish })).toBeNull();
    expect(screen.getByText(p.hoursAfter)).toBeInTheDocument();
    cleanup(); claim = "REJECTED"; render(<ManageListing id="o1" />); await todo();
    expect(screen.getByText(p.claimRejected)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: p.publish })).toBeNull();
  });

  it("publishes with every approved photo, the first one as cover, and never a pending one", async () => {
    claim = "VERIFIED"; photos = [{ id: "a", moderation_state: "APPROVED" }, { id: "b", moderation_state: "PENDING" }, { id: "c", moderation_state: "APPROVED" }];
    render(<ManageListing id="o1" />); fireEvent.click(await screen.findByRole("button", { name: p.publish }));
    await waitFor(() => expect(calls("POST", "/v1/classifieds/o1/publish")).toHaveLength(1));
    expect(calls("POST", "/v1/classifieds/o1/media")).toEqual([{ media_asset_id: "a", is_cover: true, sort_order: 0 }, { media_asset_id: "c", is_cover: false, sort_order: 1 }]);
  });

  it("asks for a review, not for publishing, while the team holds the listing", async () => {
    claim = "VERIFIED"; offer.status = "active"; offer.moderation = { state: "HELD", review: null };
    render(<ManageListing id="o1" />); fireEvent.click(await screen.findByRole("button", { name: p.review }));
    await waitFor(() => expect(calls("POST", "/v1/classifieds/o1/moderation-review")).toHaveLength(1));
    expect(screen.queryByRole("button", { name: /Opublikuj/ })).toBeNull();
  });

  it("sends the version it was edited from and explains a conflict", async () => {
    write = (call) => call === "PUT /v1/classifieds/o1/content" ? response({ detail: "changed" }, 409) : response({});
    render(<ManageListing id="o1" />); await todo();
    fill(p.title, "Nowy tytuł"); fireEvent.click(screen.getAllByRole("button", { name: p.saveChanges })[0]!);
    expect(await screen.findByText(p.conflict)).toBeInTheDocument();
    expect(calls("PUT", "/v1/classifieds/o1/content")).toEqual([{ expected_version: 4, title: "Nowy tytuł", description: "Opis" }]);
  });

  it("refuses an amount it cannot read without sending anything", async () => {
    render(<ManageListing id="o1" />); await todo();
    fill(p.rent, "dużo"); fireEvent.click(screen.getAllByRole("button", { name: p.saveChanges })[1]!);
    expect(await screen.findByRole("alert")).toHaveTextContent(p.money);
    expect(calls("PUT", "/v1/classifieds/o1/price")).toHaveLength(0);
  });

  it("names a refused photo, keeps the others, and says saved only when something was", async () => {
    write = () => response({}, 422);
    render(<ManageListing id="o1" />); await todo();
    expect(document.querySelector<HTMLInputElement>("input[type=file]")).toBeDisabled(); // until rights are declared
    fireEvent.click(screen.getByLabelText(p.rights));
    const input = document.querySelector<HTMLInputElement>("input[type=file]")!;
    fireEvent.change(input, { target: { files: [new File(["x"], "zle.jpg", { type: "image/jpeg" })] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("zle.jpg");
    expect(screen.queryByText(p.done)).toBeNull();
    let n = 0; write = () => response({}, n++ === 0 ? 422 : 201);
    await waitFor(() => expect(input).toBeEnabled());
    fireEvent.change(input, { target: { files: [new File(["x"], "zle.jpg", { type: "image/jpeg" }), new File(["y"], "ok.jpg", { type: "image/jpeg" })] } });
    expect(await screen.findByText(p.done)).toBeInTheDocument(); expect(n).toBe(2);
  });
});
