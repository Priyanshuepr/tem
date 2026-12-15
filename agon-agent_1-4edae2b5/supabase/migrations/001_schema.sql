-- EVENTORA canonical schema for Supabase PostgreSQL.
-- Apply in the Supabase SQL editor for a production deployment.
-- The live demo database is provisioned with equivalent tables via table tools;
-- this file additionally defines CHECK constraints, composite indexes,
-- RLS policies and single-transaction PL/pgSQL functions.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null,
  role text not null default 'student' check (role in ('student','organizer','staff','admin')),
  status text not null default 'active' check (status in ('active','pending','suspended')),
  organization text,
  created_at timestamptz not null default now()
);

create table if not exists public.app_secrets (
  id text primary key,
  value text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.categories (
  id text primary key,
  name text unique not null,
  slug text not null,
  color text not null default '#5454d4'
);

create table if not exists public.organizer_requests (
  id text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  email text not null,
  full_name text not null,
  organization text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.organizer_memberships (
  id text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  organization text,
  status text not null default 'approved',
  approved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references public.profiles(id) on delete restrict,
  organization text,
  name text not null,
  description text not null,
  category text not null,
  cover_url text,
  venue text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  capacity integer not null check (capacity > 0),
  registration_opens_at timestamptz not null,
  registration_closes_at timestamptz not null,
  eligibility text,
  eligibility_domain text,
  instructions text,
  contact_email text not null,
  visibility text not null default 'public' check (visibility in ('public','unlisted')),
  status text not null default 'draft' check (status in ('draft','published','cancelled','completed')),
  waitlist_enabled boolean not null default true,
  checkin_enabled boolean not null default true,
  checkin_opens_at timestamptz,
  checkin_closes_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_dates_valid check (ends_at > starts_at
    and registration_closes_at > registration_opens_at
    and registration_closes_at <= starts_at)
);
create index if not exists events_status_starts_idx on public.events(status, starts_at);
create index if not exists events_organizer_idx on public.events(organizer_id);

create table if not exists public.event_staff (
  id text primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'scanner' check (role in ('scanner','manager')),
  assigned_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);
create index if not exists event_staff_user_idx on public.event_staff(user_id);

create table if not exists public.registrations (
  id text primary key,
  reg_code text unique not null,
  event_id uuid not null references public.events(id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete restrict,
  student_name text not null,
  student_email text not null,
  status text not null default 'pending' check (status in ('pending','confirmed','waitlisted','cancelled')),
  seat_no integer check (seat_no is null or seat_no > 0),
  pass_version integer not null default 1,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancellation_reason text,
  waitlisted_at timestamptz,
  unique (event_id, student_id),
  unique (event_id, seat_no)
);
create index if not exists registrations_event_status_idx on public.registrations(event_id, status);
create index if not exists registrations_student_idx on public.registrations(student_id);
create index if not exists registrations_code_idx on public.registrations(reg_code);

create table if not exists public.reg_code_reservations (
  id text primary key,
  created_at timestamptz not null default now()
);

-- Physical seat claims: the PRIMARY KEY is the atomic capacity lock.
create table if not exists public.seat_reservations (
  id text primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  seat_no integer not null check (seat_no > 0),
  registration_id text not null references public.registrations(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (event_id, seat_no)
);

create table if not exists public.qr_passes (
  token_hash text primary key,
  registration_id text not null references public.registrations(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  version integer not null,
  status text not null default 'active' check (status in ('active','revoked')),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_reason text
);
create index if not exists qr_passes_registration_idx on public.qr_passes(registration_id, status);

-- One attendance row per registration, enforced by the PRIMARY KEY.
create table if not exists public.attendance (
  id text primary key,
  event_id uuid not null references public.events(id) on delete restrict,
  registration_id text not null unique references public.registrations(id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete restrict,
  student_name text not null,
  registration_code text not null,
  checked_in_at timestamptz not null default now(),
  scanner_id uuid references public.profiles(id) on delete set null,
  scanner_name text not null,
  device_label text,
  method text not null default 'qr' check (method in ('qr','manual')),
  correction_reason text,
  corrected_by text,
  corrected_at timestamptz
);
create index if not exists attendance_event_idx on public.attendance(event_id, checked_in_at);
create index if not exists attendance_student_idx on public.attendance(student_id);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  type text not null default 'system',
  event_id uuid references public.events(id) on delete set null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications(user_id, is_read, created_at desc);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text,
  action text not null,
  detail text,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text,
  action text not null,
  entity_type text not null,
  entity_id text,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  event_id uuid references public.events(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists audit_created_idx on public.audit_logs(created_at desc);

create table if not exists public.scan_logs (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events(id) on delete cascade,
  scanner_id uuid references public.profiles(id) on delete set null,
  outcome text not null,
  detail text,
  registration_id text,
  created_at timestamptz not null default now()
);
create index if not exists scan_logs_event_idx on public.scan_logs(event_id, created_at desc);

create table if not exists public.request_logs (
  id uuid primary key default gen_random_uuid(),
  bucket text not null,
  actor text not null,
  created_at timestamptz not null default now()
);
create index if not exists request_logs_bucket_idx on public.request_logs(bucket, created_at);

-- ---------------------------------------------------------------------------
-- Transaction-safe production functions (recommended over multi-statement API
-- sequences). The live demo uses primary-key seat claims instead because the
-- provisioning tooling cannot create functions.
-- ---------------------------------------------------------------------------
create or replace function public.reserve_seat(p_event_id uuid, p_registration_id text)
returns integer language plpgsql security definer set search_path = public as $$
declare v_capacity integer; v_seat integer;
begin
  select capacity into v_capacity from events where id = p_event_id for update;
  if v_capacity is null then raise exception 'event not found'; end if;
  select min(n) into v_seat from generate_series(1, v_capacity) n
    where not exists (select 1 from seat_reservations s where s.event_id = p_event_id and s.seat_no = n);
  if v_seat is null then return null; end if;
  insert into seat_reservations(id, event_id, seat_no, registration_id)
    values (p_event_id || ':' || v_seat, p_event_id, v_seat, p_registration_id);
  return v_seat;
end $$;

create or replace function public.check_in_once(p_registration_id text, p_scanner_id uuid, p_scanner_name text, p_device text)
returns table(outcome text, checked_in_at timestamptz) language plpgsql security definer set search_path = public as $$
declare v_existing timestamptz;
begin
  insert into attendance(id, event_id, registration_id, student_id, student_name, registration_code, scanner_id, scanner_name, device_label, method)
  select r.id, r.event_id, r.id, r.student_id, r.student_name, r.reg_code, p_scanner_id, p_scanner_name, p_device, 'qr'
    from registrations r where r.id = p_registration_id and r.status = 'confirmed'
  on conflict (id) do nothing;
  if found then
    select a.checked_in_at into v_existing from attendance a where a.id = p_registration_id;
    return query select 'ENTRY APPROVED'::text, v_existing;
  end if;
  select a.checked_in_at into v_existing from attendance a where a.id = p_registration_id;
  if v_existing is not null then return query select 'DUPLICATE ENTRY'::text, v_existing; end if;
  return query select 'INVALID PASS'::text, null::timestamptz;
end $$;

-- ---------------------------------------------------------------------------
-- Row level security. Writes are performed by serverless functions using the
-- service-role key; these policies protect any direct authenticated access.
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.app_secrets enable row level security;
alter table public.categories enable row level security;
alter table public.organizer_requests enable row level security;
alter table public.organizer_memberships enable row level security;
alter table public.events enable row level security;
alter table public.event_staff enable row level security;
alter table public.registrations enable row level security;
alter table public.reg_code_reservations enable row level security;
alter table public.seat_reservations enable row level security;
alter table public.qr_passes enable row level security;
alter table public.attendance enable row level security;
alter table public.notifications enable row level security;
alter table public.activity_logs enable row level security;
alter table public.audit_logs enable row level security;
alter table public.scan_logs enable row level security;
alter table public.request_logs enable row level security;

create policy profiles_select_self on public.profiles for select using (auth.uid() = id);
create policy categories_public on public.categories for select using (true);
create policy events_public on public.events for select using (
  (status = 'published' and visibility = 'public') or auth.uid() = organizer_id
  or exists (select 1 from public.event_staff s where s.event_id = id and s.user_id = auth.uid())
);
create policy registrations_select_self on public.registrations for select using (
  auth.uid() = student_id or exists (
    select 1 from public.events e where e.id = event_id and (
      e.organizer_id = auth.uid() or exists (select 1 from public.event_staff s where s.event_id = e.id and s.user_id = auth.uid())
    )
  )
);
create policy attendance_select_self on public.attendance for select using (auth.uid() = student_id);
create policy notifications_select_self on public.notifications for select using (auth.uid() = user_id);
create policy notifications_update_self on public.notifications for update using (auth.uid() = user_id);
create policy event_staff_select_self on public.event_staff for select using (auth.uid() = user_id);
create policy memberships_select_self on public.organizer_memberships for select using (auth.uid() = user_id);
create policy requests_select_self on public.organizer_requests for select using (auth.uid() = user_id);
-- No INSERT/UPDATE/DELETE policies: qr_passes, seat_reservations, audit_logs,
-- scan_logs and app_secrets are accessible only through the service-role API.
