import { createHash, randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient, createSupabaseAuthClient } from "@/lib/supabase";
import { isTrustedFormRequest } from "@/lib/request-security";
import { sendBusinessReceipt } from "@/lib/business-receipt-email";

const COOKIE = "famocity_receipt_device";
const DEVICE_SECONDS = 30 * 24 * 60 * 60;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function POST(request: Request) {
  if (!isTrustedFormRequest(request)) return NextResponse.json({ error: "Invalid request." }, { status: 403 });
  try {
    const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    const auth = createSupabaseAuthClient();
    const { data: claimsData, error: claimsError } = await auth.auth.getClaims(token);
    const { data: userData, error: userError } = await auth.auth.getUser(token);
    const user = userData.user;
    if (claimsError || userError || !user || claimsData?.claims?.sub !== user.id) {
      return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    }
    const admin = createSupabaseAdminClient();
    const { data: staff, error: staffError } = await admin.from("receipt_staff").select("role,active").eq("user_id", user.id).maybeSingle();
    if (staffError || !staff?.active) return NextResponse.json({ error: "This account is not approved." }, { status: 403 });

    const body = await request.json();
    const action = body?.action;
    const cookie = request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    const cookieValid = typeof cookie === "string" && /^[a-f0-9]{64}$/.test(cookie);
    const isMfa = claimsData.claims.aal === "aal2";

    if (action === "trust") {
      if (!isMfa) return NextResponse.json({ error: "Authenticator verification is required first." }, { status: 403 });
      const secret = randomBytes(32).toString("hex");
      const { error } = await admin.from("receipt_trusted_devices").insert({ token_hash: hash(secret), user_id: user.id, expires_at: new Date(Date.now() + DEVICE_SECONDS * 1000).toISOString() });
      if (error) return NextResponse.json({ error: "Trusted device setup is not available yet." }, { status: 503 });
      const response = NextResponse.json({ ok: true });
      response.cookies.set(COOKIE, secret, { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: DEVICE_SECONDS });
      return response;
    }

    let trusted = false;
    if (cookieValid) {
      const { data: device, error } = await admin.from("receipt_trusted_devices").select("token_hash").eq("token_hash", hash(cookie)).eq("user_id", user.id).is("revoked_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
      if (error && action !== "status") return NextResponse.json({ error: "Unable to verify trusted device." }, { status: 503 });
      trusted = Boolean(device);
    }
    if (action === "status") return NextResponse.json({ trusted, role: staff.role });
    if (!isMfa && !trusted) return NextResponse.json({ error: "Authenticator verification is required." }, { status: 403 });

    if (action === "revoke") {
      if (cookieValid) {
        const { error } = await admin.from("receipt_trusted_devices").update({ revoked_at: new Date().toISOString() }).eq("token_hash", hash(cookie)).eq("user_id", user.id);
        if (error) return NextResponse.json({ error: "Could not revoke this device." }, { status: 503 });
      }
      const response = NextResponse.json({ ok: true });
      response.cookies.set(COOKIE, "", { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: 0 });
      return response;
    }
    if (action === "void") {
      if (!['owner', 'manager'].includes(staff.role)) return NextResponse.json({ error: "Only an owner or manager can void a receipt." }, { status: 403 });
      if (typeof body.receiptId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.receiptId) || typeof body.reason !== "string" || body.reason.trim().length < 3 || body.reason.trim().length > 500) return NextResponse.json({ error: "Provide a valid receipt and a reason (3–500 characters)." }, { status: 400 });
      const { error } = await admin.rpc("void_trusted_receipt", { p_actor: user.id, p_receipt: body.receiptId, p_reason: body.reason.trim() });
      if (error) return NextResponse.json({ error: error.code === "PGRST202" || error.code === "42883" ? "Receipt verification database setup is not complete." : "Unable to void this receipt. It may already be voided." }, { status: 400 });
      return NextResponse.json({ ok: true });
    }
    if (action === "list") {
      if (body.search !== undefined && (typeof body.search !== "string" || body.search.length > 200)) return NextResponse.json({ error: "Search must be 200 characters or fewer." }, { status: 400 });
      const search = (body.search || "").trim();
      let query = admin.from("receipts").select("id,receipt_number,sector,customer_name,description,amount_kobo,payment_method,payment_reference,paid_at,created_at,voided_at,voided_by,void_reason,issued_by").order("created_at", { ascending: false }).limit(100);
      if (search) {
        const pattern = `%${search.replace(/[\\%_]/g, "\\$&").replace(/"/g, '\\"')}%`;
        query = query.or(`customer_name.ilike."${pattern}",description.ilike."${pattern}"`);
      }
      const { data, error } = await query;
      if (error) return NextResponse.json({ error: "Could not load receipts." }, { status: 503 });
      const issuerIds = [...new Set((data || []).flatMap((receipt) => [receipt.issued_by, receipt.voided_by]).filter(Boolean))];
      const { data: profiles } = issuerIds.length ? await admin.from("profiles").select("id,full_name").in("id", issuerIds) : { data: [] };
      const names = new Map((profiles || []).map((profile) => [profile.id, profile.full_name]));
      return NextResponse.json({ receipts: (data || []).map((receipt) => ({ ...receipt, issuer_name: names.get(receipt.issued_by) || `Staff ID: ${receipt.issued_by}`, voider_name: receipt.voided_by ? names.get(receipt.voided_by) || `Staff ID: ${receipt.voided_by}` : null })) });
    }
    if (action === "email") {
      const { receiptId, email } = body;
      if (typeof receiptId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(receiptId) || typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json({ error: "Enter a valid customer email address." }, { status: 400 });
      }
      const { data: receipt, error } = await admin.from("receipts").select("id,receipt_number,sector,customer_name,description,amount_kobo,payment_method,payment_reference,paid_at,voided_at").eq("id", receiptId).maybeSingle();
      if (error || !receipt || receipt.voided_at) return NextResponse.json({ error: "Receipt is unavailable or voided." }, { status: 404 });
      try {
        await sendBusinessReceipt(receipt, email.trim());
      } catch (sendError) {
        const messages: Record<string, string> = {
          EMAIL_API_KEY_MISSING: "Email is not set up: RESEND_API_KEY is missing in Vercel.",
          EMAIL_SENDER_MISSING: "Email is not set up: RESEND_FROM_EMAIL is missing in Vercel.",
          EMAIL_API_KEY_REJECTED: "Resend rejected the API key. Check the key and sending permissions in Vercel and Resend.",
          EMAIL_SENDER_OR_PERMISSION_REJECTED: "Resend rejected the sender or permissions. Check the verified sending domain and API key permissions.",
          EMAIL_DETAILS_REJECTED: "Resend rejected the email details. Check the recipient and sender addresses.",
          EMAIL_RATE_LIMITED: "Resend's sending limit was reached. Please wait and try again."
        };
        const message = sendError instanceof Error ? messages[sendError.message] : undefined;
        return NextResponse.json({ error: message || "Email could not be sent. Check Resend logs or try again later." }, { status: 503 });
      }
      return NextResponse.json({ ok: true });
    }
    if (action === "issue") {
      const { sector, customer, description, amountKobo, method, reference, paidAt } = body;
      if (typeof sector !== "string" || typeof customer !== "string" || typeof description !== "string" || !Number.isSafeInteger(amountKobo) || amountKobo <= 0 || amountKobo > 999999999999 || typeof method !== "string" || typeof reference !== "string" || typeof paidAt !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(paidAt)) {
        return NextResponse.json({ error: "Please check the receipt details." }, { status: 400 });
      }
      const { data, error } = await admin.rpc("issue_trusted_receipt", { p_actor: user.id, p_sector: sector, p_customer_name: customer, p_description: description, p_amount_kobo: amountKobo, p_payment_method: method, p_payment_reference: reference, p_paid_at: paidAt });
      if (error && isMfa && (error.code === "PGRST202" || error.code === "42883")) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        if (!url || !key) return NextResponse.json({ error: "Receipt service unavailable." }, { status: 503 });
        const userClient = createClient(url, key, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
        const previous = await userClient.rpc("issue_staff_receipt", { p_sector: sector, p_customer_name: customer, p_description: description, p_amount_kobo: amountKobo, p_payment_method: method, p_payment_reference: reference, p_paid_at: paidAt });
        if (!previous.error) return NextResponse.json({ id: previous.data });
      }
      if (error) return NextResponse.json({ error: "Receipt could not be issued." }, { status: 400 });
      return NextResponse.json({ id: data });
    }
    return NextResponse.json({ error: "Unknown request." }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Receipt service unavailable." }, { status: 503 });
  }
}
