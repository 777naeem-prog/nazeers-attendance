-- Already applied to the Supabase project "nazeers-parts-board" (oregkflpywtkdkqfrpbz).
-- Outstanding invoices (customers who owe the shop, and suppliers the shop owes), one record per invoice.
alter table public.nms_records drop constraint if exists nms_records_kind_check;
alter table public.nms_records add constraint nms_records_kind_check
  check (kind in ('settings', 'employee', 'mark', 'closed', 'advance', 'payment', 'invoice'));
