-- One line per table: row count and a fingerprint of every row's contents.
-- Run on both databases; identical output means identical data.
set timezone = 'UTC';
set datestyle = 'ISO, MDY';
select 'customers ' || count(*) || ' ' || md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.customers t;
select 'services ' || count(*) || ' ' || md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.services t;
select 'packages ' || count(*) || ' ' || md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.packages t;
select 'customer_packages ' || count(*) || ' ' || md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.customer_packages t;
select 'bookings ' || count(*) || ' ' || md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.bookings t;
select 'function ' || md5(pg_get_functiondef('public.adjust_package_sessions'::regproc));
