-- Does not replace the existing public.aql_before_user_created Auth hook.
begin;
create table if not exists public.daily_usage (
 user_id uuid not null references auth.users(id) on delete cascade,
 day_utc date not null, requests integer not null check (requests > 0),
 primary key(user_id,day_utc)
);
alter table public.daily_usage enable row level security;
revoke all on public.daily_usage from public,anon,authenticated;
create or replace function public.reserve_locken_request(account uuid, ceiling integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
 if ceiling is null or ceiling < 1 then return false; end if;
 insert into public.daily_usage as u values(account,(now() at time zone 'utc')::date,1)
 on conflict(user_id,day_utc) do update set requests=u.requests+1 where u.requests<ceiling;
 return found;
end;
$$;
revoke all on function public.reserve_locken_request(uuid,integer) from public,anon,authenticated;
grant execute on function public.reserve_locken_request(uuid,integer) to service_role;
create table if not exists public.research_jobs (
 user_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null, created_at timestamptz not null, metadata jsonb not null, report text,
 primary key(user_id,id)
);
create index if not exists research_owner_date on public.research_jobs(user_id,created_at desc);
alter table public.research_jobs enable row level security;
revoke all on public.research_jobs from public,anon,authenticated;
grant select,insert,update on public.daily_usage,public.research_jobs to service_role;
commit;
