"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useEffectEvent, useState, type FormEvent } from "react";
import { ReceiptPreview } from "@/components/receipt-preview";
import { receiptBrands } from "@/lib/receipt-brands";
import { Eye, EyeOff } from "lucide-react";

type Receipt = {
  id: string; receipt_number: number; sector: string; customer_name: string;
  description: string; amount_kobo: number; payment_method: string;
  payment_reference: string | null; paid_at: string; created_at: string;
  voided_at: string | null; issuer_name: string; voider_name: string | null; void_reason: string | null;
};

const sectors: Record<string, string> = {
  real_estate: "Famocity Real Estate", property_agency: "Famocity Property Agency",
  interior_decor: "Famocity Interior Decor", solar_energy: "Famocity Solar Energy",
  ouscraft: "Ouscraft Technology Hubs", famosave: "Famosave"
};
const field = "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 focus:border-[#b18c36] focus:outline-none";
const button = "rounded-xl bg-[#0b2448] px-5 py-3 text-sm font-semibold text-white hover:bg-[#153a6d] disabled:opacity-50";
const mergeReceipts = (existing: Receipt[], incoming: Receipt[]) => {
  const byId = new Map(existing.map((receipt) => [receipt.id, receipt]));
  incoming.forEach((receipt) => byId.set(receipt.id, receipt));
  return [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
};

export function ReceiptDesk({ supabaseUrl, supabaseKey }: { supabaseUrl: string; supabaseKey: string }) {
  const [client] = useState<SupabaseClient | null>(() => supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false } }) : null);
  const [stage, setStage] = useState<"login" | "mfa" | "desk">("login");
  const [factor, setFactor] = useState("");
  const [setupSecret, setSetupSecret] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [selected, setSelected] = useState<Receipt | null>(null);
  const [trustDevice, setTrustDevice] = useState(false);
  const [usingTrustedDevice, setUsingTrustedDevice] = useState(false);
  const [selectedSector, setSelectedSector] = useState("real_estate");
  const [showPassword, setShowPassword] = useState(false);
  const [staffRole, setStaffRole] = useState("");
  const searchTerm = search.trim().toLocaleLowerCase();
  const visibleReceipts = receipts.filter((receipt) => !searchTerm || receipt.customer_name.toLocaleLowerCase().includes(searchTerm) || receipt.description.toLocaleLowerCase().includes(searchTerm)).slice(0, 100);

  async function deskRequest(action: string, details: Record<string, unknown> = {}) {
    if (!client) throw new Error("The receipt desk is not configured.");
    const { data } = await client.auth.getSession();
    if (!data.session?.access_token) throw new Error("Please sign in again.");
    let response: Response;
    try {
      response = await fetch("/api/receipt-desk", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ ...details, action }), cache: "no-store",
        ...(action === "email" ? { signal: AbortSignal.timeout(20000) } : {})
      });
    } catch (error) {
      if (action === "email") throw new Error("We could not confirm whether the email was sent. Check the recipient's inbox or Resend before trying again.");
      throw error;
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "The receipt service is unavailable.");
    return result;
  }

  async function loadReceipts() {
    if (!client) return false;
    const result = await deskRequest("list");
    setReceipts((result.receipts || []) as Receipt[]);
    return true;
  }

  const requestSearch = useEffectEvent((term: string) => deskRequest("list", { search: term }));

  useEffect(() => {
    if (stage !== "desk") return;
    let active = true;
    const term = search.trim();
    setSearchError("");
    if (!term) { setSearching(false); return; }
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const result = await requestSearch(term);
        if (active) setReceipts((existing) => mergeReceipts(existing, result.receipts || []));
      } catch (e) {
        if (active) setSearchError(e instanceof Error ? e.message : "Could not search receipts.");
      } finally {
        if (active) setSearching(false);
      }
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [search, stage]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      if (!client) throw new Error("The receipt desk is not configured yet.");
      const form = new FormData(event.currentTarget);
      const { error: signInError } = await client.auth.signInWithPassword({ email: String(form.get("email")).trim(), password: String(form.get("password")) });
      if (signInError) throw new Error("Incorrect email or password.");
      const status = await deskRequest("status");
      setStaffRole(status.role || "");
      if (status.trusted) {
        await loadReceipts(); setUsingTrustedDevice(true); setStage("desk"); return;
      }
      setUsingTrustedDevice(false);
      const { data, error: factorError } = await client.auth.mfa.listFactors();
      const verified = data?.totp.find((item) => item.status === "verified");
      if (factorError) throw new Error("Could not check authenticator settings.");
      if (!verified) {
        const { data: enrollment, error: enrollmentError } = await client.auth.mfa.enroll({ factorType: "totp", friendlyName: "Famocity Receipt Desk" });
        if (enrollmentError || !enrollment) throw new Error("Could not set up an authenticator. Contact your administrator.");
        setSetupSecret(enrollment.totp.secret);
        setFactor(enrollment.id);
      } else {
        setSetupSecret("");
        setFactor(verified.id);
      }
      setStage("mfa");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to sign in."); }
    finally { setBusy(false); }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      if (!client) throw new Error("The receipt desk is not configured.");
      const code = String(new FormData(event.currentTarget).get("code")).trim();
      const { error: verifyError } = await client.auth.mfa.challengeAndVerify({ factorId: factor, code });
      if (verifyError) throw new Error("That verification code was not accepted. Please try again.");
      if (trustDevice) await deskRequest("trust");
      await loadReceipts(); setUsingTrustedDevice(trustDevice); setSetupSecret(""); setStage("desk");
    } catch (e) { setError(e instanceof Error ? e.message : "Verification failed."); }
    finally { setBusy(false); }
  }

  async function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const formElement = event.currentTarget;
    try {
      if (!client) throw new Error("The receipt desk is not configured.");
      const form = new FormData(formElement);
      const amount = String(form.get("amount")).trim();
      if (!/^\d{1,10}(\.\d{1,2})?$/.test(amount)) throw new Error("Enter a valid amount with up to two decimal places.");
      const [whole, fraction = ""] = amount.split(".");
      const kobo = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
      if (kobo <= 0) throw new Error("The amount must be greater than zero.");
      const issued = await deskRequest("issue", {
        sector: form.get("sector"), customer: form.get("customer"), description: `${receiptBrands[selectedSector].detail}: ${String(form.get("sector_detail")).trim()}\n${String(form.get("description")).trim()}`,
        amountKobo: kobo, method: form.get("method"), reference: form.get("reference"), paidAt: form.get("paid_at")
      });
      formElement.reset();
      try {
        setSearch("");
        const result = await deskRequest("list");
        setReceipts((existing) => mergeReceipts(existing, result.receipts || []));
        setSelected((result.receipts || []).find((receipt: Receipt) => receipt.id === issued.id) || null);
      } catch {
        setError("The receipt was issued, but the list could not be refreshed. Do not issue it again; sign in later to view it.");
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to issue receipt."); }
    finally { setBusy(false); }
  }

  async function signOut() {
    await client?.auth.signOut(); setReceipts([]); setSearch(""); setSearchError(""); setSearching(false); setSelected(null); setSetupSecret(""); setUsingTrustedDevice(false); setTrustDevice(false); setStage("login"); setError("");
  }

  async function forgetDevice() {
    setBusy(true); setError("");
    try { await deskRequest("revoke"); await signOut(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not forget this device."); }
    finally { setBusy(false); }
  }

  return <main className="min-h-screen bg-[#eef2f5] text-[#10233c]">
    <style>{`@media print { body * { visibility:hidden!important } #print-receipt, #print-receipt * { visibility:visible!important } #print-receipt { position:absolute; inset:0; width:100%; box-shadow:none!important; border:0!important } .no-print { display:none!important } }`}</style>
    <header className="no-print border-b border-white/10 bg-[#081c35] px-6 py-5 text-white">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4"><div className="flex min-w-0 items-center gap-3 sm:gap-4"><div className="flex h-11 w-11 shrink-0 items-center justify-center"><svg viewBox="0 0 512 512" role="img" aria-label="Famocity Group Ltd" className="h-11 w-11"><defs><filter id="receipt-icon-white" colorInterpolationFilters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -0.2126 -0.7152 -0.0722 0 1" /></filter></defs><image href="/famocity-group-icon.png" width="512" height="512" filter="url(#receipt-icon-white)" /></svg></div><div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#d5b86a] sm:text-xs sm:tracking-[.25em]">Famocity Group Ltd</p><h1 className="mt-1 text-lg font-semibold sm:text-xl">Receipt Desk</h1></div></div>{stage !== "login" && <div className="flex flex-wrap gap-2">{stage === "desk" && usingTrustedDevice && <button disabled={busy} onClick={forgetDevice} className="rounded-full border border-white/30 px-4 py-2 text-sm">Forget this computer</button>}<button onClick={signOut} className="rounded-full border border-white/30 px-4 py-2 text-sm">Sign out</button></div>}</div>
    </header>
    {stage !== "desk" ? <section className="mx-auto max-w-md px-5 py-16"><div className="rounded-[2rem] bg-white p-8 shadow-xl"><p className="text-xs font-bold uppercase tracking-[.22em] text-[#9b7b26]">Private staff access</p><h2 className="mt-4 text-3xl font-bold">{stage === "login" ? "Welcome back." : "Verify it’s you."}</h2><p className="mt-3 text-sm leading-6 text-slate-600">{stage === "login" ? "Sign in with your approved staff account." : "Enter the code from your authenticator app."}</p>{error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {stage === "login" ? <form onSubmit={login} className="mt-6 space-y-4"><label className="block text-sm font-semibold">Email<input className={`${field} mt-2`} name="email" type="email" autoComplete="username" required /></label><label className="block text-sm font-semibold">Password<span className="relative mt-2 block"><input className={`${field} pr-12`} name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" required /><button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} className="absolute inset-y-0 right-0 flex items-center px-4 text-slate-600">{showPassword ? <EyeOff size={19} /> : <Eye size={19} />}</button></span></label><button disabled={busy} className={`${button} w-full`}>{busy ? "Signing in…" : "Continue securely"}</button></form> : <form onSubmit={verify} className="mt-6 space-y-4">{setupSecret && <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950"><p>In your authenticator app, add an account using a setup key. Enter this key and then the six-digit code shown by the app.</p><p className="mt-3 break-all font-mono font-bold select-all">{setupSecret}</p><p className="mt-2 text-xs">Keep this key private. Never share it or take a screenshot.</p></div>}<label className="block text-sm font-semibold">Authenticator code<input className={`${field} mt-2`} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required /></label><label className="flex items-start gap-3 text-sm text-slate-700"><input type="checkbox" checked={trustDevice} onChange={(event) => setTrustDevice(event.target.checked)} className="mt-1" /><span>Trust this computer for 30 days. Only use this on a private staff computer.</span></label><button disabled={busy} className={`${button} w-full`}>{busy ? "Verifying…" : "Verify and continue"}</button></form>}</div></section> :
    <section className="mx-auto max-w-7xl px-5 py-10"><div className="no-print mb-8"><p className="text-xs font-bold uppercase tracking-[.25em] text-[#9b7b26]">Business operations</p><h2 className="mt-2 text-3xl font-bold">Receipts, beautifully organized.</h2><p className="mt-2 text-sm text-slate-600">Issue a receipt only after confirming payment. Records are kept securely.</p></div>{error && <p role="alert" className="no-print mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]"><div className="no-print space-y-6"><form onSubmit={issue} className="space-y-4 rounded-[1.75rem] bg-white p-6 shadow-sm"><h3 className="text-xl font-bold">Create receipt</h3><label className="block text-sm font-semibold">Business sector<select name="sector" value={selectedSector} onChange={(event) => setSelectedSector(event.target.value)} className={`${field} mt-2`} required>{Object.entries(sectors).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label><div className="flex flex-wrap items-center gap-5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3"><img src={receiptBrands[selectedSector].logo} alt={`${receiptBrands[selectedSector].name} logo`} width={140} height={56} className="max-h-14 w-36 object-contain" /></div><label className="block text-sm font-semibold">Customer name<input name="customer" maxLength={200} className={`${field} mt-2`} required /></label><label className="block text-sm font-semibold">{receiptBrands[selectedSector].detail}<input name="sector_detail" maxLength={200} placeholder={receiptBrands[selectedSector].placeholder} className={`${field} mt-2`} required /></label><label className="block text-sm font-semibold">Payment description<textarea name="description" maxLength={1700} rows={3} className={`${field} mt-2`} required /></label><div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-semibold">Amount (NGN)<input name="amount" inputMode="decimal" placeholder="0.00" className={`${field} mt-2`} required /></label><label className="block text-sm font-semibold">Payment date<input name="paid_at" type="date" className={`${field} mt-2`} required /></label></div><label className="block text-sm font-semibold">Payment method<select name="method" className={`${field} mt-2`}><option>Bank transfer</option><option>Cash</option><option>Card</option><option>Other</option></select></label><label className="block text-sm font-semibold">Payment reference <span className="font-normal text-slate-500">(optional)</span><input name="reference" maxLength={200} className={`${field} mt-2`} /></label><button disabled={busy} className={`${button} w-full`}>{busy ? "Saving…" : "Issue receipt"}</button></form>
      <div className="rounded-[1.75rem] bg-white p-6 shadow-sm"><h3 className="text-xl font-bold">Receipts</h3><div className="mt-4"><label className="sr-only" htmlFor="receipt-search">Search customer name or product</label><input id="receipt-search" type="search" maxLength={200} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or product" className={field} /></div><p className="mt-2 text-xs text-slate-500">{searchTerm ? `Results for “${search.trim()}” · Up to 100 results` : "Latest receipts · Up to 100 results"}</p>{searchError && <p role="alert" className="mt-2 text-sm text-red-700">Some older receipts could not be checked. Please try again.</p>}<div className="mt-4 max-h-80 space-y-2 overflow-auto">{visibleReceipts.length === 0 && !searching && !searchError ? <p className="text-sm text-slate-500">{searchTerm ? "No matching receipts found." : "No receipts yet."}</p> : visibleReceipts.map((receipt) => <button key={receipt.id} onClick={() => setSelected(receipt)} className="flex w-full items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 text-left text-sm hover:bg-slate-100"><span><strong>#{receipt.receipt_number}</strong> · {receipt.customer_name}<span className="block text-xs text-slate-500">{sectors[receipt.sector]}{receipt.voided_at ? " · VOID" : ""} · Issued by {receipt.issuer_name}</span></span><span className="font-semibold">₦{(receipt.amount_kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2 })}</span></button>)}</div></div></div>
      <div>{selected ? <ReceiptPreview key={selected.id} receipt={selected} canVoid={["owner", "manager"].includes(staffRole)} voidReceipt={async (reason) => { await deskRequest("void", { receiptId: selected.id, reason }); setReceipts((existing) => existing.filter((receipt) => receipt.id !== selected.id)); try { const result = await deskRequest("list", { search: search.trim() }); setReceipts((existing) => mergeReceipts(existing, result.receipts || [])); setSelected((result.receipts || []).find((receipt: Receipt) => receipt.id === selected.id) || null); } catch { setSelected(null); setError("The receipt was voided, but the list could not be refreshed. Search for it again."); } }} sendEmail={async (email) => { await deskRequest("email", { receiptId: selected.id, email }); }} /> : <div className="no-print flex min-h-72 items-center justify-center rounded-[1.75rem] border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">Your selected receipt will appear here.</div>}</div></div>
    </section>}
  </main>;
}
