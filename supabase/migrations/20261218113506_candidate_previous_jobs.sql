alter table public.candidates add column previous_jobs jsonb not null default '[]' check (jsonb_typeof(previous_jobs) = 'array' and length(previous_jobs::text) <= 8000);
