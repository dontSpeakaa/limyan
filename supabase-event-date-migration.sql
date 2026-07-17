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

notify pgrst, 'reload schema';
