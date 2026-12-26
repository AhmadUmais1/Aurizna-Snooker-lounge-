-- Aurizna shared records. Paste all of this into Supabase > SQL Editor and press Run. Safe to run again.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.aurizna_club (
  id int primary key default 1 check (id = 1),
  code_hash text not null,
  version bigint not null default 1,
  state jsonb not null,
  updated_at timestamptz not null default now()
);
-- No policies and no grants: the app key cannot read the table. Only the functions below can, and they need the club code.
alter table public.aurizna_club enable row level security;
revoke all on public.aurizna_club from anon, authenticated;

create or replace function public.aurizna_pull(p_code text, p_have bigint default 0) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare c public.aurizna_club;
begin
  select * into c from aurizna_club where id = 1;
  if not found then return jsonb_build_object('status', 'empty'); end if;
  if c.code_hash <> crypt(p_code, c.code_hash) then raise exception 'wrong_code'; end if;
  if c.version = p_have then return jsonb_build_object('status', 'same'); end if;
  return jsonb_build_object('status', 'ok', 'version', c.version, 'state', c.state);
end $$;

-- Works once: the first owner to upload sets the club code.
create or replace function public.aurizna_create(p_code text, p_state jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if length(p_code) < 10 then raise exception 'short_code'; end if;
  insert into aurizna_club (id, code_hash, state) values (1, crypt(p_code, gen_salt('bf', 10)), p_state)
    on conflict (id) do nothing;
  if not found then raise exception 'already_set_up'; end if;
  return jsonb_build_object('status', 'ok', 'version', 1);
end $$;

-- Saves only if nobody else saved since p_base. Otherwise returns the newer records so the phone can redo its change.
create or replace function public.aurizna_push(p_code text, p_base bigint, p_state jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare c public.aurizna_club;
begin
  select * into c from aurizna_club where id = 1 for update;
  if not found then raise exception 'not_set_up'; end if;
  if c.code_hash <> crypt(p_code, c.code_hash) then raise exception 'wrong_code'; end if;
  if c.version <> p_base then return jsonb_build_object('status', 'stale', 'version', c.version, 'state', c.state); end if;
  update aurizna_club set state = p_state, version = version + 1, updated_at = now() where id = 1;
  return jsonb_build_object('status', 'ok', 'version', p_base + 1);
end $$;

grant execute on function public.aurizna_pull(text, bigint), public.aurizna_create(text, jsonb), public.aurizna_push(text, bigint, jsonb) to anon;
