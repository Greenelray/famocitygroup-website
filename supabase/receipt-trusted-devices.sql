-- Run after receipt-desk.sql. No direct browser access is granted.
create table if not exists public.receipt_trusted_devices (
  token_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
alter table public.receipt_trusted_devices enable row level security;
revoke all on public.receipt_trusted_devices from public, anon, authenticated;
grant select, insert, update on public.receipt_trusted_devices to service_role;

-- Only the trusted server may call this. Authorization is checked by the
-- server and active staff membership is rechecked in this transaction.
create or replace function public.issue_trusted_receipt(
  p_actor uuid, p_sector text, p_customer_name text, p_description text,
  p_amount_kobo bigint, p_payment_method text, p_payment_reference text, p_paid_at date
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.receipt_staff where user_id = p_actor and active) then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;
  if p_payment_method is null or char_length(trim(p_payment_method)) not between 1 and 100
     or char_length(coalesce(p_payment_reference, '')) > 200 then
    raise exception 'Invalid payment details' using errcode = '22023';
  end if;
  insert into public.receipts (sector, customer_name, description, amount_kobo, payment_method, payment_reference, paid_at, issued_by)
  values (p_sector, trim(p_customer_name), trim(p_description), p_amount_kobo, trim(p_payment_method), nullif(trim(p_payment_reference), ''), p_paid_at, p_actor)
  returning id into v_id;
  insert into public.receipt_audit_events (receipt_id, actor_id, action) values (v_id, p_actor, 'issued');
  return v_id;
end;
$$;
revoke all on function public.issue_trusted_receipt(uuid, text, text, text, bigint, text, text, date) from public, anon, authenticated;
grant execute on function public.issue_trusted_receipt(uuid, text, text, text, bigint, text, text, date) to service_role;
