-- À coller dans Supabase > SQL Editor > Run

create extension if not exists "pgcrypto";

create table if not exists public.seances (
  id          uuid primary key default gen_random_uuid(),
  film        text not null,
  lieu        text not null,
  date_seance date not null,
  creneaux    text[] not null default '{}',
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.reponses (
  id          uuid primary key default gen_random_uuid(),
  seance_id   uuid references public.seances(id) on delete set null,
  prenom      text not null,
  film        text not null,
  creneau     text not null,
  mot         text,
  created_at  timestamptz not null default now()
);

-- Sécurité : RLS activée sans aucune policy.
-- Le navigateur (clé anon) ne peut rien lire ni écrire directement ;
-- seules les fonctions /api (clé service_role, côté serveur) y accèdent.
alter table public.seances  enable row level security;
alter table public.reponses enable row level security;

-- Séance d'exemple
insert into public.seances (film, lieu, date_seance, creneaux, active)
values ('Film à choisir', 'Cinéma de ton choix', current_date + 7, array['14:00','17:30','20:00'], true);
