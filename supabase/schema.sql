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

-- ---------- Cost pass (Nov 30 2026): nightly email job and lookups. Safe to run again. ----------
-- The app keeps working before this is applied: the nightly job falls back to its old full read.

-- What the nightly job remembers per student between runs (last night's week loads). Kept out of
-- user_state so the job never rewrites a student's whole plan, or bumps its updated_at, to store it.
create table if not exists public.nightly_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  prev_weeks jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.nightly_state enable row level security; -- no policies: server only

-- One row per nightly run (UTC day): where the next cron tick carries on, and a lease so two ticks
-- never work on the same run at once.
create table if not exists public.nightly_runs (
  day date primary key,
  after_id uuid,                                  -- last student finished; the next tick starts after it
  done boolean not null default false,
  lease_until timestamptz,                        -- a tick holds the run until then (null = free)
  started_at timestamptz not null default now()   -- "today" for every student is taken at this moment
);
alter table public.nightly_runs enable row level security; -- no policies: server only

-- Students with email on, in id order (how the job pages), so it never reads anyone else's plan.
-- On a big table, run this one alone as `create index concurrently` so saves aren't blocked.
create index if not exists user_state_email_on_idx on public.user_state (user_id)
  where (state #>> '{input,profile,notifications,email}') = 'true';

-- One page of students with email on: only their planner input and last week loads (not the
-- schedule or the rebalance undo copy). Service role only; the browser roles can't call it.
create or replace function public.nightly_email_users(after_id uuid, page_size int)
returns table (user_id uuid, input jsonb, prev_weeks jsonb, updated_at timestamptz)
language sql
stable
set search_path = ''
as $$
  select s.user_id, s.state -> 'input', coalesce(n.prev_weeks, s.state -> 'prevWeeks'), s.updated_at
  from public.user_state s
  left join public.nightly_state n on n.user_id = s.user_id
  where (s.state #>> '{input,profile,notifications,email}') = 'true'
    and s.user_id > coalesce(after_id, '00000000-0000-0000-0000-000000000000'::uuid)
  order by s.user_id
  limit greatest(1, least(coalesce(page_size, 100), 1000));
$$;
revoke all on function public.nightly_email_users(uuid, int) from public, anon, authenticated;
grant execute on function public.nightly_email_users(uuid, int) to service_role;

-- Lookups that were full-table scans: rotating or revoking a student's links (and the cascade when
-- an account is deleted), and finding a subscription from a Stripe webhook.
create index if not exists access_tokens_user_id_idx on public.access_tokens (user_id);
create index if not exists subscriptions_customer_idx on public.subscriptions (stripe_customer_id)
  where stripe_customer_id is not null;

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
