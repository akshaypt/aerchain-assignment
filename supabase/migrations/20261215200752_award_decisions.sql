create table if not exists award_decisions (
  id bigserial primary key,
  rfx_id text not null references rfx(id) on delete cascade,
  version int not null,
  status text not null default 'draft',
  title text not null,
  source text not null default 'manual',
  params jsonb not null,
  snapshot jsonb not null,
  rationale text not null,
  decided_by text not null,
  decided_at timestamptz not null default now(),
  status_changed_at timestamptz,
  status_note text
);
create index if not exists award_decisions_rfx on award_decisions(rfx_id, version desc);
alter table award_decisions enable row level security;
create policy "demo all" on award_decisions for all using (true) with check (true);
