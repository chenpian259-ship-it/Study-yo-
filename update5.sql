-- 管理者向け：利用者の人数。SQL Editor に貼って Run（何回実行してもOK。update4.sql のあとに）

create table if not exists user_seen (user_id uuid primary key references auth.users on delete cascade, last_seen timestamptz not null default now());
alter table user_seen enable row level security; -- ポリシーなし＝アプリから直接は読み書きできない
-- これまでの利用者は、最後にデータを保存した日を最終利用日にする
insert into user_seen select user_id, updated_at from user_data on conflict do nothing;

create or replace function ping() returns void language sql security definer set search_path = public as $$
  insert into user_seen (user_id) select auth.uid() where auth.uid() is not null
  on conflict (user_id) do update set last_seen = now()
$$;

-- 人数だけを返す（名前や成績は返さない）。管理者以外には何も返さない
create or replace function admin_stats() returns json language sql security definer set search_path = public stable as $$
  select json_build_object(
    'total', count(*),
    'new7', count(*) filter (where u.created_at > now() - interval '7 days'),
    'today', count(*) filter (where (s.last_seen at time zone 'Asia/Tokyo')::date = (now() at time zone 'Asia/Tokyo')::date),
    'week', count(*) filter (where s.last_seen > now() - interval '7 days'),
    'month', count(*) filter (where s.last_seen > now() - interval '30 days'))
  from profiles p join auth.users u on u.id = p.id left join user_seen s on s.user_id = p.id
  having is_admin()
$$;
revoke all on function ping(), admin_stats() from public, anon;
grant execute on function ping(), admin_stats() to authenticated;
