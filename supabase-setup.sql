create table if not exists public.moments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  text text not null,
  event_date date not null default current_date,
  image_path text not null,
  image_url text not null,
  created_at timestamptz not null default now()
);

alter table public.moments
add column if not exists event_date date;

update public.moments
set event_date = created_at::date
where event_date is null;

alter table public.moments
alter column event_date set default current_date;

alter table public.moments
alter column event_date set not null;

create index if not exists moments_event_date_created_at_idx
on public.moments (event_date desc, created_at desc);

create table if not exists public.photo_wall (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  image_path text not null,
  image_url text not null,
  created_at timestamptz not null default now()
);

create index if not exists photo_wall_created_at_idx
on public.photo_wall (created_at desc);

insert into public.photo_wall (id, user_id, image_path, image_url, created_at)
select id, user_id, image_path, image_url, created_at
from public.moments
where title = '照片墙'
  and text = '只上传照片。'
on conflict (id) do nothing;

delete from public.moments
where title = '照片墙'
  and text = '只上传照片。';

notify pgrst, 'reload schema';

alter table public.moments enable row level security;
alter table public.photo_wall enable row level security;

drop policy if exists "Authenticated users can read moments" on public.moments;
create policy "Authenticated users can read moments"
on public.moments for select
to authenticated
using (true);

drop policy if exists "Authenticated users can insert own moments" on public.moments;
create policy "Authenticated users can insert own moments"
on public.moments for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Authenticated users can delete own moments" on public.moments;
create policy "Authenticated users can delete own moments"
on public.moments for delete
to authenticated
using (auth.uid() = user_id);

drop policy if exists "Authenticated users can read photo wall" on public.photo_wall;
create policy "Authenticated users can read photo wall"
on public.photo_wall for select
to authenticated
using (true);

drop policy if exists "Authenticated users can insert own photo wall" on public.photo_wall;
create policy "Authenticated users can insert own photo wall"
on public.photo_wall for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Authenticated users can delete own photo wall" on public.photo_wall;
create policy "Authenticated users can delete own photo wall"
on public.photo_wall for delete
to authenticated
using (auth.uid() = user_id);

insert into storage.buckets (id, name, public)
values ('moments', 'moments', true)
on conflict (id) do update set public = true;

drop policy if exists "Authenticated users can read moment images" on storage.objects;
create policy "Authenticated users can read moment images"
on storage.objects for select
to authenticated
using (bucket_id = 'moments');

drop policy if exists "Authenticated users can upload own moment images" on storage.objects;
create policy "Authenticated users can upload own moment images"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'moments'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Authenticated users can delete own moment images" on storage.objects;
create policy "Authenticated users can delete own moment images"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'moments'
  and (storage.foldername(name))[1] = auth.uid()::text
);
