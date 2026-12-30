-- Empty Supabase project only. Existing installations should use numbered upgrades.
begin;
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  title text not null,
  target_date date
);
alter table public.goals enable row level security;
revoke all on public.goals from public, anon, authenticated;
grant select,insert,update,delete on public.goals to service_role;
create index on public.goals(user_id,created_at desc);

create table public.commitments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  title text not null,
  hours_per_week numeric,
  type text,
  intensity text,
  time_slot text,
  flexible boolean default true,
  status text default 'active',
  goal_id uuid references public.goals(id) on delete set null
);
alter table public.commitments enable row level security;
revoke all on public.commitments from public, anon, authenticated;
grant select,insert,update,delete on public.commitments to service_role;
create index on public.commitments(user_id,created_at desc);

create table public.analysis_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  burnout_risk text,
  main_insight text,
  projected_total numeric
);
alter table public.analysis_logs enable row level security;
revoke all on public.analysis_logs from public, anon, authenticated;
grant select,insert,update,delete on public.analysis_logs to service_role;
create index on public.analysis_logs(user_id,created_at desc);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  role text not null,
  content text not null
);
alter table public.chat_messages enable row level security;
revoke all on public.chat_messages from public, anon, authenticated;
grant select,insert,update,delete on public.chat_messages to service_role;
create index on public.chat_messages(user_id,created_at desc);

create table public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  type text,
  amount numeric,
  category text,
  note text,
  entry_date date default current_date
);
alter table public.finance_entries enable row level security;
revoke all on public.finance_entries from public, anon, authenticated;
grant select,insert,update,delete on public.finance_entries to service_role;
create index on public.finance_entries(user_id,created_at desc);

create table public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  subject text,
  duration_minutes numeric,
  quality text,
  notes text,
  session_date date default current_date
);
alter table public.study_sessions enable row level security;
revoke all on public.study_sessions from public, anon, authenticated;
grant select,insert,update,delete on public.study_sessions to service_role;
create index on public.study_sessions(user_id,created_at desc);

create table public.home_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  title text,
  room text,
  priority text default 'medium',
  status text default 'pending'
);
alter table public.home_tasks enable row level security;
revoke all on public.home_tasks from public, anon, authenticated;
grant select,insert,update,delete on public.home_tasks to service_role;
create index on public.home_tasks(user_id,created_at desc);

create table public.relationships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  person_name text,
  relation_type text,
  contact_frequency_days integer,
  notes text,
  last_contact date default current_date
);
alter table public.relationships enable row level security;
revoke all on public.relationships from public, anon, authenticated;
grant select,insert,update,delete on public.relationships to service_role;
create index on public.relationships(user_id,created_at desc);

create table public.wellness_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  mood numeric,
  energy numeric,
  sleep_hours numeric,
  exercise_minutes numeric,
  note text,
  log_date date default current_date
);
alter table public.wellness_logs enable row level security;
revoke all on public.wellness_logs from public, anon, authenticated;
grant select,insert,update,delete on public.wellness_logs to service_role;
create index on public.wellness_logs(user_id,created_at desc);

commit;

-- Baseline: tasks
create table if not exists public.personal_tasks (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  notes text not null default '' check (length(notes) <= 4000),
  due_date date,
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists personal_tasks_user_created on public.personal_tasks(user_id, created_at desc);
alter table public.personal_tasks enable row level security;
revoke all on public.personal_tasks from anon, authenticated;
grant all on public.personal_tasks to service_role;


-- Baseline: calendar
-- Run once in the Supabase SQL editor. Tokens are encrypted by the backend.
create table if not exists public.calendar_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload text not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.calendar_oauth_states (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  binder text,
  expires_at timestamptz not null
);
alter table public.calendar_connections enable row level security;
alter table public.calendar_oauth_states enable row level security;
revoke all on public.calendar_connections from anon, authenticated;
revoke all on public.calendar_oauth_states from anon, authenticated;
grant all on public.calendar_connections to service_role;
grant all on public.calendar_oauth_states to service_role;
-- Only backend service_role accesses these tables; do not add browser read policies.


-- Baseline: companion-devices
create table if not exists public.companion_devices (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token_hash text not null unique
);
alter table public.companion_devices enable row level security;
revoke all on public.companion_devices from anon, authenticated;
grant select, insert, update, delete on public.companion_devices to service_role;


-- Baseline: screen-requests
begin;
create extension if not exists pg_cron with schema pg_catalog;

create table if not exists public.screen_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  id uuid not null unique default gen_random_uuid(),
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  image text check (octet_length(image) <= 360000)
);

alter table public.screen_requests enable row level security;
revoke all on public.screen_requests from anon, authenticated;
grant select, insert, update, delete on public.screen_requests to service_role;

select cron.unschedule(jobid) from cron.job where jobname = 'aql-expire-screen-requests' and username = current_user;
select cron.schedule(
  'locken-expire-screen-requests',
  '* * * * *',
  'delete from public.screen_requests where expires_at <= now();'
);
commit;


-- Baseline: telegram
-- Run once in Supabase SQL Editor. Only the backend service_role may access these tables.
create table if not exists public.telegram_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  chat_id text not null unique,
  telegram_user_id text not null,
  display_name text not null default '',
  username text not null default '',
  time_zone text not null default 'Asia/Riyadh',
  updated_at timestamptz not null default now()
);
create table if not exists public.telegram_link_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  chat_id text,
  telegram_user_id text,
  display_name text,
  username text,
  time_zone text not null default 'Asia/Riyadh'
);
create table if not exists public.telegram_updates (
  update_id bigint primary key,
  received_at timestamptz not null default now()
);
alter table public.telegram_connections enable row level security;
alter table public.telegram_link_requests enable row level security;
alter table public.telegram_updates enable row level security;
revoke all on public.telegram_connections, public.telegram_link_requests, public.telegram_updates from anon, authenticated;
grant all on public.telegram_connections, public.telegram_link_requests, public.telegram_updates to service_role;

create or replace function public.confirm_telegram_link(p_user uuid, p_token_hash text)
returns void language plpgsql security definer set search_path = '' as $$
declare ticket public.telegram_link_requests%rowtype;
begin
  select * into ticket from public.telegram_link_requests
    where user_id = p_user and token_hash = p_token_hash for update;
  if not found or ticket.expires_at <= now() or ticket.chat_id is null then
    raise exception 'Link expired or not claimed';
  end if;
  insert into public.telegram_connections(user_id, chat_id, telegram_user_id, display_name, username, time_zone)
    values(ticket.user_id, ticket.chat_id, ticket.telegram_user_id, coalesce(ticket.display_name,''), coalesce(ticket.username,''), ticket.time_zone)
    on conflict(user_id) do update set chat_id=excluded.chat_id, telegram_user_id=excluded.telegram_user_id,
      display_name=excluded.display_name, username=excluded.username, time_zone=excluded.time_zone, updated_at=now();
  delete from public.telegram_link_requests where user_id = p_user;
end $$;
revoke all on function public.confirm_telegram_link(uuid,text) from public, anon, authenticated;
grant execute on function public.confirm_telegram_link(uuid,text) to service_role;


-- Baseline: telegram-reminders
-- Run after telegram.sql as the project owner in Supabase SQL Editor.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

alter table public.telegram_connections
  add column if not exists reminders_enabled boolean not null default false,
  add column if not exists reminders_tasks boolean not null default true,
  add column if not exists reminders_calendar boolean not null default true,
  add column if not exists reminder_lead integer not null default 10 check (reminder_lead in (0,5,10,15,30,60)),
  add column if not exists reminder_task_time text not null default '09:00' check (reminder_task_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add column if not exists reminder_chat_id text,
  add column if not exists reminders_updated_at timestamptz not null default now(),
  add column if not exists reminders_checked_at timestamptz,
  add column if not exists reminders_error text;

create table if not exists public.telegram_reminder_deliveries (
  user_id uuid not null references auth.users(id) on delete cascade,
  occurrence_key text not null,
  chat_id text not null,
  title text not null,
  kind text not null check (kind in ('task','event')),
  event_at timestamptz not null,
  status text not null default 'sending' check (status in ('sending','delivered','failed','uncertain','cancelled')),
  attempts integer not null default 1,
  retry_at timestamptz,
  message_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(user_id, occurrence_key)
);
create index if not exists telegram_reminder_history on public.telegram_reminder_deliveries(user_id,created_at desc);
create table if not exists public.telegram_reminder_runner (
  name text primary key,
  token text not null,
  lease_until timestamptz not null,
  last_started_at timestamptz not null default now()
);
alter table public.telegram_reminder_deliveries enable row level security;
alter table public.telegram_reminder_runner enable row level security;
revoke all on public.telegram_reminder_deliveries, public.telegram_reminder_runner from anon, authenticated;
grant all on public.telegram_reminder_deliveries, public.telegram_reminder_runner to service_role;

create or replace function public.claim_telegram_reminder_run(p_token text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare claimed text;
begin
  insert into public.telegram_reminder_runner(name,token,lease_until,last_started_at)
    values('main',p_token,now()+interval '4 minutes',now())
    on conflict(name) do update set token=excluded.token,lease_until=excluded.lease_until,last_started_at=now()
      where public.telegram_reminder_runner.lease_until < now()
    returning token into claimed;
  return claimed is not null;
end $$;
revoke all on function public.claim_telegram_reminder_run(text) from public, anon, authenticated;
grant execute on function public.claim_telegram_reminder_run(text) to service_role;

create or replace function public.invoke_telegram_reminders()
returns bigint language plpgsql security definer set search_path = '' as $$
declare endpoint text; bearer text; request_id bigint;
begin
  select decrypted_secret into endpoint from vault.decrypted_secrets where name in ('locken_telegram_reminder_url', 'aql_telegram_reminder_url')
    order by (name='locken_telegram_reminder_url') desc limit 1;
  select decrypted_secret into bearer from vault.decrypted_secrets where name in ('locken_telegram_reminder_secret', 'aql_telegram_reminder_secret')
    order by (name='locken_telegram_reminder_secret') desc limit 1;
  if endpoint is null or bearer is null then raise exception 'Telegram reminder runner not configured'; end if;
  select net.http_post(url:=endpoint,headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||bearer),body:='{}'::jsonb,timeout_milliseconds:=120000) into request_id;
  return request_id;
end $$;
revoke all on function public.invoke_telegram_reminders() from public, anon, authenticated;
grant execute on function public.invoke_telegram_reminders() to service_role;

-- Called by the backend with its own fixed URL and secret, never with browser-supplied credentials.
create or replace function public.install_telegram_reminder_cron(p_url text,p_secret text)
returns void language plpgsql security definer set search_path = '' as $$
declare secret_id uuid;
begin
  if p_url is null or p_secret is null or p_url !~ '^https://[^[:space:]]+/api/telegram/reminders/run$' or length(p_secret) not between 32 and 256 or p_secret !~ '^[a-zA-Z0-9_-]+$' then raise exception 'Invalid scheduler configuration'; end if;
  perform pg_advisory_xact_lock(73170412);
  select id into secret_id from vault.secrets where name='locken_telegram_reminder_url' limit 1;
  if secret_id is null then perform vault.create_secret(p_url,'locken_telegram_reminder_url');
  else perform vault.update_secret(secret_id,p_url,'locken_telegram_reminder_url'); end if;
  select id into secret_id from vault.secrets where name='locken_telegram_reminder_secret' limit 1;
  if secret_id is null then perform vault.create_secret(p_secret,'locken_telegram_reminder_secret');
  else perform vault.update_secret(secret_id,p_secret,'locken_telegram_reminder_secret'); end if;
  perform cron.unschedule(jobid) from cron.job where jobname='aql-telegram-reminders' and username=current_user;
  perform cron.schedule('locken-telegram-reminders','* * * * *','select public.invoke_telegram_reminders();');
end $$;
revoke all on function public.install_telegram_reminder_cron(text,text) from public, anon, authenticated;
grant execute on function public.install_telegram_reminder_cron(text,text) to service_role;

-- Make new RPC signatures visible immediately to PostgREST after the transaction commits.
notify pgrst, 'reload schema';


-- Baseline: agent-confirmations
begin;

create table if not exists public.agent_confirmations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tool text not null,
  args jsonb not null check (jsonb_typeof(args) = 'object'),
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  status text not null default 'pending'
    check (status in ('pending', 'executing', 'completed', 'uncertain', 'failed')),
  result text
);

alter table public.agent_confirmations enable row level security;
revoke all on public.agent_confirmations from public, anon, authenticated;
grant select, insert, update, delete on public.agent_confirmations to service_role;
create index if not exists agent_confirmations_expiry on public.agent_confirmations(expires_at);

-- One concurrent confirmation can reserve the write, using the database clock.
create or replace function public.claim_agent_confirmation(action_id uuid, owner_id uuid)
returns setof public.agent_confirmations language sql security invoker set search_path = '' as $$
  update public.agent_confirmations
     set status = 'executing'
   where id = action_id and user_id = owner_id and status = 'pending'
     and expires_at > clock_timestamp()
  returning *;
$$;
revoke all on function public.claim_agent_confirmation(uuid, uuid) from public, anon, authenticated;
grant execute on function public.claim_agent_confirmation(uuid, uuid) to service_role;

create extension if not exists pg_cron with schema pg_catalog;
select cron.unschedule(jobid) from cron.job where jobname = 'aql-clean-agent-confirmations' and username = current_user;
select cron.schedule('locken-clean-agent-confirmations', '15 * * * *',
  $$delete from public.agent_confirmations where expires_at < now() - interval '1 day'$$);
commit;


-- Baseline: signup-protection
-- Fresh projects: bind public.locken_before_user_created in Auth Hooks after setup.
-- Existing production retains public.aql_before_user_created. See migrations/README.md.
begin;

create schema if not exists locken_auth_private;
revoke all on schema locken_auth_private from public, anon, authenticated;
grant usage on schema locken_auth_private to supabase_auth_admin;

create table if not exists locken_auth_private.blocked_signup_domains (
  domain text primary key check (domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$')
);
revoke all on locken_auth_private.blocked_signup_domains from public, anon, authenticated;
grant select on locken_auth_private.blocked_signup_domains to supabase_auth_admin;
alter table locken_auth_private.blocked_signup_domains enable row level security;

drop policy if exists auth_admin_read_blocked_signup_domains on locken_auth_private.blocked_signup_domains;
create policy auth_admin_read_blocked_signup_domains
  on locken_auth_private.blocked_signup_domains
  for select
  to supabase_auth_admin
  using (true);

insert into locken_auth_private.blocked_signup_domains (domain)
values ('mailinator.com'), ('yopmail.com'), ('guerrillamail.com'), ('temp-mail.org'), ('10minutemail.com')
on conflict do nothing;

-- A previous hook may still be selected in Auth. Keep it running while
-- copying custom blocked domains, then select the new hook in the dashboard.
do $upgrade$
begin
  if to_regclass('aql_auth_private.blocked_signup_domains') is not null then
    insert into locken_auth_private.blocked_signup_domains(domain)
      select domain from aql_auth_private.blocked_signup_domains
      on conflict do nothing;
  end if;
end;
$upgrade$;

create or replace function public.locken_before_user_created(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  new_user jsonb := event -> 'user';
  signup_provider text := new_user -> 'app_metadata' ->> 'provider';
  signup_email text := lower(btrim(new_user ->> 'email'));
  raw_name jsonb := new_user -> 'user_metadata' -> 'full_name';
  display_name text := regexp_replace(new_user -> 'user_metadata' ->> 'full_name', '^[[:space:]]+|[[:space:]]+$', '', 'g');
  email_domain text := split_part(signup_email, '@', -1);
begin
  if signup_email is null or signup_email = '' then
    return '{}'::jsonb;
  end if;

  if exists (
    select 1 from locken_auth_private.blocked_signup_domains as blocked
    where email_domain = blocked.domain or email_domain like '%.' || blocked.domain
  ) then
    return jsonb_build_object('error', jsonb_build_object('http_code', 400, 'message', 'LOCKEN_SIGNUP_DISPOSABLE_EMAIL'));
  end if;

  if coalesce(signup_provider, 'email') = 'email' and (
    jsonb_typeof(raw_name) is distinct from 'string'
    or char_length(display_name) not between 2 and 80
    or (new_user -> 'user_metadata' ->> 'full_name') ~ '[[:cntrl:]]'
    or regexp_replace(display_name, '[[:space:][:digit:][:punct:]٠-٩۰-۹]', '', 'g') !~ '[[:alpha:]]'
  ) then
    return jsonb_build_object('error', jsonb_build_object('http_code', 400, 'message', 'LOCKEN_SIGNUP_NAME_INVALID'));
  end if;

  return '{}'::jsonb;
end;
$$;

revoke execute on function public.locken_before_user_created(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.locken_before_user_created(jsonb) to supabase_auth_admin;

commit;
