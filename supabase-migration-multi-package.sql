-- Run this once in Supabase SQL Editor BEFORE deploying the
-- "use multiple packages in one booking" update.
--
-- Adds bookings.customer_package_ids so one booking can consume a session
-- from more than one package, and copies every existing booking's single
-- customer_package_id into it. Safe to run more than once.

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS customer_package_ids UUID[] NOT NULL DEFAULT '{}';

UPDATE bookings
SET customer_package_ids = ARRAY[customer_package_id]
WHERE customer_package_id IS NOT NULL
  AND (customer_package_ids IS NULL OR cardinality(customer_package_ids) = 0);

CREATE INDEX IF NOT EXISTS idx_bookings_customer_package_ids ON bookings USING GIN (customer_package_ids);
