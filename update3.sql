-- アイコン・グループ・送信取り消し・既読・勉強時間の通知。SQL Editor に貼って Run（何回実行してもOK）

-- アイコン（小さくした画像をそのまま保存）
alter table profiles add column if not exists avatar text;
alter table profiles drop constraint if exists profiles_avatar;
alter table profiles add constraint profiles_avatar check (avatar is null or (starts_with(avatar, 'data:image/jpeg;base64,') and char_length(avatar) < 60000));

-- グループ
create table if not exists groups (id uuid primary key default gen_random_uuid(), name text not null check (char_length(name) between 1 and 30), created_at timestamptz not null default now());
create table if not exists group_members (group_id uuid references groups on delete cascade, user_id uuid references auth.users on delete cascade, primary key (group_id, user_id));
alter table groups enable row level security;
alter table group_members enable row level security;

create or replace function is_member(g uuid) returns boolean language sql security definer set search_path = public stable
as $$ select exists(select 1 from group_members where group_id = g and user_id = auth.uid()) $$;
create or replace function shares_group(other uuid) returns boolean language sql security definer set search_path = public stable
as $$ select exists(select 1 from group_members a join group_members b using (group_id) where a.user_id = auth.uid() and b.user_id = other) $$;

drop policy if exists g_read on groups;
create policy g_read on groups for select using (public.is_member(id));
drop policy if exists gm_read on group_members;
create policy gm_read on group_members for select using (public.is_member(group_id));
drop policy if exists p_read_group on profiles;
create policy p_read_group on profiles for select using (public.shares_group(id));

-- 追加できるのは自分の友達だけ（30人まで）
create or replace function add_members(gid uuid, members uuid[]) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not is_member(gid) then raise exception 'not a member'; end if;
  insert into group_members select gid, f.friend_id from friendships f where f.user_id = auth.uid() and f.friend_id = any(members) on conflict do nothing;
  if (select count(*) from group_members where group_id = gid) > 30 then raise exception 'too many members'; end if;
end $$;
create or replace function create_group(gname text, members uuid[]) returns uuid language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  insert into groups (name) values (gname) returning id into gid;
  insert into group_members values (gid, auth.uid());
  perform add_members(gid, members);
  return gid;
end $$;
create or replace function leave_group(gid uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  delete from group_members where group_id = gid and user_id = auth.uid();
  delete from groups where id = gid and not exists (select 1 from group_members where group_id = gid);
end $$;

-- メッセージ：グループ宛てと送信取り消し
alter table messages alter column receiver drop not null;
alter table messages add column if not exists group_id uuid references groups on delete cascade;
alter table messages add column if not exists deleted boolean not null default false;
alter table messages drop constraint if exists messages_target;
alter table messages add constraint messages_target check ((receiver is null) <> (group_id is null));
alter table messages drop constraint if exists messages_image_path;
alter table messages add constraint messages_image_path
  check (image is null or starts_with(image, sender::text || '/' || coalesce(receiver, group_id)::text || '/'));
drop policy if exists m_read on messages;
create policy m_read on messages for select using (auth.uid() in (sender, receiver) or (group_id is not null and public.is_member(group_id)));
drop policy if exists m_ins on messages;
create policy m_ins on messages for insert with check (sender = auth.uid() and not deleted and
  ((group_id is null and public.is_friend(receiver)) or (receiver is null and public.is_member(group_id))));

create or replace function unsend(mid bigint) returns void language sql security definer set search_path = public
as $$ update messages set deleted = true, body = '送信を取り消しました', image = null where id = mid and sender = auth.uid() $$;

-- 写真：グループのメンバーも見られる／送った本人は消せる
drop policy if exists chat_upload on storage.objects;
create policy chat_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'chat' and (storage.foldername(name))[1] = auth.uid()::text
    and (public.is_friend(((storage.foldername(name))[2])::uuid) or public.is_member(((storage.foldername(name))[2])::uuid)));
drop policy if exists chat_read on storage.objects;
create policy chat_read on storage.objects for select to authenticated
  using (bucket_id = 'chat' and (auth.uid()::text in ((storage.foldername(name))[1], (storage.foldername(name))[2])
    or public.is_member(((storage.foldername(name))[2])::uuid)));
drop policy if exists chat_delete on storage.objects;
create policy chat_delete on storage.objects for delete to authenticated
  using (bucket_id = 'chat' and (storage.foldername(name))[1] = auth.uid()::text);

-- 既読（chat_id は相手の人かグループ）
create table if not exists chat_reads (user_id uuid references auth.users on delete cascade, chat_id uuid not null, last_id bigint not null, primary key (user_id, chat_id));
alter table chat_reads enable row level security;
drop policy if exists cr_read on chat_reads;
create policy cr_read on chat_reads for select using (user_id = auth.uid() or chat_id = auth.uid() or public.is_member(chat_id));
drop policy if exists cr_own on chat_reads;
create policy cr_own on chat_reads for all using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select on groups, group_members to authenticated;
grant select, insert, update on chat_reads to authenticated;
grant select on groups, group_members, user_data to service_role;

-- 勉強時間の通知：毎分、Edge Function「notify」を呼ぶ
create table if not exists reminder_log (user_id uuid references auth.users on delete cascade, task_id text, day date, primary key (user_id, task_id, day));
create table if not exists cron_key (id int primary key check (id = 1), key text not null);
alter table reminder_log enable row level security; -- ポリシーなし＝利用者は読めない
alter table cron_key enable row level security;
insert into cron_key values (1, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) on conflict (id) do nothing;
grant select, insert, delete on reminder_log to service_role;
grant select on cron_key to service_role;

create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('study-reminder', '* * * * *', $job$
  select net.http_post(
    url := 'https://wwrgiguquhktjnusfhee.supabase.co/functions/v1/notify',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select key from public.cron_key)),
    body := '{}'::jsonb)
$job$);
