-- 写真と通知の追加。Supabase の SQL Editor に貼って Run（何回実行してもOK）
alter table messages add column if not exists image text;
alter table messages drop constraint if exists messages_image_path;
alter table messages add constraint messages_image_path
  check (image is null or starts_with(image, sender::text || '/' || receiver::text || '/'));

-- 写真置き場（非公開・送った人と受け取った人だけ見られる）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat', 'chat', false, 2097152, array['image/jpeg']) on conflict (id) do nothing;
drop policy if exists chat_upload on storage.objects;
create policy chat_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'chat' and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_friend(((storage.foldername(name))[2])::uuid));
drop policy if exists chat_read on storage.objects;
create policy chat_read on storage.objects for select to authenticated
  using (bucket_id = 'chat' and auth.uid()::text in ((storage.foldername(name))[1], (storage.foldername(name))[2]));

-- 通知の送り先
create table if not exists push_subs (endpoint text primary key, user_id uuid not null references auth.users on delete cascade, sub jsonb not null);
create table if not exists push_keys (id int primary key check (id = 1), public_key text not null, private_key text not null);
alter table push_subs enable row level security;
alter table push_keys enable row level security; -- ポリシーなし＝利用者は読めない
drop policy if exists s_own on push_subs;
create policy s_own on push_subs for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function save_push(s jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  insert into push_subs values (s->>'endpoint', auth.uid(), s)
  on conflict (endpoint) do update set user_id = auth.uid(), sub = excluded.sub;
end $$;

grant select, delete on push_subs to authenticated;
grant select, delete on push_subs to service_role;
grant select, insert on push_keys to service_role;
grant select on messages, profiles to service_role;
