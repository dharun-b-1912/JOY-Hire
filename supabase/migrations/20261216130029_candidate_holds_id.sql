-- private.audit() records rows by their id column.
alter table public.candidate_holds add column id uuid not null unique default gen_random_uuid();
