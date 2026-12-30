-- Supabase の SQL Editor に貼って Run（1回だけ）
create table profiles (id uuid primary key references auth.users on delete cascade, name text not null check (char_length(name)<=30));
create table invite_codes (user_id uuid primary key references auth.users on delete cascade, code text unique not null);
create table friendships (user_id uuid references auth.users on delete cascade, friend_id uuid references auth.users on delete cascade, primary key (user_id, friend_id));
create table weekly_stats (user_id uuid references auth.users on delete cascade, week_start date, done_min int not null default 0, rate int not null default 0, primary key (user_id, week_start));
create table user_data (user_id uuid primary key references auth.users on delete cascade, data jsonb not null, updated_at timestamptz not null);
create table messages (id bigint generated always as identity primary key, sender uuid not null references auth.users on delete cascade, receiver uuid not null references auth.users on delete cascade, body text not null check (char_length(body) between 1 and 500), created_at timestamptz not null default now());

alter table profiles enable row level security;
alter table invite_codes enable row level security;
alter table friendships enable row level security;
alter table weekly_stats enable row level security;
alter table user_data enable row level security;
alter table messages enable row level security;

create function is_friend(other uuid) returns boolean language sql security definer set search_path = public stable
as $$ select exists(select 1 from friendships where user_id = auth.uid() and friend_id = other) $$;

create policy p_read on profiles for select using (id = auth.uid() or is_friend(id));
create policy p_ins on profiles for insert with check (id = auth.uid());
create policy p_upd on profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy f_read on friendships for select using (user_id = auth.uid());
create policy w_read on weekly_stats for select using (user_id = auth.uid() or is_friend(user_id));
create policy w_ins on weekly_stats for insert with check (user_id = auth.uid());
create policy w_upd on weekly_stats for update using (user_id = auth.uid()) with check (user_id = auth.uid());
-- 予定と点数は本人だけ
create policy d_all on user_data for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy m_read on messages for select using (auth.uid() in (sender, receiver));
create policy m_ins on messages for insert with check (sender = auth.uid() and is_friend(receiver));

create function my_invite_code() returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  insert into invite_codes values (auth.uid(), upper(substr(replace(gen_random_uuid()::text,'-',''),1,8))) on conflict (user_id) do nothing;
  select code into c from invite_codes where user_id = auth.uid();
  return c;
end $$;

create function add_friend(code text) returns boolean language plpgsql security definer set search_path = public as $$
declare other uuid;
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  select i.user_id into other from invite_codes i where i.code = add_friend.code;
  if other is null or other = auth.uid() then return false; end if;
  insert into friendships values (auth.uid(), other), (other, auth.uid()) on conflict do nothing;
  return true;
end $$;

create function remove_friend(other uuid) returns void language sql security definer set search_path = public
as $$ delete from friendships where (user_id = auth.uid() and friend_id = other) or (user_id = other and friend_id = auth.uid()) $$;

grant select, insert, update on profiles, weekly_stats, user_data to authenticated;
grant select on friendships to authenticated;
grant select, insert on messages to authenticated;
