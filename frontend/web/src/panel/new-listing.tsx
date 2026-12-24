"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { ApiError } from "@/api/errors";
import { api, type Schema } from "@/engagement/api";
import { useSession } from "@/engagement/session";
import { ErrorNotice } from "@/engagement/ui";
import { t } from "@/i18n";

import { p } from "./copy";
import { toMinor } from "./money";
import styles from "./panel.module.css";
import type { Pin } from "./pin-picker";

const PinPicker = dynamic(() => import("./pin-picker").then((m) => m.PinPicker), { ssr: false, loading: () => <p role="status">{t.map.loading}</p> });
const MAP = Boolean(process.env.NEXT_PUBLIC_MAP_STYLE_URL);
const START = {
  city: "Kraków", area: "", street: "", building: "", unit: "", postcode: "", m2: "", rooms: "2", floor: "", elevator: false, pets: false,
  furnished: "full", parking: "none", rent: "", adminFee: "", utilitiesIncluded: false, utilities: "", parkingFee: "", deposit: "",
  from: "", term: "12", title: "", description: "", who: "OWNER", firstName: "", lastName: "",
};
type Form = typeof START;
type Area = Schema<"GeoAreaOut">;

/**
 * Adding a flat in three short steps (OWN-001). Everything typed stays here until
 * the last step; then property, claim and draft are created in order. A failure
 * keeps what was already created, so trying again never makes a second flat.
 */
export function NewListing() {
  const session = useSession();
  const router = useRouter();
  const [form, setForm] = useState<Form>(START);
  const [step, setStep] = useState(0);
  const [place, setPlace] = useState<{ city: string; id: string; areas: Area[] }>();
  const [pin, setPin] = useState<Pin>();
  const [problem, setProblem] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [pending, setPending] = useState(false);
  const saved = useRef<{ id: string; as: string } | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => { if (moved.current) heading.current?.focus(); moved.current = true; }, [step]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((old) => ({ ...old, [key]: value }));
  const text = (key: keyof Form, label: string, extra: Record<string, unknown> = {}, hint?: string) => (
    <label>{label}<input value={form[key] as string} onChange={(event) => set(key, event.target.value as never)} aria-describedby={hint ? `${key}-hint` : undefined} {...extra} />{hint ? <small id={`${key}-hint`}>{hint}</small> : null}</label>
  );
  const money = (key: keyof Form, label: string, required = false) => text(key, label, { inputMode: "decimal", required, pattern: "[0-9\\s]{1,11}([,.][0-9]{1,2})?", title: p.money });
  const check = (key: "elevator" | "pets" | "utilitiesIncluded", label: string) => (
    <label className={styles.check}><input type="checkbox" checked={form[key]} onChange={(event) => set(key, event.target.checked)} />{label}</label>
  );
  const choice = (key: "furnished" | "parking" | "area" | "term" | "who", label: string, options: readonly (readonly [string, string])[]) => (
    <label>{label}<select value={form[key]} onChange={(event) => set(key, event.target.value)}>{options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>
  );

  async function findCity(name: string): Promise<boolean> {
    if (place?.city === name.trim()) return true;
    const same = (value: string) => value.toLocaleLowerCase("pl") === name.trim().toLocaleLowerCase("pl");
    const found = (await api<Schema<"LocalityOut">[]>(`/v1/geo/localities?country=PL&limit=8&q=${encodeURIComponent(name.trim())}`)).find((l) => l.kind === "CITY" && same(l.name));
    if (!found) { setPlace(undefined); return false; }
    const areas = await api<Area[]>(`/v1/geo/localities/${found.id}/areas`);
    setPlace({ city: name.trim(), id: found.id, areas });
    return true;
  }

  async function create(): Promise<string> {
    await api("/v1/me/host", "POST");
    try {
      await api("/v1/me/legal-identity", "PUT", { legal_first_name: form.firstName.trim(), legal_last_name: form.lastName.trim() });
    } catch (failure) {
      // 409: the name is locked because an earlier flat was verified against it.
      if (!(failure instanceof ApiError && failure.status === 409)) throw failure;
    }
    const flat = {
      category: "APARTMENT", authority_type: form.who, locality_id: place!.id, geo_area_id: form.area || null,
      thoroughfare: form.street.trim(), building_number: form.building.trim(), unit_number: form.unit.trim() || null, postcode: form.postcode.trim(),
      area_m2: Number(form.m2), rooms: Number(form.rooms), capacity: Math.max(1, Number(form.rooms)), floor: form.floor === "" ? null : Number(form.floor),
      has_elevator: form.elevator, furnished: form.furnished, parking: form.parking, pets_allowed: form.pets, ...(pin ?? {}),
    };
    // The same flat is sent once; one corrected after a failure is a different flat.
    const as = JSON.stringify(flat);
    if (saved.current?.as !== as) saved.current = { id: (await api<Schema<"PropertyOut">>("/v1/properties", "POST", flat)).id, as };
    const months = Number(form.term);
    const offer = await api<Schema<"ClassifiedOut">>(`/v1/properties/${saved.current.id}/classifieds`, "POST", {
      title: form.title.trim(), description: form.description.trim(), rent_amount: toMinor(form.rent), admin_fee: toMinor(form.adminFee) ?? 0,
      utilities_included: form.utilitiesIncluded, utilities_amount: form.utilitiesIncluded ? 0 : toMinor(form.utilities) ?? 0,
      parking_fee: toMinor(form.parkingFee) ?? 0, deposit_amount: toMinor(form.deposit) ?? 0,
      available_from: form.from || null, open_ended: months === 0, min_term_months: months === 0 ? null : months,
    });
    return offer.id;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true); setProblem(undefined); setError(undefined);
    try {
      if (step === 0 && !(await findCity(form.city))) setProblem(p.cityUnknown);
      else if (step === 1 && !toMinor(form.rent)) setProblem(p.money);
      else if (step < 2) setStep(step + 1);
      else router.push(`/panel/oferty/${await create()}`);
    } catch (failure) {
      setError(failure);
      if (failure instanceof ApiError && failure.status === 401) await session.ensure({ action: "account" }, true);
    } finally { setPending(false); }
  }

  const body: ReactNode[] = [
    <>
      <div className={styles.row}>
        <label>{p.city}<input required value={form.city} autoComplete="address-level2" onChange={(event) => { set("city", event.target.value); set("area", ""); }} onBlur={() => void findCity(form.city).catch(() => undefined)} /></label>
        {place?.areas.length ? choice("area", p.area, [["", p.areaAny], ...place.areas.map((a) => [a.id, a.name] as const)]) : null}
      </div>
      <div className={styles.row}>{text("street", p.street, { required: true, maxLength: 200, placeholder: "ul. Długa" })}{text("building", p.building, { required: true, maxLength: 20 })}</div>
      <div className={styles.row}>{text("unit", p.unit, { maxLength: 32 })}{text("postcode", p.postcode, { required: true, pattern: "[0-9]{2}-[0-9]{3}", placeholder: "30-001", inputMode: "numeric", title: "00-000" })}</div>
      <p className={styles.note}>{p.addressPrivate}</p>
      {MAP ? <div><p className={styles.label}>{p.pin}</p><PinPicker pin={pin} onPin={setPin} /><p className={styles.note} role="status">{pin ? p.pinSet : p.pinHint} {pin ? <button type="button" className={styles.link} onClick={() => setPin(undefined)}>{p.pinClear}</button> : null}</p></div> : null}
      <div className={styles.row}>{text("m2", p.m2, { required: true, type: "number", min: 5, max: 1000 })}{text("rooms", p.rooms, { required: true, type: "number", min: 1, max: 20 })}{text("floor", p.floor, { type: "number", min: -1, max: 60 })}</div>
      <div className={styles.row}>{choice("furnished", p.furnished, Object.entries(t.filters.furnishedValues))}{choice("parking", p.parking, [["none", "Brak"], ...Object.entries(t.filters.parkingValues)])}</div>
      <div className={styles.checks}>{check("elevator", p.elevator)}{check("pets", p.pets)}</div>
    </>,
    <>
      <p className={styles.note}>{p.costsWhy}</p>
      <div className={styles.row}>{money("rent", p.rent, true)}{money("adminFee", p.adminFee)}</div>
      {check("utilitiesIncluded", p.utilitiesIncluded)}
      <div className={styles.row}>{form.utilitiesIncluded ? null : money("utilities", p.utilities)}{form.parking === "none" ? null : money("parkingFee", p.parkingFee)}{money("deposit", p.deposit)}</div>
      <div className={styles.row}>{text("from", p.from, { type: "date" })}{choice("term", p.term, [["0", p.termOpen], ...[1, 3, 6, 12, 24].map((n) => [String(n), `${n} ${p.months}`] as const)])}</div>
    </>,
    <>
      {text("title", p.title, { required: true, minLength: 3, maxLength: 140 }, p.titleHint)}
      <label>{p.description}<textarea rows={6} maxLength={4000} value={form.description} onChange={(event) => set("description", event.target.value)} aria-describedby="description-hint" /><small id="description-hint">{p.descriptionHint}</small></label>
      {choice("who", p.who, [["OWNER", p.owner], ["AUTHORIZED_REPRESENTATIVE", p.representative]])}
      <div className={styles.row}>{text("firstName", p.firstName, { required: true, maxLength: 255, autoComplete: "given-name" })}{text("lastName", p.lastName, { required: true, maxLength: 255, autoComplete: "family-name" })}</div>
      <p className={styles.note}>{p.legalWhy}</p>
    </>,
  ];

  return (
    <form className={styles.form} onSubmit={submit} aria-busy={pending}>
      <ol className={styles.steps} aria-hidden="true">{p.steps.map((name, i) => <li key={name} data-state={i < step ? "done" : i === step ? "now" : "todo"}>{name}</li>)}</ol>
      <h2 ref={heading} tabIndex={-1}><span className="visually-hidden">{`${p.step} ${step + 1} ${p.of} 3: `}</span>{p.steps[step]}</h2>
      {body[step]}
      {problem ? <p role="alert" className={styles.problem}>{problem}</p> : null}
      <ErrorNotice error={error} />
      <div className={styles.buttons}>
        {step > 0 ? <button type="button" className="btn" disabled={pending} onClick={() => { setStep(step - 1); setProblem(undefined); setError(undefined); }}>{p.back}</button> : null}
        <button className="btn btn--primary" disabled={pending}>{pending ? p.saving : step < 2 ? p.next : p.save}</button>
      </div>
    </form>
  );
}
