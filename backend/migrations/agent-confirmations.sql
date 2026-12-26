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
