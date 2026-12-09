-- Loome Admin database: tables, indexes and the package-session function.
-- Run once on a new, empty Neon database (Neon SQL Editor, or psql -f).
-- Generated with pg_dump from the live schema; no customer data.

--
-- PostgreSQL database dump
--

\restrict huWqAMP0GMbZZGPv8dOIu34rqh2mDqOuKr6q5OrksJ2WM0sWSzliiBcSZzGd3zC

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

--
-- Name: adjust_package_sessions(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.adjust_package_sessions(pkg_id uuid, delta integer) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE customer_packages
  SET
    sessions_used = LEAST(GREATEST(sessions_used + delta, 0), sessions_total),
    status = CASE
      WHEN status IN ('cancelled', 'expired') THEN status
      WHEN LEAST(GREATEST(sessions_used + delta, 0), sessions_total) >= sessions_total THEN 'completed'
      ELSE 'active'
    END
  WHERE id = pkg_id;
END;
$$;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: bookings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bookings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    service_id uuid,
    date date,
    "time" time without time zone,
    notes text,
    status text DEFAULT 'confirmed'::text,
    created_at timestamp with time zone DEFAULT now(),
    duration_minutes integer,
    service_ids jsonb DEFAULT '[]'::jsonb,
    custom_price integer,
    customer_package_id uuid,
    dp_amount integer DEFAULT 0 NOT NULL,
    linked_package_id uuid,
    customer_package_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    CONSTRAINT bookings_status_check CHECK ((status = ANY (ARRAY['confirmed'::text, 'cancelled'::text, 'completed'::text])))
);

--
-- Name: customer_packages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customer_packages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    package_id uuid,
    package_name text NOT NULL,
    service_id uuid,
    sessions_total integer NOT NULL,
    sessions_used integer DEFAULT 0 NOT NULL,
    paid_price integer NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    purchased_at timestamp with time zone DEFAULT now(),
    notes text,
    CONSTRAINT customer_packages_status_check CHECK ((status = ANY (ARRAY['active'::text, 'completed'::text, 'cancelled'::text, 'expired'::text])))
);

--
-- Name: customers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL COLLATE pg_catalog."en-US-x-icu",
    phone text NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    gender text,
    notes text,
    is_deleted boolean DEFAULT false,
    CONSTRAINT customers_gender_check CHECK ((gender = ANY (ARRAY['male'::text, 'female'::text])))
);

--
-- Name: packages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.packages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL COLLATE pg_catalog."en-US-x-icu",
    service_id uuid,
    sessions integer DEFAULT 1 NOT NULL,
    price integer NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    gender_target text DEFAULT 'all'::text,
    CONSTRAINT packages_gender_target_check CHECK ((gender_target = ANY (ARRAY['male'::text, 'female'::text, 'all'::text])))
);

--
-- Name: services; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.services (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL COLLATE pg_catalog."en-US-x-icu",
    price integer NOT NULL,
    duration_minutes integer DEFAULT 30 NOT NULL,
    is_active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now(),
    gender_target text DEFAULT 'all'::text NOT NULL,
    CONSTRAINT services_gender_target_check CHECK ((gender_target = ANY (ARRAY['male'::text, 'female'::text, 'all'::text])))
);

--
-- Name: bookings bookings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_pkey PRIMARY KEY (id);

--
-- Name: customer_packages customer_packages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_packages
    ADD CONSTRAINT customer_packages_pkey PRIMARY KEY (id);

--
-- Name: customers customers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);

--
-- Name: packages packages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.packages
    ADD CONSTRAINT packages_pkey PRIMARY KEY (id);

--
-- Name: services services_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.services
    ADD CONSTRAINT services_pkey PRIMARY KEY (id);

--
-- Name: idx_bookings_customer_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bookings_customer_id ON public.bookings USING btree (customer_id);

--
-- Name: idx_bookings_customer_package_ids; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bookings_customer_package_ids ON public.bookings USING gin (customer_package_ids);

--
-- Name: idx_bookings_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bookings_date ON public.bookings USING btree (date);

--
-- Name: idx_bookings_linked_package_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bookings_linked_package_id ON public.bookings USING btree (linked_package_id);

--
-- Name: idx_customers_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customers_name ON public.customers USING btree (name);

--
-- Name: idx_customers_phone; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customers_phone ON public.customers USING btree (phone);

--
-- Name: bookings bookings_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;

--
-- Name: bookings bookings_customer_package_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_customer_package_id_fkey FOREIGN KEY (customer_package_id) REFERENCES public.customer_packages(id) ON DELETE SET NULL;

--
-- Name: bookings bookings_linked_package_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_linked_package_id_fkey FOREIGN KEY (linked_package_id) REFERENCES public.customer_packages(id) ON DELETE SET NULL;

--
-- Name: bookings bookings_service_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_service_id_fkey FOREIGN KEY (service_id) REFERENCES public.services(id) ON DELETE SET NULL;

--
-- Name: customer_packages customer_packages_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_packages
    ADD CONSTRAINT customer_packages_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;

--
-- Name: customer_packages customer_packages_package_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_packages
    ADD CONSTRAINT customer_packages_package_id_fkey FOREIGN KEY (package_id) REFERENCES public.packages(id) ON DELETE SET NULL;

--
-- Name: customer_packages customer_packages_service_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_packages
    ADD CONSTRAINT customer_packages_service_id_fkey FOREIGN KEY (service_id) REFERENCES public.services(id) ON DELETE SET NULL;

--
-- Name: packages packages_service_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.packages
    ADD CONSTRAINT packages_service_id_fkey FOREIGN KEY (service_id) REFERENCES public.services(id) ON DELETE SET NULL;

--
-- PostgreSQL database dump complete
--

\unrestrict huWqAMP0GMbZZGPv8dOIu34rqh2mDqOuKr6q5OrksJ2WM0sWSzliiBcSZzGd3zC


-- Same clock as the original database: times are stored and shown in UTC.
DO $$ BEGIN EXECUTE format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'UTC'); END $$;

-- Added 2026-12-09 (db/migrations/2026-12-09_customer_followups.sql):
-- WhatsApp follow-ups sent from Pelanggan → Perlu Follow Up, one row per tap.
create table if not exists public.customer_followups (
    id uuid default gen_random_uuid() not null primary key,
    customer_id uuid not null references public.customers(id) on delete cascade,
    created_at timestamp with time zone default now() not null
);
create index if not exists idx_customer_followups_customer_id
    on public.customer_followups using btree (customer_id, created_at);
