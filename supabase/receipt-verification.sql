-- Apply after receipt-desk.sql and receipt-trusted-devices.sql.
-- Issued details and audit events are append-only. Voiding is transactional.
create or replace function public.guard_receipt_record()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Receipts cannot be deleted';
  end if;
  if (to_jsonb(new) - 'voided_at' - 'voided_by' - 'void_reason') is distinct from
     (to_jsonb(old) - 'voided_at' - 'voided_by' - 'void_reason')
     or old.voided_at is not null or new.voided_at is null
     or new.voided_by is null or length(trim(coalesce(new.void_reason, ''))) = 0 then
    raise exception 'Issued receipts cannot be edited';
  end if;
  return new;
end;
$$;
drop trigger if exists receipt_immutable on public.receipts;
create trigger receipt_immutable before update or delete on public.receipts
for each row execute function public.guard_receipt_record();

create or replace function public.guard_receipt_audit()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Receipt audit events cannot be edited or deleted';
end;
$$;
drop trigger if exists receipt_audit_immutable on public.receipt_audit_events;
create trigger receipt_audit_immutable before update or delete on public.receipt_audit_events
for each row execute function public.guard_receipt_audit();

create or replace function public.void_trusted_receipt(p_actor uuid, p_receipt uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.receipt_staff where user_id = p_actor and active and role in ('owner', 'manager')) then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) not between 3 and 500 then
    raise exception 'Provide a reason between 3 and 500 characters' using errcode = '22023';
  end if;
  update public.receipts set voided_at = now(), voided_by = p_actor, void_reason = trim(p_reason)
  where id = p_receipt and voided_at is null;
  if not found then raise exception 'Receipt not found or already voided' using errcode = '22023'; end if;
  insert into public.receipt_audit_events (receipt_id, actor_id, action) values (p_receipt, p_actor, 'voided');
end;
$$;
revoke all on function public.void_trusted_receipt(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_trusted_receipt(uuid, uuid, text) to service_role;

create or replace function public.verify_receipt_record(p_receipt uuid)
returns table(receipt_number bigint, sector text, paid_at date, voided_at timestamptz)
language sql security definer stable set search_path = '' as $$
  select r.receipt_number, r.sector, r.paid_at, r.voided_at
  from public.receipts r where r.id = p_receipt;
$$;
revoke all on function public.verify_receipt_record(uuid) from public, anon, authenticated;
grant execute on function public.verify_receipt_record(uuid) to service_role;
