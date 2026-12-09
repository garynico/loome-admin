-- WhatsApp follow-ups sent from Pelanggan → Perlu Follow Up: one row per tap
-- on the WA button. The list counts the rows since the customer's last visit.
-- Applied to Sampit and Bandung on 2026-12-09; db/schema.sql includes it for
-- new branches. Safe to run twice.

create table if not exists public.customer_followups (
    id uuid default gen_random_uuid() not null primary key,
    customer_id uuid not null references public.customers(id) on delete cascade,
    created_at timestamp with time zone default now() not null
);

create index if not exists idx_customer_followups_customer_id
    on public.customer_followups using btree (customer_id, created_at);
