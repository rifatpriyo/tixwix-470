-- F16: the notices of the inbox, by email as well. The note for the owner is
-- docs/email-notices.md. It only adds. scripts/post-purchase-worker.mjs sends.
begin;

-- One row per notice, so a notice can never be two emails.
create table private.notice_emails (
  job_id uuid primary key references private.notification_jobs(id) on delete cascade,
  state text not null default 'queued' check (state in ('queued', 'sending', 'sent', 'skipped', 'failed')),
  -- How often a worker took it to send it.
  attempts integer not null default 0,
  run_at timestamptz not null default clock_timestamp(),
  claimed_at timestamptz,
  completed_at timestamptz,
  -- Why it was skipped, or what went wrong last. Never an address.
  error_code text
);
create index notice_emails_queue on private.notice_emails(run_at, job_id) where state = 'queued';
create index notice_emails_claimed on private.notice_emails(claimed_at);
revoke all on private.notice_emails from public, anon, authenticated, service_role;

-- A notice that was dropped never reaches the inbox, so it never gets here.
create function private.queue_notice_email() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into private.notice_emails(job_id) values (new.job_id) on conflict (job_id) do nothing;
  return null;
end;
$$;
create trigger queue_notice_email after insert on private.notification_inbox
  for each row execute function private.queue_notice_email();

-- Why this notice must not be sent. Null when it may be.
create function private.email_refusal(j private.notification_jobs, p_now timestamptz) returns text
language plpgsql stable set search_path = '' as $$
declare
  u record;
  arrived timestamptz;
begin
  select lower(email) as address, email_confirmed_at into u from auth.users where id = j.recipient;
  if u.address is null or u.email_confirmed_at is null then return 'UNCONFIRMED'; end if;
  -- Made-up accounts: those of the seeds, and names that no mail server can have.
  if u.address like 'tixwix-demo-%'
    or u.address ~ '[@.](example\.(com|org|net)|example|test|invalid|localhost)$' then
    return 'MADE_UP';
  end if;
  select delivered_at into arrived from private.notification_inbox where job_id = j.id;
  -- Its age counts from when it was due, because the worker may have been off for
  -- days. A reminder is due before the booking when that is made late, so for a
  -- reminder only the inbox counts.
  if j.kind <> 'reminder' then arrived := least(arrived, j.run_at); end if;
  if arrived < p_now - interval '24 hours' then return 'TOO_OLD'; end if;
  if not private.notice_is_current(j, p_now) then return 'NOT_CURRENT'; end if;
  return null;
end;
$$;

-- Gives a worker the next emails and marks them as being sent.
create function private.claim_notice_emails(p_limit integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  candidate record;
  j private.notification_jobs;
  stamp timestamptz;
  refusal text;
  room integer;
  claimed jsonb := '[]';
begin
  -- Otherwise two workers could each count 399 and send one more.
  perform pg_advisory_xact_lock(hashtextextended('private.claim_notice_emails', 0));
  stamp := clock_timestamp();
  -- It may have arrived, so it is not sent again.
  update private.notice_emails set state = 'failed', completed_at = stamp, error_code = 'WORKER_STOPPED'
  where state = 'sending' and claimed_at < stamp - interval '15 minutes';

  -- Gmail allows 500 a day. An email that was tried more than once counts with all
  -- its attempts, also those from before: rather too few than too many.
  select least(p_limit, 50, 400 - coalesce(sum(attempts), 0)) into room
  from private.notice_emails where claimed_at > stamp - interval '24 hours';

  if room > 0 then
    for candidate in
      select job_id from private.notice_emails where state = 'queued' and run_at <= stamp
      order by run_at, job_id for update skip locked
    loop
      select * into j from private.notification_jobs where id = candidate.job_id;
      refusal := private.email_refusal(j, stamp);
      if refusal is not null then
        update private.notice_emails set state = 'skipped', completed_at = stamp, error_code = refusal
        where job_id = j.id;
        continue;
      end if;
      update private.notice_emails set state = 'sending', attempts = attempts + 1, claimed_at = stamp
      where job_id = j.id;
      claimed := claimed || jsonb_build_object('id', j.id, 'title', j.title, 'message', j.message,
        'to', (select email from auth.users where id = j.recipient),
        -- The name the ticket was sold under, as in the inbox.
        'event_title', coalesce((select b.confirmed_event_title from public.bookings b where b.id = coalesce(j.booking_id, (
            select it.booking_id from public.tickets t join public.booking_items it on it.id = t.item_id
            where t.id = coalesce(j.ticket_id,
              (select x.ticket_id from private.ticket_transfers x where x.id = j.transfer_id))
          ))), (select e.title from public.events e where e.id = j.event_id)));
      exit when jsonb_array_length(claimed) >= room;
    end loop;
  end if;
  return claimed;
end;
$$;

-- Records how sending ended: without an error code the server took the email.
-- Answers with the new state, or null when this email was not being sent.
create function private.finish_notice_email(p_id uuid, p_error text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  waits constant interval[] := array['1 minute', '5 minutes', '30 minutes', '120 minutes'];
  stamp timestamptz := clock_timestamp();
  outcome text;
begin
  update private.notice_emails m set
    state = case when p_error is null then 'sent' when m.attempts > cardinality(waits) then 'failed' else 'queued' end,
    run_at = case when p_error is null then m.run_at else coalesce(stamp + waits[m.attempts], m.run_at) end,
    completed_at = case when p_error is null or m.attempts > cardinality(waits) then stamp end,
    -- Only a code: a server's full answer can hold the address.
    error_code = left(regexp_replace(p_error, '[^A-Za-z0-9_]', '', 'g'), 40)
  where m.job_id = p_id and m.state = 'sending'
  returning m.state into outcome;
  return outcome;
end;
$$;

create function private.notice_email_failures(p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(to_jsonb(f) order by f.completed_at desc, f.id)
    from (select m.job_id as id, j.kind, m.attempts, m.completed_at, m.error_code
      from private.notice_emails m join private.notification_jobs j on j.id = m.job_id
      where m.state = 'failed' order by m.completed_at desc, m.job_id
      limit 26 offset (greatest(1, least(p_page, 1000)) - 1) * 25) f), '[]'::jsonb);
end;
$$;

-- ---- Who may call what ----

create function public.claim_notice_emails(p_limit integer) returns jsonb
language sql security invoker set search_path = '' as $$ select private.claim_notice_emails(p_limit) $$;
create function public.finish_notice_email(p_id uuid, p_error text) returns text
language sql security invoker set search_path = '' as $$ select private.finish_notice_email(p_id, p_error) $$;
create function public.notice_email_failures(p_page integer) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.notice_email_failures(p_page) $$;
-- The site asks this to know whether the database has emails at all.
create function public.notice_emails_ready() returns boolean
language sql immutable security invoker set search_path = '' as $$ select true $$;

-- A new function can be called by everybody until this.
revoke all on function
  private.queue_notice_email(), private.email_refusal(private.notification_jobs, timestamptz),
  private.claim_notice_emails(integer), public.claim_notice_emails(integer),
  private.finish_notice_email(uuid, text), public.finish_notice_email(uuid, text),
  private.notice_email_failures(integer), public.notice_email_failures(integer),
  public.notice_emails_ready()
from public, anon, authenticated, service_role;
grant execute on function
  private.claim_notice_emails(integer), public.claim_notice_emails(integer),
  private.finish_notice_email(uuid, text), public.finish_notice_email(uuid, text)
to service_role;
grant execute on function
  private.notice_email_failures(integer), public.notice_email_failures(integer), public.notice_emails_ready()
to authenticated;

commit;
