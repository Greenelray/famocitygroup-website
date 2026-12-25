import { receiptBrands, receiptDescription } from "@/lib/receipt-brands";

type Receipt = { id: string; receipt_number: number; sector: string; customer_name: string; description: string; amount_kobo: number; payment_method: string; payment_reference: string | null; paid_at: string };
const escape = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] || c);

export async function sendBusinessReceipt(receipt: Receipt, email: string) {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  const brand = receiptBrands[receipt.sector];
  if (!key) throw new Error("EMAIL_API_KEY_MISSING");
  if (!from) throw new Error("EMAIL_SENDER_MISSING");
  if (!brand) throw new Error("INVALID_SECTOR");
  const number = String(receipt.receipt_number).padStart(6, "0");
  const verifyUrl = `https://famocitygroup.org/verify-receipt/${receipt.id}`;
  const amount = `NGN ${(receipt.amount_kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const rows = [["Received from", receipt.customer_name], ["Details", receiptDescription(receipt.sector, receipt.description)], ["Payment date", receipt.paid_at], ["Payment method", receipt.payment_method], ["Reference", receipt.payment_reference || "Not provided"]];
  const details = rows.map(([label, value]) => `<tr><td style="padding:12px 0;border-bottom:1px solid #e9edf2;color:#65748a;font-size:12px;vertical-align:top">${escape(label)}</td><td style="padding:12px 0;border-bottom:1px solid #e9edf2;color:#14243c;font-size:14px;white-space:pre-wrap">${escape(value)}</td></tr>`).join("");
  const html = `<div style="background:#eef2f6;padding:30px 12px;font-family:Arial,sans-serif"><div style="max-width:620px;margin:auto;background:#fff;border-radius:18px;overflow:hidden"><div style="height:7px;background:${brand.accent}"></div><div style="padding:28px 32px"><img src="https://famocitygroup.org${brand.logo}" alt="${escape(brand.name)}" style="display:block;max-width:220px;max-height:95px;width:auto;height:auto;object-fit:contain"><p style="margin:30px 0 8px;font-size:11px;letter-spacing:2px;font-weight:bold;color:${brand.color}">PAYMENT RECEIPT</p><h1 style="margin:0;color:#14243c;font-size:28px">Thank you, ${escape(receipt.customer_name)}.</h1><p style="color:#65748a;font-size:14px">Your receipt from ${escape(brand.name)} is below.</p><div style="margin:24px 0;background:${brand.color};color:white;border-radius:14px;padding:22px"><span style="font-size:11px;letter-spacing:2px">AMOUNT RECEIVED</span><p style="font-size:30px;font-weight:bold;margin:8px 0">${escape(amount)}</p><span style="font-size:13px">Receipt #${escape(number)}</span></div><table style="width:100%;border-collapse:collapse">${details}</table><p style="margin:24px 0"><a href="${escape(verifyUrl)}" style="color:${brand.color};font-weight:bold">Verify this receipt</a></p><p style="margin:28px 0 0;color:#65748a;font-size:12px;line-height:1.7">Please keep this receipt for your records. Contact Famocity Group Ltd at 0814 828 7468 or famocityprime@gmail.com if you have any questions.</p></div></div></div>`;
  const text = [`${brand.name} - Payment Receipt #${number}`, `Amount: ${amount}`, ...rows.map(([label, value]) => `${label}: ${value}`), `Verify: ${verifyUrl}`, "Thank you for choosing Famocity Group Ltd."].join("\n");
  const response = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ from, to: [email], subject: `Your ${brand.name} receipt #${number}`, html, text, reply_to: process.env.RESEND_REPLY_TO?.trim() || undefined }), cache: "no-store" });
  if (!response.ok) {
    console.error("Receipt email provider rejected request", { status: response.status });
    if (response.status === 401) throw new Error("EMAIL_API_KEY_REJECTED");
    if (response.status === 403) throw new Error("EMAIL_SENDER_OR_PERMISSION_REJECTED");
    if (response.status === 422 || response.status === 400) throw new Error("EMAIL_DETAILS_REJECTED");
    if (response.status === 429) throw new Error("EMAIL_RATE_LIMITED");
    throw new Error("EMAIL_SEND_FAILED");
  }
}
