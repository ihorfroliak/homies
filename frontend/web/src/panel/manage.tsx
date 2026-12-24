"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";

import { ApiError } from "@/api/errors";
import { monthlyLabel } from "@/components/listing/format";
import { api, type Schema } from "@/engagement/api";
import { useSession } from "@/engagement/session";
import { ErrorNotice, useResource } from "@/engagement/ui";
import { t } from "@/i18n";

import { p } from "./copy";
import { PanelNav } from "./listings";
import { fromMinor, toMinor } from "./money";
import styles from "./panel.module.css";
import { uploadPhoto } from "./photos";

type Offer = Schema<"ClassifiedOwnerOut">;
type Photo = Schema<"MediaAssetOut">;

/** An action that ran but changed nothing, so "saved" would be untrue. */
const NOTHING = Symbol("nothing");

/** Runs one change at a time and says how it went. */
function useAction(after: () => void) {
  const session = useSession();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();
  const [note, setNote] = useState<string>();
  async function run(action: () => Promise<unknown>, conflict?: string) {
    if (pending) return;
    setPending(true); setError(undefined); setNote(undefined);
    try { setNote((await action()) === NOTHING ? undefined : p.done); after(); }
    catch (failure) {
      if (failure instanceof ApiError && failure.status === 409 && conflict) { setNote(conflict); after(); }
      else setError(failure);
      if (failure instanceof ApiError && failure.status === 401) await session.ensure({ action: "account" }, true);
    } finally { setPending(false); }
  }
  return { run, pending, feedback: <>{note ? <p role="status" className={styles.note}>{note}</p> : null}<ErrorNotice error={error} /></> };
}

export function ManageListing({ id }: { id: string }) {
  const { user } = useSession();
  const listings = useResource<Offer[]>("/v1/me/classifieds", user?.id);
  const offer = listings.data?.find((l) => l.id === id);
  const properties = useResource<Schema<"PropertyOut">[]>(offer ? "/v1/properties" : null, user?.id);
  const photos = useResource<Photo[]>(offer ? `/v1/properties/${offer.property_id}/media` : null, user?.id);
  if (listings.error) return <ErrorNotice error={listings.error} retry={listings.reload} />;
  if (!listings.data) return <p role="status">{t.a11y.loading}</p>;
  if (!offer) return <><p>{p.notFound}</p><Link href="/panel/oferty">{p.listings}</Link></>;
  const states = properties.data?.find((x) => x.id === offer.property_id)?.authorities?.filter((a) => a.status === "ACTIVE").map((a) => a.verification_state) ?? [];
  const claim = states.includes("VERIFIED") ? "VERIFIED" : states.length > 0 && states.every((s) => s === "REJECTED") ? "REJECTED" : "WAITING";
  const reload = () => { listings.reload(); photos.reload(); };
  return (
    <>
      <PanelNav />
      <header className={styles.manageHead}>
        <h1>{offer.title}</h1>
        <p>{offer.district ? `${offer.district}, ${offer.city}` : offer.city} · {monthlyLabel(offer)}</p>
      </header>
      <Next offer={offer} photos={photos.data} claim={properties.data ? claim : undefined} reload={reload} />
      <ErrorNotice error={photos.error} retry={photos.reload} />
      <Photos offer={offer} photos={photos.data ?? []} reload={reload} />
      <Content key={`c${offer.version}`} offer={offer} reload={listings.reload} />
      <Price key={`p${offer.version}`} offer={offer} reload={listings.reload} />
      <Section id="godziny" title={p.hours}>{claim === "VERIFIED" ? <Hours id={offer.id} /> : <p className={styles.note}>{p.hoursAfter}</p>}</Section>
    </>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return <section className={styles.section} aria-labelledby={id}><h2 id={id}>{title}</h2>{children}</section>;
}

function Next({ offer, photos, claim, reload }: { offer: Offer; photos?: Photo[]; claim?: "VERIFIED" | "REJECTED" | "WAITING"; reload: () => void }) {
  const { run, pending, feedback } = useAction(reload);
  const live = photos?.filter((x) => x.moderation_state !== "REJECTED") ?? [];
  const approved = live.filter((x) => x.moderation_state === "APPROVED");
  const held = offer.moderation?.state === "HELD";
  const verified = claim === "VERIFIED";
  const post = (what: string) => () => run(() => api(`/v1/classifieds/${offer.id}/${what}`, "POST"));
  // Publishing also puts every approved photo on the listing, so the owner has one thing to press.
  const publish = () => run(async () => {
    const shown = new Set(offer.media.map((m) => m.id));
    let cover = offer.media.length > 0;
    for (const [i, photo] of approved.filter((x) => !shown.has(x.id)).entries()) {
      await api(`/v1/classifieds/${offer.id}/media`, "POST", { media_asset_id: photo.id, is_cover: !cover, sort_order: offer.media.length + i });
      cover = true;
    }
    await api(`/v1/classifieds/${offer.id}/publish`, "POST");
  });
  const line = held ? p.held : offer.status === "active" ? p.published : offer.status === "stale" ? p.stale : offer.status === "paused" ? p.paused : p.publishReady;
  const steps: [boolean, string][] = [
    [true, p.dataDone],
    [approved.length > 0 && approved.length === live.length, live.length === 0 ? p.photosNone : approved.length === live.length ? p.photosDone : `${p.photosWait} (${live.length - approved.length})`],
    [verified, verified ? p.claimDone : claim === "REJECTED" ? p.claimRejected : p.claimWait],
    ...(verified || offer.status !== "draft" ? [[offer.status === "active" && !held, line] as [boolean, string]] : []),
  ];
  return (
    <Section id="co-dalej" title={p.todo}>
      {claim ? <ol className={styles.todo}>{steps.map(([ok, label]) => <li key={label} data-done={ok}><span aria-hidden="true">{ok ? "✓" : "•"}</span>{label}</li>)}</ol> : <p role="status">{t.a11y.loading}</p>}
      <div className={styles.buttons}>
        {verified && !held && ["draft", "paused", "stale"].includes(offer.status) ? <button className="btn btn--primary" disabled={pending} onClick={() => void publish()}>{offer.status === "draft" ? p.publish : p.publishAgain}</button> : null}
        {offer.status === "active" ? <><Link className="btn btn--primary" href={`/oferta/${offer.id}`}>{p.view}</Link><button className="btn" disabled={pending} onClick={() => void post("confirm")()}>{p.confirm}</button><button className="btn" disabled={pending} onClick={() => void post("pause")()}>{p.pause}</button></> : null}
        {held ? offer.moderation?.review === "OPEN" ? <p>{p.reviewOpen}</p> : <button className="btn btn--primary" disabled={pending} onClick={() => void run(() => api(`/v1/classifieds/${offer.id}/moderation-review`, "POST", {}))}>{p.review}</button> : null}
      </div>
      {feedback}
    </Section>
  );
}

function Photos({ offer, photos, reload }: { offer: Offer; photos: Photo[]; reload: () => void }) {
  const { run, pending, feedback } = useAction(reload);
  const [rights, setRights] = useState(false);
  const [progress, setProgress] = useState<string>();
  const [refused, setRefused] = useState<string[]>([]);
  const shown = new Map(offer.media.map((m) => [m.id, m.is_cover]));
  const attach = (photo: Photo, cover: boolean) => run(() => api(`/v1/classifieds/${offer.id}/media`, "POST", { media_asset_id: photo.id, is_cover: cover, sort_order: offer.media.length }));
  async function upload(files: File[]) {
    setRefused([]);
    await run(async () => {
      let accepted = 0;
      for (const [i, file] of files.entries()) {
        setProgress(`${p.uploading} ${i + 1} ${p.of} ${files.length}`);
        try { await uploadPhoto(offer.property_id, file); accepted += 1; }
        catch (failure) {
          // One bad file must not stop the rest; anything else stops and is reported.
          if (failure instanceof ApiError && (failure.status === 422 || failure.status === 413)) setRefused((old) => [...old, file.name]);
          else throw failure;
        }
      }
      return accepted > 0 ? undefined : NOTHING;
    });
    setProgress(undefined);
  }
  return (
    <Section id="zdjecia" title={p.photos}>
      <ul className={styles.photos}>
        {photos.map((photo, i) => (
          <li key={photo.id}>
            {/* eslint-disable-next-line @next/next/no-img-element -- private bytes through the BFF, never the optimiser */}
            <img src={`/bff/v1/properties/${offer.property_id}/media/${photo.id}/content`} alt={`${p.photo} ${i + 1}`} loading="lazy" />
            <p><strong>{shown.get(photo.id) ? p.cover : shown.has(photo.id) ? p.onOffer : p.photoState[photo.moderation_state] ?? photo.moderation_state}</strong></p>
            {photo.moderation_state === "APPROVED" ? <div className={styles.photoActions}>
              {!shown.has(photo.id) ? <button type="button" className={styles.link} disabled={pending} onClick={() => void attach(photo, shown.size === 0)}>{p.addPhoto}</button>
                : <>{shown.get(photo.id) ? null : <button type="button" className={styles.link} disabled={pending} onClick={() => void attach(photo, true)}>{p.makeCover}</button>}
                  <button type="button" className={styles.link} disabled={pending} onClick={() => void run(() => api(`/v1/classifieds/${offer.id}/media/${photo.id}`, "DELETE"))}>{p.removePhoto}</button></>}
            </div> : null}
          </li>
        ))}
      </ul>
      <label className={styles.check}><input type="checkbox" checked={rights} onChange={(event) => setRights(event.target.checked)} />{p.rights}</label>
      <label className={styles.upload} data-disabled={!rights || pending}>
        <span>{progress ?? p.upload}</span>
        <input type="file" accept="image/jpeg,image/png" multiple disabled={!rights || pending} aria-describedby="upload-hint" onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ""; if (files.length) void upload(files); }} />
      </label>
      <p id="upload-hint" className={styles.note}>{p.uploadHint}</p>
      {refused.length > 0 ? <p role="alert" className={styles.problem}>{p.uploadRefused} {refused.join(", ")}</p> : null}
      {feedback}
    </Section>
  );
}

function Content({ offer, reload }: { offer: Offer; reload: () => void }) {
  const { run, pending, feedback } = useAction(reload);
  const [title, setTitle] = useState(offer.title);
  const [description, setDescription] = useState(offer.description);
  const submit = (event: FormEvent) => { event.preventDefault(); void run(() => api(`/v1/classifieds/${offer.id}/content`, "PUT", { expected_version: offer.version, title, description }), p.conflict); };
  return (
    <Section id="tresc-oferty" title={p.edit}>
      <form className={styles.form} onSubmit={submit}>
        <label>{p.title}<input required minLength={3} maxLength={140} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <label>{p.description}<textarea rows={6} maxLength={4000} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
        <div className={styles.buttons}><button className="btn" disabled={pending}>{p.saveChanges}</button></div>
      </form>
      {feedback}
    </Section>
  );
}

const COSTS = [["rent_amount", p.rent], ["admin_fee", p.adminFee], ["utilities_amount", p.utilities], ["parking_fee", p.parkingFee], ["deposit_amount", p.deposit]] as const;
function Price({ offer, reload }: { offer: Offer; reload: () => void }) {
  const { run, pending, feedback } = useAction(reload);
  const [values, setValues] = useState(() => Object.fromEntries(COSTS.map(([key]) => [key, fromMinor(offer[key])])));
  const [included, setIncluded] = useState(offer.utilities_included);
  const [bad, setBad] = useState(false);
  function submit(event: FormEvent) {
    event.preventDefault();
    const minor = Object.fromEntries(COSTS.map(([key]) => [key, included && key === "utilities_amount" ? 0 : toMinor(values[key] || "0")]));
    const wrong = Object.values(minor).includes(undefined) || !minor.rent_amount;
    setBad(wrong);
    if (!wrong) void run(() => api(`/v1/classifieds/${offer.id}/price`, "PUT", { expected_version: offer.version, utilities_included: included, ...minor }), p.conflict);
  }
  return (
    <Section id="koszty-oferty" title={p.price}>
      <form className={styles.form} onSubmit={submit}>
        <div className={styles.row}>{COSTS.filter(([key]) => !(included && key === "utilities_amount")).map(([key, label]) => <label key={key}>{label}<input inputMode="decimal" value={values[key]} onChange={(event) => setValues({ ...values, [key]: event.target.value })} /></label>)}</div>
        <label className={styles.check}><input type="checkbox" checked={included} onChange={(event) => setIncluded(event.target.checked)} />{p.utilitiesIncluded}</label>
        {bad ? <p role="alert" className={styles.problem}>{p.money}</p> : null}
        <div className={styles.buttons}><button className="btn" disabled={pending}>{p.saveChanges}</button></div>
      </form>
      {feedback}
    </Section>
  );
}

function Hours({ id }: { id: string }) {
  const { user } = useSession();
  const schedule = useResource<Schema<"ScheduleOut">>(`/v1/classifieds/${id}/viewing-schedule`, user?.id);
  const { run, pending, feedback } = useAction(schedule.reload);
  const [day, setDay] = useState("0");
  const [start, setStart] = useState("17:00");
  const [end, setEnd] = useState("19:00");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (!schedule.data?.settings?.enabled) await api(`/v1/classifieds/${id}/viewing-settings`, "PUT", { ...(schedule.data?.settings ? withoutId(schedule.data.settings) : {}), enabled: true });
      await api(`/v1/classifieds/${id}/viewing-windows`, "POST", { window_type: "WEEKLY", weekday: Number(day), local_start_time: start, local_end_time: end });
    });
  };
  if (!schedule.data) return schedule.error ? <ErrorNotice error={schedule.error} retry={schedule.reload} /> : <p role="status">{t.a11y.loading}</p>;
  return (
    <>
      {schedule.data.windows.length === 0 ? <p>{p.hoursNone}</p> : (
        <ul className={styles.hours}>{schedule.data.windows.map((w) => {
          const name = `${w.weekday === null ? w.local_date : p.days[w.weekday]}, ${w.local_start_time}–${w.local_end_time}`;
          return <li key={w.id}><span>{name}</span><button type="button" className={styles.link} aria-label={`${p.removeHours}: ${name}`} disabled={pending} onClick={() => void run(() => api(`/v1/classifieds/${id}/viewing-windows/${w.id}`, "DELETE"))}>{p.removeHours}</button></li>;
        })}</ul>
      )}
      <form className={styles.form} onSubmit={submit}>
        <div className={styles.row}>
          <label>{p.day}<select value={day} onChange={(event) => setDay(event.target.value)}>{p.days.map((name, i) => <option key={name} value={i}>{name}</option>)}</select></label>
          <label>{p.start}<input type="time" required value={start} onChange={(event) => setStart(event.target.value)} /></label>
          <label>{p.end}<input type="time" required min={start} value={end} onChange={(event) => setEnd(event.target.value)} /></label>
        </div>
        <p className={styles.note}>{p.hoursHint}</p>
        <div className={styles.buttons}><button className="btn" disabled={pending}>{p.addHours}</button></div>
      </form>
      {feedback}
    </>
  );
}

function withoutId({ listing_id: _, ...settings }: Schema<"SettingsOut">) {
  void _;
  return settings;
}
