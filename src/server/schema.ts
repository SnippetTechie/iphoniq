/**
 * Database schema. Runs automatically on start (idempotent).
 * The same SQL is in supabase/schema.sql for pasting into the Supabase SQL editor.
 */
export const SCHEMA_SQL = /* sql */ `
create table if not exists settings (
  key text primary key,
  value text not null
);

create table if not exists staff (
  id text primary key,
  name text not null,
  role text not null check (role in ('owner','manager','staff')),
  pin_hash text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists suppliers (
  id text primary key,
  name text not null,
  kind text not null check (kind in ('dealer','market','walk_in')),
  contact_person text,
  phone text,
  city text,
  id_type text,
  id_number text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists purchases (
  id text primary key,
  code text not null unique,
  supplier_id text not null references suppliers(id),
  date timestamptz not null,
  bill_no text,
  total_cost integer not null,
  count integer not null,
  due_date timestamptz,
  note text,
  by_name text
);

create table if not exists supplier_payments (
  id text primary key,
  purchase_id text not null references purchases(id),
  amount integer not null check (amount > 0),
  mode text not null,
  at timestamptz not null,
  note text,
  by_name text
);

create table if not exists buyers (
  id text primary key,
  kind text not null check (kind in ('b2b','b2c')),
  name text not null,
  company text,
  phone text not null,
  area text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists sales (
  id text primary key,
  code text not null unique,
  buyer_id text not null references buyers(id),
  at timestamptz not null,
  total integer not null,
  token text not null unique,
  note text,
  by_name text,
  override_by text
);

create table if not exists phones (
  id text primary key,
  imei1 text not null unique,
  imei2 text unique,
  purchase_id text not null references purchases(id),
  brand text not null,
  model text not null,
  storage integer not null,
  ram integer,
  colour text not null,
  status text not null check (status in ('sealed','seal_open','activated','pre_owned')),
  contents text not null check (contents in ('full_kit','box_only','device_only')),
  grade text check (grade in ('A','B','C')),
  condition text,
  condition_note text,
  battery integer check (battery between 1 and 100),
  activated_on date,
  warranty_until date,
  lock_off boolean not null default false,
  blacklist_checked boolean not null default false,
  cost integer not null check (cost >= 0),
  price integer not null check (price >= 0),
  stage text not null check (stage in ('in_stock','sold')),
  location text not null check (location in ('Shop','Godown')),
  sale_id text references sales(id),
  sold_price integer,
  added_at timestamptz not null,
  updated_at timestamptz not null
);

create table if not exists sale_items (
  sale_id text not null references sales(id),
  phone_id text not null references phones(id),
  price integer not null,
  imei text not null,
  description text not null,
  primary key (sale_id, phone_id)
);

create table if not exists buyer_payments (
  id text primary key,
  sale_id text not null references sales(id),
  amount integer not null check (amount <> 0),
  mode text not null,
  at timestamptz not null,
  note text,
  by_name text
);

create table if not exists returns (
  id text primary key,
  sale_id text not null references sales(id),
  phone_id text not null references phones(id),
  reason text not null,
  refund integer not null,
  at timestamptz not null,
  by_name text
);

create table if not exists phone_events (
  id bigserial primary key,
  phone_id text not null references phones(id) on delete cascade,
  at timestamptz not null,
  kind text not null,
  text text not null,
  by_name text
);

create table if not exists activity (
  id text primary key,
  at timestamptz not null,
  kind text not null,
  text text not null,
  by_name text
);

-- added after go-live: details still missing on a phone (from an Excel import). Empty = complete.
alter table phones add column if not exists missing text[] not null default '{}';

-- money accounts (cash drawer, bank, UPI; owner and partners). Every payment says which one.
create table if not exists accounts (
  id text primary key,
  name text not null,
  kind text not null check (kind in ('cash','bank','upi')),
  holder text,
  opening integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table buyer_payments add column if not exists account_id text references accounts(id);
alter table supplier_payments add column if not exists account_id text references accounts(id);
alter table returns add column if not exists account_id text references accounts(id);

-- shop running costs
create table if not exists expenses (
  id text primary key,
  at timestamptz not null,
  category text not null,
  amount integer not null check (amount > 0),
  account_id text not null references accounts(id),
  note text,
  by_name text
);

-- who made the sale, the shop warranty given, payment reminders sent
alter table sales add column if not exists salesman text;
alter table sales add column if not exists warranty text;
alter table sales add column if not exists reminders integer not null default 0;
alter table sales add column if not exists last_reminded_at timestamptz;

-- lowest price staff may bargain down to
alter table phones add column if not exists min_price integer;
-- phones added to a bill after it was made (dealer orders that grow over the day)
alter table sale_items add column if not exists added_at timestamptz;
alter table sale_items add column if not exists added_by text;
-- PIN guessing: lock a login for a while after repeated wrong PINs
alter table staff add column if not exists failed_logins integer not null default 0;
alter table staff add column if not exists locked_until timestamptz;

create index if not exists phones_stage_idx on phones(stage);
create index if not exists phone_events_phone_idx on phone_events(phone_id);
create index if not exists sale_items_phone_idx on sale_items(phone_id);
create index if not exists activity_at_idx on activity(at desc);

alter table settings enable row level security;
alter table staff enable row level security;
alter table suppliers enable row level security;
alter table purchases enable row level security;
alter table supplier_payments enable row level security;
alter table buyers enable row level security;
alter table sales enable row level security;
alter table phones enable row level security;
alter table sale_items enable row level security;
alter table buyer_payments enable row level security;
alter table returns enable row level security;
alter table phone_events enable row level security;
alter table activity enable row level security;
alter table accounts enable row level security;
alter table expenses enable row level security
`;

/** Business tables, children first, for clearing sample data. Staff, settings and money accounts are kept. */
export const TABLES_IN_DELETE_ORDER = [
  "expenses",
  "phone_events",
  "returns",
  "buyer_payments",
  "sale_items",
  "phones",
  "sales",
  "buyers",
  "supplier_payments",
  "purchases",
  "suppliers",
  "activity",
];
