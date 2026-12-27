-- One pad per account: the people and message packs that sync between a user's
-- devices. Devices merge changes themselves (src/core/merge.ts). The server only
-- makes sure that nobody saves over a version they have not seen.

create table public.pads (
  user_id uuid primary key references auth.users (id) on delete cascade,
  revision bigint not null default 1,
  data jsonb not null check (
    jsonb_typeof(data) = 'object' and octet_length(data::text) <= 1000000
  ),
  updated_at timestamptz not null default now()
);

alter table public.pads enable row level security;
revoke all on public.pads from public, anon, authenticated;
grant select on public.pads to authenticated;

create policy pads_select on public.pads for select to authenticated
  using (user_id = (select auth.uid()));

-- p_expected is the revision the caller merged with, or 0 if it saw no pad.
-- Returns the new revision, or null if the pad has changed since.
create function public.save_pad(p_expected bigint, p_data jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_user();
  v_revision bigint;
begin
  if p_expected = 0 then
    insert into public.pads (user_id, data) values (v_uid, p_data)
    on conflict (user_id) do nothing
    returning revision into v_revision;
  else
    update public.pads
    set data = p_data, revision = revision + 1, updated_at = now()
    where user_id = v_uid and revision = p_expected
    returning revision into v_revision;
  end if;
  return v_revision;
exception
  when check_violation or not_null_violation then
    raise exception 'pad_rejected' using errcode = 'P0001';
end $$;

revoke all on function public.save_pad(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.save_pad(bigint, jsonb) to authenticated;

-- Tells a user's other devices to sync. Realtime applies pads_select.
alter publication supabase_realtime add table public.pads;
