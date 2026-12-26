-- Fix PostgreSQL 2201B and read existing scheduler settings during the upgrade.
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
