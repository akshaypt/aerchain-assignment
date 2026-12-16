create table rfx (
  id text primary key,
  ref text not null,
  title text not null,
  category text,
  currency text default 'INR',
  status text default 'draft',
  buyer jsonb default '{}'::jsonb,
  terms jsonb default '{}'::jsonb,
  pass_rule jsonb default '{}'::jsonb,
  assumptions jsonb default '{}'::jsonb,
  issued_on date,
  due_on date,
  draft_chat jsonb default '[]'::jsonb,
  created_at timestamptz default now()
);
create table rfx_lines (
  rfx_id text references rfx(id) on delete cascade,
  line_no int not null,
  code text,
  description text not null,
  uom text default 'piece',
  annual_qty numeric,
  spec jsonb default '{}'::jsonb,
  primary key (rfx_id, line_no)
);
create table questionnaire (
  rfx_id text references rfx(id) on delete cascade,
  q_no int not null,
  text text not null,
  type text,
  knockout boolean default false,
  weight numeric default 0,
  rule text,
  primary key (rfx_id, q_no)
);
create table vendors (
  id text primary key,
  name text not null,
  short text,
  city text, state text, country text,
  pan text, gstin text, tax_id text,
  contact text, email text,
  created_at timestamptz default now()
);
create table rfx_vendors (
  rfx_id text references rfx(id) on delete cascade,
  vendor_id text references vendors(id) on delete cascade,
  status text default 'invited',
  invited_at timestamptz,
  primary key (rfx_id, vendor_id)
);
create table messages (
  id uuid primary key default gen_random_uuid(),
  rfx_id text references rfx(id) on delete cascade,
  vendor_id text references vendors(id),
  direction text not null,          -- in | out
  kind text not null,               -- invite | response | clarification_request | clarification_reply
  from_addr text, to_addr text,
  subject text, body text,
  sent_at timestamptz default now(),
  attachments jsonb default '[]'::jsonb,   -- [{name, path, mime, size}]
  status text default 'received',   -- received | processing | processed | failed | sent | draft
  meta jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);
create table extractions (
  id uuid primary key default gen_random_uuid(),
  rfx_id text references rfx(id) on delete cascade,
  vendor_id text references vendors(id),
  message_id uuid references messages(id) on delete cascade,
  provider text, model text,
  status text default 'done',
  result jsonb,
  error text,
  duration_ms int,
  usage jsonb,
  created_at timestamptz default now()
);
create table overrides (
  id uuid primary key default gen_random_uuid(),
  rfx_id text references rfx(id) on delete cascade,
  vendor_id text, line_no int,
  field text not null,
  value jsonb,
  reason text,
  actor text default 'Priya Kulkarni',
  created_at timestamptz default now()
);
create table issue_state (
  rfx_id text references rfx(id) on delete cascade,
  issue_key text not null,
  status text not null,             -- open | resolved | dismissed | clarification_sent
  note text,
  updated_at timestamptz default now(),
  primary key (rfx_id, issue_key)
);
create table audit_log (
  id bigserial primary key,
  rfx_id text,
  ts timestamptz default now(),
  actor text,
  action text,
  detail jsonb default '{}'::jsonb
);
create table registry_records (
  vendor_id text references vendors(id) on delete cascade primary key,
  data jsonb not null,
  simulated boolean default true,
  fetched_at timestamptz default now()
);
create table internal_history (
  vendor_id text references vendors(id) on delete cascade primary key,
  data jsonb,
  bank_account_name text
);
create table price_history (
  id bigserial primary key,
  vendor_id text references vendors(id),
  line_code text,
  line_no int,
  unit_price_inr numeric,
  uom text, basis text, contract_ref text,
  valid_from date, valid_to date,
  annual_qty_awarded numeric
);
create table fx_rates (
  pair text primary key,
  rate numeric not null,
  as_of date,
  source text
);
create table analyst_sessions (
  id uuid primary key default gen_random_uuid(),
  rfx_id text references rfx(id) on delete cascade,
  title text,
  messages jsonb default '[]'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Prototype: no per-user data access. RLS is on with permissive policies; access is gated by the app login.
do $$
declare t text;
begin
  foreach t in array array['rfx','rfx_lines','questionnaire','vendors','rfx_vendors','messages','extractions','overrides','issue_state','audit_log','registry_records','internal_history','price_history','fx_rates','analyst_sessions']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy demo_all on %I for all to anon, authenticated using (true) with check (true)', t);
  end loop;
end $$;

insert into storage.buckets (id, name, public) values ('files', 'files', true) on conflict do nothing;
create policy demo_files_read on storage.objects for select to anon, authenticated using (bucket_id = 'files');
create policy demo_files_write on storage.objects for insert to anon, authenticated with check (bucket_id = 'files');
create policy demo_files_update on storage.objects for update to anon, authenticated using (bucket_id = 'files');
create policy demo_files_delete on storage.objects for delete to anon, authenticated using (bucket_id = 'files');
