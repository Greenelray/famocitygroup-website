import type { Metadata } from "next";
import { ReceiptDesk } from "@/components/receipt-desk";

export const metadata: Metadata = {
  title: "Receipt Desk | Famocity Group Ltd",
  robots: { index: false, follow: false }
};

export default function ReceiptDeskPage() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  return <ReceiptDesk supabaseUrl={url} supabaseKey={key} />;
}
