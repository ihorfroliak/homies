"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError } from "@/api/errors";
import { api } from "./api";
import { e } from "./copy";
import { toE164 } from "./phone";
import { useSession } from "./session";
import { ErrorNotice, styles, useCountdown } from "./ui";

const RESEND_SECONDS = 30;
type Channel = "email" | "phone";

/**
 * One way in for new and returning people (AUTH-001): an address or a number, then
 * the code sent there. An account is opened if there was none. A password still
 * works for those who have one.
 */
export function CodeSignIn({ email, onEmail, onPassword, onSuccess }: { email: string; onEmail: (value: string) => void; onPassword: () => void; onSuccess?: () => void }) {
  const session = useSession();
  const [channel, setChannel] = useState<Channel>("email");
  const [phone, setPhone] = useState("");
  const [sent, setSent] = useState<string>();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<unknown>();
  const [pending, setPending] = useState(false);
  const [resend, setResend] = useState(0);
  const codeInput = useRef<HTMLInputElement>(null);
  const wait = useCountdown(error);
  useEffect(() => { if (sent) codeInput.current?.focus(); }, [sent]);
  useEffect(() => {
    if (resend <= 0) return;
    const timer = setTimeout(() => setResend((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [resend]);
  const target = channel === "email" ? { email } : { phone: toE164(phone) };

  async function run(action: () => Promise<void>) {
    if (pending || wait > 0) return;
    setPending(true); setError(undefined);
    try { await action(); } catch (error) { setError(error); } finally { setPending(false); }
  }
  const send = () => run(async () => {
    const started = await api<{ destination_masked: string }>("/auth/code/start", "POST", target);
    setCode(""); setSent(started.destination_masked); setResend(RESEND_SECONDS);
  });
  const enter = () => run(async () => {
    await api("/auth/code/confirm", "POST", { ...target, code, ...(name.trim() ? { full_name: name.trim() } : {}) });
    const next = await session.refresh();
    if (!next.authenticated) throw new ApiError({ kind: "unauthorized", status: 401 });
    onSuccess?.();
  });
  const submit = (event: FormEvent) => { event.preventDefault(); void (sent ? enter() : send()); };
  const pick = (next: Channel) => { setChannel(next); setError(undefined); };
  const message = !(error instanceof ApiError) ? undefined
    : sent && error.status === 400 ? e.codeRefused
      : !sent && error.status === 422 ? (channel === "phone" ? e.phoneRefused : e.emailRefused)
        : error.status === 503 && channel === "phone" ? e.signInPhoneUnavailable : undefined;

  return <form onSubmit={submit} className={styles.form} aria-busy={pending}>
    {sent ? <>
      <p role="status">{e.codeSent} <strong>{sent}</strong></p>
      <label>{e.signInCode}<input ref={codeInput} className={styles.code} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ""))} /></label>
      <label>{e.nameOptional}<input name="name" autoComplete="name" maxLength={200} value={name} onChange={event => setName(event.target.value)} /></label>
    </> : <>
      <div className={styles.actions} role="group" aria-label={e.codeWhere}>
        <button type="button" className="btn" aria-pressed={channel === "email"} onClick={() => pick("email")}>{e.email}</button>
        <button type="button" className="btn" aria-pressed={channel === "phone"} onClick={() => pick("phone")}>{e.phoneShort}</button>
      </div>
      {channel === "email"
        ? <label>{e.email}<input type="email" name="email" autoComplete="email" required value={email} onChange={event => onEmail(event.target.value)} /></label>
        : <label>{e.signInPhone}<input type="tel" name="phone" autoComplete="tel" required placeholder="600 100 200" aria-describedby="phone-hint" value={phone} onChange={event => setPhone(event.target.value)} /></label>}
      {channel === "phone" && <p id="phone-hint" className={styles.muted}>{e.signInPhoneHint}</p>}
    </>}
    {message ? <p role="alert">{message}</p> : <ErrorNotice error={error} />}
    <button className="btn btn--primary" disabled={pending || wait > 0}>{pending ? e.loading : sent ? e.signInEnter : e.signInSend}</button>
    {sent
      ? <div className={styles.links}><button type="button" className={styles.textButton} disabled={resend > 0 || pending} onClick={() => void send()}>{resend > 0 ? `${e.signInResend} (${resend} s)` : e.signInResend}</button><button type="button" className={styles.textButton} onClick={() => { setSent(undefined); setError(undefined); }}>{channel === "email" ? e.changeEmail : e.changePhone}</button></div>
      : <><p className={styles.muted}>{e.codeExplain}</p><div className={styles.links}><button type="button" className={styles.textButton} onClick={onPassword}>{e.usePassword}</button></div></>}
  </form>;
}
