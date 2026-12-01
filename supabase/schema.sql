-- ============================================================================
-- Vinco: esquema da sincronização (as tabelas mantêm o prefixo folio_ por compatibilidade)
-- Arquitetura Delta-Only + Multi-tenant com Row Level Security (RLS)
-- Rode no SQL Editor do SEU projeto Supabase (pode rodar de novo sem perder dados)
-- ============================================================================

-- 1. Tabela de Notas (Delta Sync por `updated_at` e Tombstones via `deleted_at`)
create table if not exists public.folio_notes (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null default '',
  folder text not null default '',
  content text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  pinned boolean not null default false,
  favorite boolean not null default false,
  locked boolean not null default false,
  trashed boolean not null default false,
  trashed_at timestamptz null,
  deleted_at timestamptz null,
  primary key (user_id, id)
);

-- Índice composto para busca O(deltas) instantânea (`updated_at > last_cursor`)
create index if not exists idx_folio_notes_user_updated
  on public.folio_notes (user_id, updated_at asc);

-- 2. Tabela de Perfil do Cofre (Sincroniza o verificador AES-256-GCM entre PCs e iPhone)
create table if not exists public.folio_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  vault_verifier text null,
  updated_at timestamptz not null default now()
);

-- 3. Row Level Security (RLS) — Isolamento total por conta de usuário
alter table public.folio_notes enable row level security;
alter table public.folio_profiles enable row level security;

drop policy if exists "folio_notes_owner_all" on public.folio_notes;
create policy "folio_notes_owner_all"
  on public.folio_notes
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "folio_profiles_owner_all" on public.folio_profiles;
create policy "folio_profiles_owner_all"
  on public.folio_profiles
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Bucket privado para anexos otimizados (imagens WebP, PDFs, áudios) — fora do Markdown/DB
insert into storage.buckets (id, name, public, file_size_limit)
values ('folio-attachments', 'folio-attachments', false, 15728640)
on conflict (id) do nothing;

drop policy if exists "folio_attachments_owner_all" on storage.objects;
create policy "folio_attachments_owner_all"
  on storage.objects
  for all
  to authenticated
  using (bucket_id = 'folio-attachments' and auth.uid()::text = (storage.foldername(name))[1])
  with check (bucket_id = 'folio-attachments' and auth.uid()::text = (storage.foldername(name))[1]);
