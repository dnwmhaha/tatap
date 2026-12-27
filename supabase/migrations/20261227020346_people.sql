-- taTap people-to-people schema.
--
-- Access model:
--   * Clients may only SELECT, and RLS limits what they see.
--   * Every client write goes through a SECURITY DEFINER function below, which
--     checks auth.uid() itself. There are no INSERT/UPDATE/DELETE grants.
--   * push_tokens is never readable by clients. Only the send-tap Edge Function
--     reads it, through claim_tap_push(), as service_role.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  created_at timestamptz not null default now()
);

create table public.connections (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (requester <> addressee)
);
-- One row per pair of people, whichever of them asked.
create unique index connections_pair on public.connections
  (least(requester, addressee), greatest(requester, addressee));
create index connections_requester on public.connections (requester);
create index connections_addressee on public.connections (addressee);

-- Kept apart from connections so that a blocked person sees nothing unusual:
-- their later requests are stored and shown to them as normal, and hidden from
-- the blocker.
create table public.blocks (
  blocker uuid not null references public.profiles (id) on delete cascade,
  blocked uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);

create table public.taps (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 280),
  emoji text check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  pushed_at timestamptz,
  unique (sender_id, client_id)
);
create index taps_inbox on public.taps (recipient_id, created_at desc);
create index taps_sender_recent on public.taps (sender_id, created_at desc);

create table public.push_tokens (
  token text primary key check (char_length(token) between 1 and 200),
  user_id uuid not null references public.profiles (id) on delete cascade,
  updated_at timestamptz not null default now()
);
create index push_tokens_user on public.push_tokens (user_id);

-- Row-Level Security ---------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.connections enable row level security;
alter table public.blocks enable row level security;
alter table public.taps enable row level security;
alter table public.push_tokens enable row level security;

revoke all on
  public.profiles, public.connections, public.blocks, public.taps, public.push_tokens
from public, anon, authenticated;
grant select on public.profiles, public.connections, public.blocks, public.taps to authenticated;

create policy blocks_select on public.blocks for select to authenticated
  using (blocker = (select auth.uid()));

-- Requests from people you blocked are hidden from you.
create policy connections_select on public.connections for select to authenticated
  using (
    (select auth.uid()) in (requester, addressee)
    and not exists (
      select 1 from public.blocks b
      where b.blocker = (select auth.uid()) and b.blocked in (requester, addressee)
    )
  );

-- Both subqueries are themselves filtered by the policies above.
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1 from public.connections c where profiles.id in (c.requester, c.addressee)
    )
    or exists (select 1 from public.blocks b where b.blocked = profiles.id)
  );

create policy taps_select on public.taps for select to authenticated
  using ((select auth.uid()) in (sender_id, recipient_id));

-- Functions ------------------------------------------------------------------

create function public.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  return v_uid;
end $$;

create function public.save_profile(p_handle text, p_display_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_user();
begin
  insert into public.profiles (id, handle, display_name)
  values (v_uid, lower(btrim(p_handle)), btrim(p_display_name))
  on conflict (id) do update
    set handle = excluded.handle, display_name = excluded.display_name;
exception
  when unique_violation then raise exception 'handle_taken' using errcode = 'P0001';
  when check_violation then raise exception 'invalid_profile' using errcode = 'P0001';
end $$;

-- Returns 'pending' or 'accepted'.
create function public.request_connection(p_handle text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_user();
  v_other uuid;
  v_row public.connections;
begin
  -- Serialise per user so that parallel calls cannot slip past the limit.
  perform pg_advisory_xact_lock(hashtextextended('connect:' || v_uid::text, 0));

  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'profile_required' using errcode = 'P0001';
  end if;
  select id into v_other from public.profiles where handle = lower(btrim(p_handle));
  if v_other is null then
    raise exception 'handle_not_found' using errcode = 'P0001';
  end if;
  if v_other = v_uid then
    raise exception 'cannot_add_self' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.blocks where blocker = v_uid and blocked = v_other) then
    raise exception 'unblock_first' using errcode = 'P0001';
  end if;

  select * into v_row from public.connections c
  where least(c.requester, c.addressee) = least(v_uid, v_other)
    and greatest(c.requester, c.addressee) = greatest(v_uid, v_other)
  for update;

  if not found then
    if (select count(*) from public.connections
        where requester = v_uid and status = 'pending') >= 50 then
      raise exception 'too_many_requests' using errcode = 'P0001';
    end if;
    insert into public.connections (requester, addressee) values (v_uid, v_other)
    on conflict do nothing;
    if found then
      return 'pending';
    end if;
    -- The other person asked at the same moment. Continue with their row.
    select * into v_row from public.connections c
    where least(c.requester, c.addressee) = least(v_uid, v_other)
      and greatest(c.requester, c.addressee) = greatest(v_uid, v_other)
    for update;
  end if;

  -- Both people have now asked, so they are connected.
  if v_row.status = 'pending' and v_row.addressee = v_uid then
    update public.connections set status = 'accepted' where id = v_row.id;
    return 'accepted';
  end if;
  return v_row.status;
end $$;

create function public.accept_connection(p_other uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_user();
begin
  update public.connections set status = 'accepted'
  where requester = p_other and addressee = v_uid and status = 'pending'
    and not exists (select 1 from public.blocks where blocker = v_uid and blocked = p_other);
  if not found then
    raise exception 'request_not_found' using errcode = 'P0001';
  end if;
end $$;

-- Cancels a request, declines one, or disconnects.
create function public.remove_connection(p_other uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_user();
begin
  delete from public.connections
  where (requester = v_uid and addressee = p_other)
     or (requester = p_other and addressee = v_uid);
end $$;

-- Works whether or not the two are still connected.
create function public.block_user(p_other uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_user();
begin
  insert into public.blocks (blocker, blocked) values (v_uid, p_other)
  on conflict do nothing;
  delete from public.connections
  where (requester = v_uid and addressee = p_other)
     or (requester = p_other and addressee = v_uid);
end $$;

create function public.unblock_user(p_other uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_user();
begin
  delete from public.blocks where blocker = v_uid and blocked = p_other;
end $$;

-- Stores one tap and returns its id. Retrying with the same p_client_id returns
-- the original tap instead of sending again.
create function public.send_tap(
  p_client_id uuid, p_recipient uuid, p_body text, p_emoji text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_user();
  v_id uuid;
begin
  -- Serialise per sender: makes both the retry check and the rate limit exact.
  perform pg_advisory_xact_lock(hashtextextended('tap:' || v_uid::text, 0));

  select id into v_id from public.taps where sender_id = v_uid and client_id = p_client_id;
  if found then
    return v_id;
  end if;

  -- FOR SHARE so that a block cannot land between this check and the insert.
  perform 1 from public.connections
  where ((requester = v_uid and addressee = p_recipient)
      or (requester = p_recipient and addressee = v_uid))
    and status = 'accepted'
  for share;
  if not found then
    raise exception 'not_connected' using errcode = 'P0001';
  end if;

  if (select count(*) from public.taps
      where sender_id = v_uid and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.taps (client_id, sender_id, recipient_id, body, emoji)
  values (p_client_id, v_uid, p_recipient, btrim(p_body), nullif(btrim(p_emoji), ''))
  returning id into v_id;
  return v_id;
exception
  when check_violation or not_null_violation then
    raise exception 'invalid_message' using errcode = 'P0001';
end $$;

create function public.mark_taps_read(p_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.taps set read_at = now()
  where recipient_id = auth.uid() and read_at is null and id = any (p_ids);
$$;

-- A device has one push token, so signing in as someone else on the same device
-- moves the token to the new account.
create function public.register_push_token(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_user();
begin
  insert into public.push_tokens (token, user_id) values (p_token, v_uid)
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
end $$;

create function public.unregister_push_token(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid();
$$;

create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users where id = public.require_user();
end $$;

-- Service-role only: hands out the recipient's push tokens exactly once per tap.
create function public.claim_tap_push(p_tap uuid)
returns table (token text, sender_name text, body text, emoji text)
language plpgsql security definer set search_path = '' as $$
declare v_tap public.taps;
begin
  update public.taps t set pushed_at = now()
  where t.id = p_tap and t.pushed_at is null
  returning t.* into v_tap;
  if not found then
    return;
  end if;
  return query
    select pt.token, p.display_name, v_tap.body, v_tap.emoji
    from public.push_tokens pt
    join public.profiles p on p.id = v_tap.sender_id
    where pt.user_id = v_tap.recipient_id;
end $$;

create function public.drop_push_tokens(p_tokens text[]) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_tokens where token = any (p_tokens);
$$;

-- Functions are executable by everyone unless revoked.
revoke all on function
  public.require_user(), public.save_profile(text, text), public.request_connection(text),
  public.accept_connection(uuid), public.remove_connection(uuid), public.block_user(uuid),
  public.unblock_user(uuid),
  public.send_tap(uuid, uuid, text, text), public.mark_taps_read(uuid[]),
  public.register_push_token(text), public.unregister_push_token(text), public.delete_account(),
  public.claim_tap_push(uuid), public.drop_push_tokens(text[])
from public, anon, authenticated;

grant execute on function
  public.save_profile(text, text), public.request_connection(text),
  public.accept_connection(uuid), public.remove_connection(uuid), public.block_user(uuid),
  public.unblock_user(uuid),
  public.send_tap(uuid, uuid, text, text), public.mark_taps_read(uuid[]),
  public.register_push_token(text), public.unregister_push_token(text), public.delete_account()
to authenticated;

grant execute on function public.claim_tap_push(uuid), public.drop_push_tokens(text[])
to service_role;

-- Live inbox. Realtime applies taps_select to every subscriber.
alter publication supabase_realtime add table public.taps;
