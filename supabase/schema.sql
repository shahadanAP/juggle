-- Juggle schema. Row-level security on every table. Server code uses the service-role key.
create table if not exists public.user_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.user_state enable row level security;
create policy "user_state: own row" on public.user_state for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table if not exists public.events (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  props jsonb,
  created_at timestamptz not null default now()
);
alter table public.events enable row level security;
create policy "events: insert own" on public.events for insert to authenticated
  with check ((select auth.uid()) = user_id);

create table if not exists public.usage_counters (
  user_id uuid references auth.users(id) on delete cascade,
  period text not null,
  kind text not null,
  count int not null default 0,
  primary key (user_id, period, kind)
);
alter table public.usage_counters enable row level security;
create policy "usage: read own" on public.usage_counters for select to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.access_tokens (
  token text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('ics', 'buddy', 'mcp')),
  display_name text,
  created_at timestamptz not null default now(),
  revoked boolean not null default false
);
alter table public.access_tokens enable row level security;
create policy "tokens: read own" on public.access_tokens for select to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.google_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  refresh_token text not null,
  calendar_id text,
  updated_at timestamptz not null default now()
);
alter table public.google_tokens enable row level security; -- no policies: server only

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tier text not null default 'free' check (tier in ('free', 'pro', 'licensed')),
  stripe_customer_id text,
  status text,
  updated_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
create policy "subs: read own" on public.subscriptions for select to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.notification_log (
  user_id uuid references auth.users(id) on delete cascade,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.notification_log enable row level security; -- no policies: server only

create table if not exists public.cohorts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  join_code text unique not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.cohorts enable row level security;
create policy "cohorts: owner reads" on public.cohorts for select to authenticated
  using ((select auth.uid()) = owner_id);

create table if not exists public.cohort_members (
  cohort_id uuid references public.cohorts(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  opted_in boolean not null default true,
  joined_at timestamptz not null default now(),
  primary key (cohort_id, user_id)
);
alter table public.cohort_members enable row level security;
create policy "members: read own" on public.cohort_members for select to authenticated
  using ((select auth.uid()) = user_id);

-- Shared AI answers for inputs that are the same for every student (course outlines, lecture
-- excerpts), so a class of 200 uploading one outline costs one AI read, not 200. Only the server
-- (service role) reads or writes it; no user id, no file. The app works the same without it.
create table if not exists public.ai_cache (
  key text primary key,     -- sha256 of endpoint + model + system prompt + JSON schema + input
  scope text not null,      -- 'syllabus' | 'lessons'
  model text not null,
  result jsonb not null,    -- the model's raw JSON answer
  created_at timestamptz not null default now()
);
alter table public.ai_cache enable row level security; -- no policies: server only
create index if not exists ai_cache_created_at_idx on public.ai_cache (created_at);
-- The code ignores rows older than 120 days; this keeps the table small:
-- delete from public.ai_cache where created_at < now() - interval '120 days';
