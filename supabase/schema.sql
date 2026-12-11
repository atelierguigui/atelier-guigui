-- Atelier Guigui — base de données (à coller une seule fois dans Supabase > SQL Editor > Run)
-- Une seule table souple « items » : projets, dossiers, listes, notes, photos...
-- Chaque élément n'est visible que par le compte qui l'a créé (Row Level Security).

create table if not exists public.items (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null,
  parent_id uuid,
  project_id uuid,
  data jsonb not null default '{}'::jsonb,
  position double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists items_user_updated_idx on public.items (user_id, updated_at);

-- L'heure de modification est toujours donnée par le serveur (synchronisation fiable entre appareils)
create or replace function public.items_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  return new;
end $$;

drop trigger if exists items_touch on public.items;
create trigger items_touch before insert or update on public.items
for each row execute function public.items_touch();

alter table public.items enable row level security;

drop policy if exists items_select_own on public.items;
drop policy if exists items_insert_own on public.items;
drop policy if exists items_update_own on public.items;
drop policy if exists items_delete_own on public.items;

create policy items_select_own on public.items for select to authenticated using (auth.uid() = user_id);
create policy items_insert_own on public.items for insert to authenticated with check (auth.uid() = user_id);
create policy items_update_own on public.items for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy items_delete_own on public.items for delete to authenticated using (auth.uid() = user_id);

grant select, insert, update, delete on public.items to authenticated;
revoke all on public.items from anon;

-- Espace privé pour les photos et documents
insert into storage.buckets (id, name, public, file_size_limit)
values ('fichiers', 'fichiers', false, 52428800)
on conflict (id) do nothing;

drop policy if exists fichiers_select_own on storage.objects;
drop policy if exists fichiers_insert_own on storage.objects;
drop policy if exists fichiers_update_own on storage.objects;
drop policy if exists fichiers_delete_own on storage.objects;

create policy fichiers_select_own on storage.objects for select to authenticated
  using (bucket_id = 'fichiers' and (storage.foldername(name))[1] = auth.uid()::text);
create policy fichiers_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'fichiers' and (storage.foldername(name))[1] = auth.uid()::text);
create policy fichiers_update_own on storage.objects for update to authenticated
  using (bucket_id = 'fichiers' and (storage.foldername(name))[1] = auth.uid()::text);
create policy fichiers_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'fichiers' and (storage.foldername(name))[1] = auth.uid()::text);
