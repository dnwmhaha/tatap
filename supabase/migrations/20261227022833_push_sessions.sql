-- Ties each push token to the session that registered it, so that revoking a session
-- (signing out everywhere, for example after losing a phone) also stops its notifications.
-- Tokens without a session cannot be matched to one. Devices register again when opened.

delete from public.push_tokens;
alter table public.push_tokens
  add column session_id uuid not null references auth.sessions (id) on delete cascade;
create index push_tokens_session on public.push_tokens (session_id);

create or replace function public.register_push_token(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.require_user();
begin
  insert into public.push_tokens (token, user_id, session_id)
  values (p_token, v_uid, (auth.jwt() ->> 'session_id')::uuid)
  on conflict (token) do update
    set user_id = excluded.user_id, session_id = excluded.session_id, updated_at = now();
end $$;

-- Deleting an account looks up the blocks against it.
create index blocks_blocked on public.blocks (blocked);
