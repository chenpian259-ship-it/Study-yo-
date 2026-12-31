-- グループの作成者・お知らせ。SQL Editor に貼って Run（何回実行してもOK）

-- グループの作成者（この更新より前に作ったグループは、作成者なし）
alter table groups add column if not exists owner uuid references auth.users on delete set null;

create or replace function create_group(gname text, members uuid[]) returns uuid language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  insert into groups (name, owner) values (gname, auth.uid()) returning id into gid;
  insert into group_members values (gid, auth.uid());
  perform add_members(gid, members);
  return gid;
end $$;

-- 退会させられるのは作成者だけ（作成者自身がグループにいる間）
create or replace function remove_member(gid uuid, target uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if target = auth.uid() or not is_member(gid) or not exists (select 1 from groups where id = gid and owner = auth.uid()) then
    raise exception 'not allowed';
  end if;
  delete from group_members where group_id = gid and user_id = target;
end $$;

-- お知らせ：読むのは誰でも、書けるのは admins に登録した人だけ
create table if not exists admins (user_id uuid primary key references auth.users on delete cascade);
alter table admins enable row level security; -- ポリシーなし＝アプリからは読み書きできない
create or replace function is_admin() returns boolean language sql security definer set search_path = public stable
as $$ select exists(select 1 from admins where user_id = auth.uid()) $$;

create table if not exists announcements (
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 1 and 60),
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now());
alter table announcements enable row level security;
drop policy if exists an_read on announcements;
create policy an_read on announcements for select using (true);
drop policy if exists an_add on announcements;
create policy an_add on announcements for insert with check (public.is_admin());
drop policy if exists an_del on announcements;
create policy an_del on announcements for delete using (public.is_admin());
grant select on announcements to anon, authenticated;
grant insert, delete on announcements to authenticated;
