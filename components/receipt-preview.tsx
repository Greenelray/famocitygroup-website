"use client";

import { useEffect, useState, type FormEvent } from "react";
import { receiptBrands, receiptDescription } from "@/lib/receipt-brands";
import { ArrowUpRight, CheckCircle2, ChevronDown, LoaderCircle, Mail } from "lucide-react";

export type ReceiptPreviewData = { id: string; receipt_number: number; sector: string; customer_name: string; description: string; amount_kobo: number; payment_method: string; payment_reference: string | null; paid_at: string; voided_at: string | null; issuer_name: string; created_at: string; voider_name: string | null; void_reason: string | null };

export function ReceiptPreview({ receipt, sendEmail, canVoid, voidReceipt }: { receipt: ReceiptPreviewData; sendEmail: (email: string) => Promise<void>; canVoid: boolean; voidReceipt: (reason: string) => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [pdf, setPdf] = useState<File | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfMessage, setPdfMessage] = useState("");
  const [qr, setQr] = useState("");
  const [voidReason, setVoidReason] = useState("");
  const [voidConfirm, setVoidConfirm] = useState(false);
  const [voidBusy, setVoidBusy] = useState(false);
  const [voidMessage, setVoidMessage] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [sendState, setSendState] = useState<"idle" | "success" | "error">("idle");
  const verifyUrl = `https://famocitygroup.org/verify-receipt/${receipt.id}`;
  useEffect(() => {
    let active = true;
    import("qrcode").then(({ toDataURL }) => toDataURL(verifyUrl, { margin: 1, width: 200 })).then((data) => { if (active) setQr(data); }).catch(() => { if (active) setQr(""); });
    return () => { active = false; };
  }, [verifyUrl]);
  const brand = receiptBrands[receipt.sector];
  if (!brand) return <p>Unknown receipt sector.</p>;
  const amount = `NGN ${(receipt.amount_kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const description = receiptDescription(receipt.sector, receipt.description);
  const number = String(receipt.receipt_number).padStart(6, "0");
  async function preparePdf() {
    if (!brand) return;
    setPdfBusy(true); setPdfMessage("");
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ unit: "mm", format: "a4" });
      const response = await fetch(brand.logo);
      if (!response.ok) throw new Error("Logo could not be loaded.");
      const logo = await response.blob();
      const logoData = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Logo could not be loaded."));
        reader.readAsDataURL(logo);
      });
      const image = doc.getImageProperties(logoData);
      const scale = Math.min(62 / image.width, 25 / image.height);
      doc.setFillColor(brand.color); doc.rect(0, 0, 210, 4, "F");
      doc.setFillColor(brand.accent); doc.rect(145, 0, 65, 4, "F");
      doc.addImage(logoData, "PNG", 20, 14, image.width * scale, image.height * scale);
      doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(brand.color);
      doc.text("PAYMENT RECEIPT", 190, 22, { align: "right" });
      doc.setFontSize(13); doc.text(`#${number}`, 190, 30, { align: "right" });
      doc.setDrawColor(brand.color); doc.setLineWidth(1); doc.line(20, 45, 190, 45);
      doc.setFontSize(11); doc.text(brand.name.toUpperCase(), 20, 55);
      doc.setTextColor("#10233c"); doc.setFontSize(23); doc.text("Payment received.", 20, 67);
      doc.setFillColor(brand.color); doc.roundedRect(20, 75, 170, 31, 3, 3, "F");
      doc.setTextColor("#ffffff"); doc.setFontSize(9); doc.text("AMOUNT RECEIVED", 27, 85);
      doc.setFontSize(20); doc.text(amount, 27, 98);
      let y = 119;
      const rows = [["Received from", receipt.customer_name], ["Payment details", description], ["Payment date", receipt.paid_at], ["Payment method", receipt.payment_method], ["Reference", receipt.payment_reference || "Not provided"], ["Issued by", receipt.issuer_name]];
      for (const [label, value] of rows) {
        doc.setFont("helvetica", "normal"); doc.setFontSize(10);
        const lines = doc.splitTextToSize(value, 112) as string[];
        for (let offset = 0; offset < lines.length;) {
          if (y > 270) { doc.addPage(); y = 22; }
          const count = Math.max(1, Math.floor((270 - y) / 5) + 1);
          const chunk = lines.slice(offset, offset + count);
          doc.setTextColor("#617086"); doc.text(offset ? `${label} (continued)` : label, 20, y);
          doc.setTextColor("#10233c"); doc.text(chunk, 75, y);
          y += Math.max(10, chunk.length * 5 + 5); offset += chunk.length;
        }
      }
      if (y > 238) { doc.addPage(); y = 22; }
      doc.setDrawColor("#e2e8f0"); doc.line(20, y, 190, y); y += 8;
      if (qr) doc.addImage(qr, "PNG", 20, y, 25, 25);
      doc.setFontSize(9); doc.setTextColor("#10233c"); doc.text("Verify this receipt online:", 50, y + 5);
      doc.setFontSize(8); doc.textWithLink("Open receipt verification", 50, y + 11, { url: verifyUrl });
      doc.text(doc.splitTextToSize(verifyUrl, 135), 50, y + 16);
      y += 33; if (y > 278) { doc.addPage(); y = 22; }
      doc.setTextColor("#617086"); doc.text("Famocity Group Ltd | 0814 828 7468 | famocityprime@gmail.com", 20, y);
      doc.text("Grace Plaza, NUT Junction, Abraka, Delta State", 20, y + 5);
      setPdf(new File([doc.output("blob")], `Famocity-receipt-${number}.pdf`, { type: "application/pdf" }));
    } catch { setPdfMessage("Could not prepare the PDF. Please try again or use Print or save as PDF."); }
    finally { setPdfBusy(false); }
  }
  function downloadPdf() {
    if (!pdf) return;
    const url = URL.createObjectURL(pdf);
    const link = document.createElement("a"); link.href = url; link.download = pdf.name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setPdfMessage("PDF downloaded. Open WhatsApp and attach it to your message.");
  }
  async function sharePdf() {
    if (!pdf) return;
    if (!navigator.canShare?.({ files: [pdf] })) { downloadPdf(); return; }
    try { await navigator.share({ files: [pdf], title: `Receipt #${number}` }); }
    catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) setPdfMessage("Unable to open sharing. Download the PDF and attach it in WhatsApp."); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirming) { setConfirming(true); setMessage(""); setSendState("idle"); return; }
    setSending(true); setMessage(""); setSendState("idle");
    try { await sendEmail(email.trim()); setMessage("Email accepted for delivery. Check the inbox and spam folder."); setSendState("success"); setConfirming(false); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Unable to send email."); setSendState("error"); setConfirming(false); }
    finally { setSending(false); }
  }
  return <div className="space-y-5">
    <article id="print-receipt" className="overflow-hidden rounded-[1.75rem] border border-l-[10px] border-slate-200 bg-white shadow-sm" style={{ borderLeftColor: brand.color, printColorAdjust: "exact" }}>
      <div className="h-4" style={{ background: `linear-gradient(90deg, ${brand.color} 0%, ${brand.color} 68%, ${brand.accent} 68%, ${brand.accent} 100%)`, printColorAdjust: "exact" }} />
      <div className="p-7 sm:p-9"><div className="flex flex-wrap items-start justify-between gap-5"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-5"><div className="flex h-20 w-44 shrink-0 items-center"><img src={brand.logo} alt={`${brand.name} logo`} width={176} height={80} className="max-h-20 w-full object-contain object-left" /></div></div><p className="mt-2 text-xs font-semibold text-slate-600">{brand.name}</p></div><div className="text-right"><p className="text-[10px] font-bold uppercase tracking-[.22em] text-slate-500">Payment receipt</p><p className="mt-2 text-lg font-bold" style={{ color: brand.color }}>#{number}</p></div></div>
        <div className="mt-8 border-t-4 pt-7" style={{ borderColor: brand.color }}><p className="text-xs font-bold uppercase tracking-[.2em]" style={{ color: brand.color }}>{brand.name}</p><h3 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">Payment received.</h3><p className="mt-2 text-sm leading-6 text-slate-500">Thank you for choosing Famocity Group Ltd.</p></div>
        <div className="mt-7 rounded-2xl p-6 text-white" style={{ backgroundColor: brand.color, printColorAdjust: "exact" }}><p className="text-[10px] font-bold uppercase tracking-[.2em] text-white/70">Amount received</p><p className="mt-2 text-3xl font-bold">{amount}</p>{receipt.voided_at && <p className="mt-2 font-bold">VOID</p>}</div>
        <dl className="mt-6 divide-y divide-slate-100">{[["Received from", receipt.customer_name], ["Payment details", description], ["Payment date", receipt.paid_at], ["Payment method", receipt.payment_method], ["Reference", receipt.payment_reference || "Not provided"], ["Issued by", receipt.issuer_name]].map(([label, value]) => <div key={label} className="grid gap-1 py-4 sm:grid-cols-[140px_1fr]"><dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</dt><dd className="whitespace-pre-wrap text-sm font-medium text-slate-900">{value}</dd></div>)}</dl>
        <div className="mt-6 flex items-center gap-4 border-t border-slate-200 pt-5">{qr && <img src={qr} alt="QR code to verify this receipt" width={85} height={85} />}<div className="min-w-0 text-xs leading-6 text-slate-600"><p className="font-semibold text-slate-900">Verify this receipt</p><a href={verifyUrl} className="break-all underline">{verifyUrl}</a></div></div><p className="mt-4 text-xs leading-6 text-slate-500">Famocity Group Ltd · 0814 828 7468 · famocityprime@gmail.com<br />Grace Plaza, NUT Junction, Abraka, Delta State</p>
      </div>
    </article>
    <div className="no-print rounded-[1.5rem] bg-white p-6 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Staff log</p><p className="mt-2 text-sm text-slate-800">Issued by: {receipt.issuer_name}</p><p className="mt-1 text-xs text-slate-500">Recorded: {new Date(receipt.created_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" })} (Lagos)</p>{receipt.voided_at && <p className="mt-3 text-sm text-red-800">Voided by {receipt.voider_name} on {new Date(receipt.voided_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })}. Reason: {receipt.void_reason}</p>}{canVoid && !receipt.voided_at && <form className="mt-4 space-y-2 border-t border-slate-100 pt-4" onSubmit={async (event) => { event.preventDefault(); if (!voidConfirm) { setVoidConfirm(true); return; } setVoidBusy(true); setVoidMessage(""); try { await voidReceipt(voidReason); } catch (error) { setVoidMessage(error instanceof Error ? error.message : "Could not void receipt."); } finally { setVoidBusy(false); setVoidConfirm(false); } }}><label className="block text-sm font-semibold">Reason for voiding<input required minLength={3} maxLength={500} value={voidReason} onChange={(event) => { setVoidReason(event.target.value); setVoidConfirm(false); }} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm" /></label>{voidConfirm && <p className="text-sm text-red-800">This cannot be undone. Confirm that you want to void this receipt.</p>}<button disabled={voidBusy} className="rounded-xl border border-red-300 px-4 py-2 text-sm font-semibold text-red-800 disabled:opacity-50">{voidBusy ? "Voiding…" : voidConfirm ? "Confirm void" : "Review void"}</button>{voidConfirm && <button type="button" onClick={() => setVoidConfirm(false)} className="ml-3 text-sm underline">Cancel</button>}{voidMessage && <p role="alert" className="text-sm text-red-800">{voidMessage}</p>}</form>}</div>
    <div className="no-print rounded-[1.5rem] bg-white p-6 shadow-sm"><h3 className="text-lg font-bold">Share this receipt</h3><button onClick={() => window.print()} className="mt-4 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold hover:bg-slate-50">Print or save as PDF</button>
      {!receipt.voided_at && <><div className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-[#f5f8fc]"><button type="button" onClick={() => setEmailOpen(!emailOpen)} aria-expanded={emailOpen} aria-controls="receipt-email-panel" className="group flex w-full items-center gap-4 p-4 text-left"><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105 motion-reduce:transform-none" style={{ backgroundColor: brand.color }}><Mail size={22} aria-hidden="true" /></span><span className="min-w-0 flex-1"><span className="block text-sm font-bold text-slate-900">Send by email</span><span className="mt-1 block text-xs text-slate-500">Receipt #{number}</span></span><ChevronDown size={19} aria-hidden="true" className={`text-slate-500 transition-transform duration-300 motion-reduce:transition-none ${emailOpen ? "rotate-180" : ""}`} /></button>
      {emailOpen && <form id="receipt-email-panel" onSubmit={submit} className="space-y-3 border-t border-slate-200 bg-white p-4"><label className="block text-sm font-semibold">Customer email<input type="email" required maxLength={254} value={email} onChange={(e) => { setEmail(e.target.value); setConfirming(false); setMessage(""); setSendState("idle"); }} placeholder="customer@example.com" className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-[#b18c36]" /></label>
      {confirming && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">Send receipt #{number} to <strong className="break-all">{email.trim()}</strong>?<button type="button" onClick={() => setConfirming(false)} className="ml-3 underline">Cancel</button></div>}
      <button disabled={sending} className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" style={{ backgroundColor: brand.color }}>{sending ? <><LoaderCircle size={17} className="animate-spin motion-reduce:animate-none" /> Sending…</> : <>{confirming ? "Confirm and send" : "Review email"}<ArrowUpRight size={17} /></>}</button>
      {message && <div role={sendState === "error" ? "alert" : "status"} aria-live="polite" className={`flex items-start gap-2 rounded-xl p-3 text-sm ${sendState === "success" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>{sendState === "success" && <CheckCircle2 size={18} className="shrink-0" />}<span>{message}</span></div>}</form>}</div>
      <div className="mt-5 rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4"><h4 className="text-sm font-bold text-emerald-950">Share receipt PDF</h4><p className="mt-1 text-xs leading-5 text-slate-600">Prepare the receipt, then choose WhatsApp and the customer in your device&apos;s share menu.</p>{!pdf ? <button type="button" onClick={preparePdf} disabled={pdfBusy} className="mt-3 w-full rounded-xl bg-[#126447] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{pdfBusy ? "Preparing PDF…" : "Prepare PDF"}</button> : <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={sharePdf} className="flex-1 rounded-xl bg-[#126447] px-4 py-3 text-sm font-semibold text-white">Share PDF</button><button type="button" onClick={downloadPdf} className="rounded-xl border border-emerald-700 px-4 py-3 text-sm font-semibold text-emerald-900">Download PDF</button></div>}<p className="mt-2 text-xs leading-5 text-slate-500">If WhatsApp isn&apos;t in the share menu, download the PDF and attach it in WhatsApp.</p>{pdfMessage && <p role="status" className="mt-2 text-xs text-slate-700">{pdfMessage}</p>}</div></>}
    </div>
  </div>;
}
