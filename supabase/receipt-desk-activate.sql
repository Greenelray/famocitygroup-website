-- Apply only after receipt-desk.sql and staff MFA enrollment have been reviewed.
-- Database enforcement applies even to requests made outside the website.
grant select on public.receipt_staff, public.receipts to authenticated;

drop policy if exists "MFA staff can read own membership" on public.receipt_staff;
create policy "MFA staff can read own membership" on public.receipt_staff
for select to authenticated
using (user_id = (select auth.uid()) and active and (select auth.jwt() ->> 'aal') = 'aal2');

drop policy if exists "MFA staff can read receipts" on public.receipts;
create policy "MFA staff can read receipts" on public.receipts
for select to authenticated
using (
  (select auth.jwt() ->> 'aal') = 'aal2'
  and exists (select 1 from public.receipt_staff where user_id = (select auth.uid()) and active)
);

grant execute on function public.issue_staff_receipt(text, text, text, bigint, text, text, date) to authenticated;
