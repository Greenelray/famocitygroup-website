"use client";

import { useState, type FormEvent } from "react";
import { receiptBrands, receiptDescription } from "@/lib/receipt-brands";

export type ReceiptPreviewData = { id: string; receipt_number: number; sector: string; customer_name: string; description: string; amount_kobo: number; payment_method: string; payment_reference: string | null; paid_at: string; voided_at: string | null; issuer_name: string; created_at: string };

export function ReceiptPreview({ receipt, sendEmail }: { receipt: ReceiptPreviewData; sendEmail: (email: string) => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const brand = receiptBrands[receipt.sector];
  if (!brand) return <p>Unknown receipt sector.</p>;
  const amount = `NGN ${(receipt.amount_kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const description = receiptDescription(receipt.sector, receipt.description);
  const number = String(receipt.receipt_number).padStart(6, "0");
  const whatsappMessage = `${brand.name} — Payment receipt #${number}\nCustomer: ${receipt.customer_name}\nAmount: ${amount}\nDetails: ${description}\nPayment date: ${receipt.paid_at}\nPayment method: ${receipt.payment_method}\nReference: ${receipt.payment_reference || "Not provided"}\nThank you for choosing Famocity Group Ltd.`;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!window.confirm(`Send receipt #${number} to ${email.trim()}?`)) return;
    setSending(true); setMessage("");
    try { await sendEmail(email.trim()); setMessage("Email accepted for delivery. Check with the customer if it does not arrive."); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Unable to send email."); }
    finally { setSending(false); }
  }
  return <div className="space-y-5">
    <article id="print-receipt" className="overflow-hidden rounded-[1.75rem] border border-l-[10px] border-slate-200 bg-white shadow-sm" style={{ borderLeftColor: brand.color, printColorAdjust: "exact" }}>
      <div className="h-4" style={{ background: `linear-gradient(90deg, ${brand.color} 0%, ${brand.color} 68%, ${brand.accent} 68%, ${brand.accent} 100%)`, printColorAdjust: "exact" }} />
      <div className="p-7 sm:p-9"><div className="flex flex-wrap items-start justify-between gap-5"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-5"><div className="flex h-20 w-44 shrink-0 items-center"><img src="/famocity-group-logo.png" alt="Famocity Group Ltd logo" width={176} height={80} className="max-h-20 w-full object-contain object-left" /></div><span className="hidden h-12 w-px bg-slate-200 sm:block" aria-hidden="true" /><div className="flex h-20 w-44 shrink-0 items-center"><img src={brand.logo} alt={`${brand.name} logo`} width={176} height={80} className="max-h-20 w-full object-contain object-left" /></div></div><p className="mt-2 text-xs font-semibold text-slate-600">Famocity Group Ltd · {brand.name}</p></div><div className="text-right"><p className="text-[10px] font-bold uppercase tracking-[.22em] text-slate-500">Payment receipt</p><p className="mt-2 text-lg font-bold" style={{ color: brand.color }}>#{number}</p></div></div>
        <div className="mt-8 border-t-4 pt-7" style={{ borderColor: brand.color }}><p className="text-xs font-bold uppercase tracking-[.2em]" style={{ color: brand.color }}>{brand.name}</p><h3 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">Payment received.</h3><p className="mt-2 text-sm leading-6 text-slate-500">Thank you for choosing Famocity Group Ltd.</p></div>
        <div className="mt-7 rounded-2xl p-6 text-white" style={{ backgroundColor: brand.color, printColorAdjust: "exact" }}><p className="text-[10px] font-bold uppercase tracking-[.2em] text-white/70">Amount received</p><p className="mt-2 text-3xl font-bold">{amount}</p>{receipt.voided_at && <p className="mt-2 font-bold">VOID</p>}</div>
        <dl className="mt-6 divide-y divide-slate-100">{[["Received from", receipt.customer_name], ["Payment details", description], ["Payment date", receipt.paid_at], ["Payment method", receipt.payment_method], ["Reference", receipt.payment_reference || "Not provided"]].map(([label, value]) => <div key={label} className="grid gap-1 py-4 sm:grid-cols-[140px_1fr]"><dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</dt><dd className="whitespace-pre-wrap text-sm font-medium text-slate-900">{value}</dd></div>)}</dl>
        <p className="mt-6 border-t border-slate-200 pt-5 text-xs leading-6 text-slate-500">Please retain this receipt for your records. For enquiries, contact Famocity Group Ltd.</p>
      </div>
    </article>
    <div className="no-print rounded-[1.5rem] bg-white p-6 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Staff log</p><p className="mt-2 text-sm text-slate-800">Issued by: {receipt.issuer_name}</p><p className="mt-1 text-xs text-slate-500">Recorded: {new Date(receipt.created_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" })} (Lagos)</p></div>
    <div className="no-print rounded-[1.5rem] bg-white p-6 shadow-sm"><h3 className="text-lg font-bold">Share this receipt</h3><button onClick={() => window.print()} className="mt-4 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold hover:bg-slate-50">Print or save as PDF</button>
      {!receipt.voided_at && <><form onSubmit={submit} className="mt-5 space-y-2"><label className="block text-sm font-semibold">Customer email<input type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="customer@example.com" className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm" /></label><button disabled={sending} className="w-full rounded-xl px-4 py-3 text-sm font-semibold text-white disabled:opacity-50" style={{ backgroundColor: brand.color }}>{sending ? "Sending…" : "Send receipt by email"}</button></form>
      <label className="mt-5 block text-sm font-semibold">WhatsApp number <span className="font-normal text-slate-500">(international format, e.g. 234…)</span><input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="2348012345678" className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm" /></label><a href={/^\d{8,15}$/.test(phone.replace(/[+\s()-]/g, "")) ? `https://wa.me/${phone.replace(/[+\s()-]/g, "")}?text=${encodeURIComponent(whatsappMessage)}` : undefined} target="_blank" rel="noopener noreferrer" className="mt-2 block rounded-xl bg-[#126447] px-4 py-3 text-center text-sm font-semibold text-white aria-disabled:opacity-50" aria-disabled={!/^\d{8,15}$/.test(phone.replace(/[+\s()-]/g, ""))}>Open WhatsApp message</a><p className="mt-2 text-xs text-slate-500">Review the message and recipient in WhatsApp before sending. This shares text, not a PDF.</p></>}
      {message && <p role="status" className="mt-4 text-sm text-slate-700">{message}</p>}
    </div>
  </div>;
}
