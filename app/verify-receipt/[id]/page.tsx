import Link from "next/link";
import { createSupabaseAdminClient } from "@/lib/supabase";
import { receiptBrands } from "@/lib/receipt-brands";

export const dynamic = "force-dynamic";
export const metadata = { title: "Verify receipt | Famocity Group", robots: { index: false, follow: false } };
type VerificationRecord = { receipt_number: number; sector: string; paid_at: string; voided_at: string | null };

export default async function VerifyReceipt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let receipt: VerificationRecord | null = null;
  let unavailable = false;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    try {
      const result = await createSupabaseAdminClient().rpc("verify_receipt_record", { p_receipt: id }).maybeSingle();
      if (result.error) unavailable = true; else receipt = result.data as VerificationRecord | null;
    } catch { unavailable = true; }
  }
  const brand = receipt ? receiptBrands[receipt.sector] : null;
  return <main className="flex min-h-screen items-center justify-center bg-[#eef2f5] px-5 py-16 text-[#10233c]"><section className="w-full max-w-lg rounded-[2rem] bg-white p-8 shadow-xl sm:p-10"><p className="text-xs font-bold uppercase tracking-[.22em] text-[#9b7b26]">Famocity Group Ltd</p><h1 className="mt-4 text-3xl font-bold">Receipt verification</h1>{unavailable ? <p className="mt-5 text-slate-600">Verification is temporarily unavailable. Please contact Famocity Group before relying on this receipt.</p> : !receipt ? <p className="mt-5 rounded-xl bg-amber-50 p-4 text-amber-900">We could not find this receipt. Check the link or contact Famocity Group.</p> : <><p className={`mt-6 rounded-xl p-4 font-bold ${receipt.voided_at ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`}>{receipt.voided_at ? "This receipt has been voided" : "Receipt found in Famocity records"}</p><dl className="mt-6 space-y-3 text-sm"><div className="flex justify-between gap-4"><dt>Receipt number</dt><dd className="font-semibold">#{String(receipt.receipt_number).padStart(6, "0")}</dd></div><div className="flex justify-between gap-4"><dt>Business</dt><dd className="text-right font-semibold">{brand?.name || "Famocity Group"}</dd></div><div className="flex justify-between gap-4"><dt>Payment date</dt><dd className="font-semibold">{receipt.paid_at}</dd></div></dl><p className="mt-6 text-sm leading-6 text-slate-600">This confirms the record and its current status, not independent proof of payment or the amount shown on a copy. Contact us to confirm other details.</p></>}<p className="mt-6 text-sm text-slate-600">Questions? <a className="font-semibold underline" href="tel:08148287468">0814 828 7468</a> · <a className="font-semibold underline" href="mailto:famocityprime@gmail.com">Email us</a></p><Link href="/" className="mt-6 inline-block text-sm font-semibold underline">Visit Famocity Group</Link></section></main>;
}
