-- 「勉強中」表示の追加。Supabase の SQL Editor に貼って Run（何回実行してもOK）
create table if not exists study_status (user_id uuid primary key references auth.users on delete cascade, subject text not null check (char_length(subject)<=30), until timestamptz not null);
alter table study_status enable row level security;
drop policy if exists ss_read on study_status;
create policy ss_read on study_status for select using (user_id = auth.uid() or public.is_friend(user_id));
drop policy if exists ss_own on study_status;
create policy ss_own on study_status for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on study_status to authenticated;
