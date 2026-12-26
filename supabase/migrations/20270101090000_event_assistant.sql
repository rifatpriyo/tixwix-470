-- F27: what a host tells the assistant about an event, and how often people may
-- ask it. The note for the owner is docs/assistant.md. It only adds.
begin;

create table private.event_knowledge (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  kind text not null check (kind in ('faq', 'guideline', 'rule')),
  title text not null check (length(title) between 1 and 120),
  body text not null check (length(body) between 1 and 1500),
  published boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
create index event_knowledge_event on private.event_knowledge(event_id);

-- Who asked and when, for the limits. What was asked is not kept.
create table private.assistant_questions (
  id bigint primary key generated always as identity,
  account_id uuid not null references auth.users(id) on delete cascade,
  asked_at timestamptz not null
);
create index assistant_questions_account on private.assistant_questions(account_id, asked_at);
create index assistant_questions_time on private.assistant_questions(asked_at);
revoke all on private.event_knowledge, private.assistant_questions from public, anon, authenticated, service_role;

create function private.knowledge_document(k private.event_knowledge) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', k.id, 'kind', k.kind, 'title', k.title, 'body', k.body,
    'published', k.published, 'updated_at', k.updated_at)
$$;

-- ---- For the host of the event ----

create function private.event_knowledge(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  e public.events := private.owned_operational_event(p_event);
begin
  return coalesce((select jsonb_agg(private.knowledge_document(k) order by k.created_at, k.id)
    from private.event_knowledge k where k.event_id = e.id), '[]'::jsonb);
end;
$$;

-- Without an id it adds an entry.
create function private.save_knowledge(p_event uuid, p_id uuid, p_kind text, p_title text, p_body text, p_published boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  e public.events := private.owned_operational_event(p_event);
  heading text := btrim(coalesce(p_title, ''), E' \t\r\n');
  words text := btrim(coalesce(p_body, ''), E' \t\r\n');
  k private.event_knowledge;
begin
  if p_kind is null or p_kind not in ('faq', 'guideline', 'rule') or p_published is null
    or length(heading) not between 1 and 120 or length(words) not between 1 and 1500 then
    raise exception 'Choose a kind, and write a title and a text that is not too long.' using errcode = '22023';
  end if;
  if p_id is not null then
    update private.event_knowledge set kind = p_kind, title = heading, body = words, published = p_published,
      updated_at = clock_timestamp()
    where id = p_id and event_id = e.id returning * into k;
    if not found then raise exception 'Entry unavailable.' using errcode = 'P0002'; end if;
    return private.knowledge_document(k);
  end if;
  -- Two new entries at once are counted one after the other.
  perform 1 from public.events where id = e.id for update;
  if (select count(*) from private.event_knowledge x where x.event_id = e.id) >= 40 then
    raise exception 'An event can have 40 entries. Delete one first.' using errcode = 'PT409';
  end if;
  insert into private.event_knowledge(event_id, kind, title, body, published)
  values (e.id, p_kind, heading, words, p_published) returning * into k;
  return private.knowledge_document(k);
end;
$$;

create function private.delete_knowledge(p_event uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e public.events := private.owned_operational_event(p_event);
begin
  delete from private.event_knowledge where id = p_id and event_id = e.id;
  if not found then raise exception 'Entry unavailable.' using errcode = 'P0002'; end if;
  return jsonb_build_object('id', p_id);
end;
$$;

-- ---- For a question ----

-- At most 8 published entries of one event, those that share a word with the
-- question first. When fewer than 3 do, others fill up: a question in Bangla has
-- no word in common with an entry in English.
create function private.best_knowledge(p_event uuid, p_question text) returns jsonb
language sql stable set search_path = '' as $$
  with asked as (
    select regexp_replace(plainto_tsquery('english', p_question)::text, ' (&|<->|<\d+>) ', ' | ', 'g')::tsquery as words
  ), entries as (
    select k.*, setweight(to_tsvector('english', k.title), 'A') || to_tsvector('english', k.body) as said
    from private.event_knowledge k where k.event_id = p_event and k.published
  ), found as (
    select x.*, x.said @@ a.words as fits, ts_rank(x.said, a.words) as place,
      count(*) filter (where x.said @@ a.words) over () as fitting
    from entries x cross join asked a
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', best.kind, 'title', best.title, 'body', best.body)
    order by best.fits desc, best.place desc, best.updated_at desc, best.id), '[]'::jsonb)
  from (select * from found f where f.fits or f.fitting < 3
    order by f.fits desc, f.place desc, f.updated_at desc, f.id limit 8) best
$$;

-- What can be bought now in each session that is still to come.
create function private.free_places(p_event uuid, p_now timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('session_id', s.id, 'category_id', c.id, 'free', case
      when private.sale_state(c, p_now) <> 'open' then 0
      when c.inventory_kind = 'general_admission' then private.ga_remaining(s.id, c.id, p_now)
      else (select count(*) from public.event_seats st where st.category_id = c.id and not st.blocked
        and st.id not in (select t from private.taken_seats(s.id, p_now) t)) end)), '[]'::jsonb)
  from public.event_sessions s join public.event_ticket_categories c on c.event_id = s.event_id
  where s.event_id = p_event and s.canceled_at is null and s.starts_at > p_now
$$;

-- Counts a question of the caller, or refuses it, and answers with what the
-- database knows about it. The site asks this before it asks the model.
create function private.ask_assistant(p_event uuid, p_question text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e public.events;
  stamp timestamptz;
begin
  if auth.uid() is null then raise exception 'Sign in to ask.' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_question, ''))) not between 1 and 500 then
    raise exception 'Ask a question of at most 500 characters.' using errcode = '22023';
  end if;
  select * into e from public.events where id = p_event;
  if not found or e.status <> 'published' or not private.may_see_event(e) then
    raise exception 'Event unavailable.' using errcode = 'P0002';
  end if;
  -- One question is counted after the other, for the whole site.
  perform pg_advisory_xact_lock(hashtextextended('private.assistant_questions', 0));
  stamp := clock_timestamp();
  delete from private.assistant_questions where asked_at <= stamp - interval '24 hours';
  if (select count(*) from private.assistant_questions q
    where q.account_id = auth.uid() and q.asked_at > stamp - interval '1 minute') >= 5 then
    raise exception 'You asked 5 questions within a minute. Wait a moment and ask again.' using errcode = 'PT429';
  elsif (select count(*) from private.assistant_questions q where q.account_id = auth.uid()) >= 30 then
    raise exception 'You asked 30 questions in the last 24 hours. Ask again tomorrow.' using errcode = 'PT429';
  elsif (select count(*) from private.assistant_questions) >= 500 then
    raise exception 'The assistant has answered enough for today. Ask again tomorrow.' using errcode = 'PT429';
  end if;
  insert into private.assistant_questions(account_id, asked_at) values (auth.uid(), stamp);
  return jsonb_build_object('refund_policy', private.current_refund_policy(e.id),
    'free', private.free_places(e.id, stamp), 'entries', private.best_knowledge(e.id, p_question));
end;
$$;

-- ---- Who may call what ----

create function public.event_knowledge(p_event uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.event_knowledge(p_event) $$;
create function public.save_knowledge(p_event uuid, p_id uuid, p_kind text, p_title text, p_body text, p_published boolean)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.save_knowledge(p_event, p_id, p_kind, p_title, p_body, p_published) $$;
create function public.delete_knowledge(p_event uuid, p_id uuid) returns jsonb
language sql security invoker set search_path = '' as $$ select private.delete_knowledge(p_event, p_id) $$;
create function public.ask_assistant(p_event uuid, p_question text) returns jsonb
language sql security invoker set search_path = '' as $$ select private.ask_assistant(p_event, p_question) $$;

-- A new function can be called by everybody until this.
revoke all on function
  private.knowledge_document(private.event_knowledge), private.best_knowledge(uuid, text),
  private.free_places(uuid, timestamptz),
  private.event_knowledge(uuid), public.event_knowledge(uuid),
  private.save_knowledge(uuid, uuid, text, text, text, boolean), public.save_knowledge(uuid, uuid, text, text, text, boolean),
  private.delete_knowledge(uuid, uuid), public.delete_knowledge(uuid, uuid),
  private.ask_assistant(uuid, text), public.ask_assistant(uuid, text)
from public, anon, authenticated, service_role;
grant execute on function
  private.event_knowledge(uuid), public.event_knowledge(uuid),
  private.save_knowledge(uuid, uuid, text, text, text, boolean), public.save_knowledge(uuid, uuid, text, text, text, boolean),
  private.delete_knowledge(uuid, uuid), public.delete_knowledge(uuid, uuid),
  private.ask_assistant(uuid, text), public.ask_assistant(uuid, text)
to authenticated;

commit;
