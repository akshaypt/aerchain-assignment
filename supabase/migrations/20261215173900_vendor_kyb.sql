alter table vendors add column if not exists kyb jsonb not null default '{}'::jsonb;
