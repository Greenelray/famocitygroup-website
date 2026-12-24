-- Foundation for the internal receipt desk. Run only after reviewing the
-- application deployment and staff provisioning process.
create extension if not exists pgcrypto;

create table if not exists public.receipt_staff (
  user_id uuid primary key references auth.users(id) on delete restrict,
  role text not null check (role in ('owner', 'manager', 'staff')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create sequence if not exists public.receipt_number_seq;

create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number bigint not null unique default nextval('public.receipt_number_seq'),
  sector text not null check (sector in ('real_estate', 'property_agency', 'interior_decor', 'solar_energy', 'ouscraft', 'famosave')),
  customer_name text not null check (char_length(trim(customer_name)) between 1 and 200),
  description text not null check (char_length(trim(description)) between 1 and 2000),
  amount_kobo bigint not null check (amount_kobo > 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  payment_method text not null,
  payment_reference text,
  paid_at date not null,
  issued_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references auth.users(id) on delete restrict,
  void_reason text,
  check ((voided_at is null and voided_by is null and void_reason is null) or
         (voided_at is not null and voided_by is not null and void_reason is not null and char_length(trim(void_reason)) > 0))
);

create table if not exists public.receipt_audit_events (
  id bigint generated always as identity primary key,
  receipt_id uuid not null references public.receipts(id) on delete restrict,
  actor_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('issued', 'voided', 'printed')),
  created_at timestamptz not null default now()
);

alter table public.receipt_staff enable row level security;
alter table public.receipts enable row level security;
alter table public.receipt_audit_events enable row level security;

-- No browser-facing policies are installed: access remains closed until the
-- application enforces staff authorization and MFA on every operation.
revoke all on public.receipt_staff, public.receipts, public.receipt_audit_events from anon, authenticated;
revoke all on sequence public.receipt_number_seq from anon, authenticated;

-- The receipt and its audit record must be committed together. This function
-- stays inaccessible until the staff application is ready and explicitly grants it.
create or replace function public.issue_staff_receipt(
  p_sector text,
  p_customer_name text,
  p_description text,
  p_amount_kobo bigint,
  p_payment_method text,
  p_payment_reference text,
  p_paid_at date
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_receipt_id uuid;
begin
  if v_actor is null or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' or not exists (
    select 1 from public.receipt_staff where user_id = v_actor and active = true
  ) then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;

  if p_payment_method is null or char_length(trim(p_payment_method)) not between 1 and 100
     or char_length(coalesce(p_payment_reference, '')) > 200 then
    raise exception 'Invalid payment details' using errcode = '22023';
  end if;

  insert into public.receipts (
    sector, customer_name, description, amount_kobo, payment_method,
    payment_reference, paid_at, issued_by
  ) values (
    p_sector, trim(p_customer_name), trim(p_description), p_amount_kobo,
    trim(p_payment_method), nullif(trim(p_payment_reference), ''), p_paid_at, v_actor
  ) returning id into v_receipt_id;

  insert into public.receipt_audit_events (receipt_id, actor_id, action)
  values (v_receipt_id, v_actor, 'issued');

  return v_receipt_id;
end;
$$;

revoke all on function public.issue_staff_receipt(text, text, text, bigint, text, text, date)
from public, anon, authenticated;
