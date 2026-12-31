-- =============================================================================
-- Hisaab — Supabase PostgreSQL Schema & Row-Level Security (RLS)
-- Currency: AED stored strictly as integer fils (BIGINT, 1 AED = 100 fils)
-- Timezone: Asia/Dubai (weeks run Monday to Sunday)
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  invite_code text not null unique default encode(gen_random_bytes(6), 'hex'),
  admin_user_id uuid not null references auth.users(id),
  co_admin_member_ids uuid[] not null default '{}' check (cardinality(co_admin_member_ids) <= 3),
  pool_holder_member_id uuid,
  weekly_budget_fils bigint check (weekly_budget_fils is null or weekly_budget_fils >= 0),
  budget_alert_percent integer not null default 80 check (budget_alert_percent between 50 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid references auth.users(id),
  display_name text not null check (char_length(trim(display_name)) between 1 and 60),
  phone text,
  avatar_url text,
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  unique (group_id, user_id)
);

-- Ensure at most one active admin per group
create unique index if not exists idx_group_single_admin
  on public.group_members (group_id)
  where role = 'admin' and left_at is null;

alter table public.groups
  drop constraint if exists fk_groups_pool_holder;

alter table public.groups
  add constraint fk_groups_pool_holder
  foreign key (pool_holder_member_id)
  references public.group_members(id);

-- Unified money entries table with client_id for idempotent offline sync
create table if not exists public.money_entries (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null,
  group_id uuid not null references public.groups(id) on delete cascade,
  entry_type text not null check (entry_type in ('expense', 'pool_topup', 'pool_refund', 'settlement')),
  amount_fils bigint not null check (amount_fils > 0),
  entry_date date not null default ((now() at time zone 'Asia/Dubai')::date),
  note text,

  -- Expense fields
  title text,
  shop text,
  category text check (
    category is null or category in ('Groceries', 'Meals', 'Household', 'Transport', 'Bills', 'Other')
  ),
  paid_by_kind text check (paid_by_kind is null or paid_by_kind in ('member', 'pool')),
  paid_by_member_id uuid references public.group_members(id),
  split_method text check (split_method is null or split_method in ('equal', 'exact', 'shares')),
  receipt_url text,

  -- Pool top-up / refund fields
  member_id uuid references public.group_members(id),
  pool_holder_member_id uuid references public.group_members(id),

  -- Settlement fields
  from_member_id uuid references public.group_members(id),
  to_member_id uuid references public.group_members(id),
  settlement_status text check (
    settlement_status is null or settlement_status in ('pending', 'confirmed', 'rejected')
  ),
  confirmed_at timestamptz,
  confirmed_by_member_id uuid references public.group_members(id),

  -- Metadata & soft delete
  created_by_member_id uuid not null references public.group_members(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,

  -- Offline sync deduplication: replaying the same client_id is idempotent
  unique (group_id, client_id),

  -- Type-specific integrity checks
  constraint chk_expense_fields check (
    entry_type <> 'expense' or (
      title is not null and
      category is not null and
      paid_by_kind is not null and
      split_method is not null and
      (paid_by_kind = 'pool' or paid_by_member_id is not null)
    )
  ),
  constraint chk_pool_fields check (
    entry_type not in ('pool_topup', 'pool_refund') or (
      member_id is not null and pool_holder_member_id is not null
    )
  ),
  constraint chk_settlement_fields check (
    entry_type <> 'settlement' or (
      from_member_id is not null and
      to_member_id is not null and
      from_member_id <> to_member_id and
      settlement_status is not null
    )
  )
);

create index if not exists idx_money_entries_group_date
  on public.money_entries (group_id, entry_date desc)
  where deleted_at is null;

create table if not exists public.expense_splits (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.money_entries(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  member_id uuid not null references public.group_members(id),
  amount_fils bigint not null check (amount_fils >= 0),
  share_weight integer check (share_weight is null or share_weight > 0),
  unique (entry_id, member_id)
);

create index if not exists idx_expense_splits_group_member
  on public.expense_splits (group_id, member_id);

-- Visible change log for History screen
create table if not exists public.entry_audit_logs (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  entry_id uuid not null references public.money_entries(id) on delete cascade,
  entry_type text not null,
  action text not null check (action in ('created', 'updated', 'deleted', 'confirmed', 'rejected')),
  actor_member_id uuid not null references public.group_members(id),
  summary text not null,
  before_snapshot jsonb,
  after_snapshot jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_group_created
  on public.entry_audit_logs (group_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 2. Helper Functions for RLS & Integrity
-- -----------------------------------------------------------------------------

create or replace function public.is_active_group_member(target_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members gm
    where gm.group_id = target_group_id
      and gm.user_id = auth.uid()
      and gm.left_at is null
  );
$$;

create or replace function public.is_group_admin(target_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members gm
    join public.groups g on g.id = gm.group_id
    where gm.group_id = target_group_id
      and gm.user_id = auth.uid()
      and gm.left_at is null
      and (
        gm.role = 'admin'
        or gm.id = any(g.co_admin_member_ids)
      )
  );
$$;

-- Enforce that only the settlement receiver can confirm or reject a settlement
create or replace function public.enforce_settlement_confirmation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  receiver_user_id uuid;
begin
  if new.entry_type = 'settlement' and old.settlement_status is distinct from new.settlement_status then
    select user_id into receiver_user_id
    from public.group_members
    where id = new.to_member_id;

    if receiver_user_id is distinct from auth.uid() then
      raise exception 'Only the settlement receiver can confirm or reject a settlement';
    end if;

    if new.settlement_status = 'confirmed' and new.confirmed_at is null then
      new.confirmed_at := now();
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_enforce_settlement_confirmation on public.money_entries;
create trigger trg_enforce_settlement_confirmation
  before update on public.money_entries
  for each row
  execute function public.enforce_settlement_confirmation();

-- -----------------------------------------------------------------------------
-- 3. Row-Level Security (RLS)
-- Only active group members can read or modify group data.
-- -----------------------------------------------------------------------------

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.money_entries enable row level security;
alter table public.expense_splits enable row level security;
alter table public.entry_audit_logs enable row level security;

-- GROUPS
create policy "Members can view their groups"
  on public.groups for select
  using (public.is_active_group_member(id));

create policy "Authenticated users can look up groups to join by invite code"
  on public.groups for select
  using (auth.uid() is not null);

create policy "Authenticated users can create groups"
  on public.groups for insert
  with check (auth.uid() = admin_user_id);

create policy "Group admin can update group settings"
  on public.groups for update
  using (public.is_group_admin(id))
  with check (public.is_group_admin(id));

-- GROUP MEMBERS
create policy "Members can view members in their groups"
  on public.group_members for select
  using (public.is_active_group_member(group_id));

create policy "Members can join or any active member can add members"
  on public.group_members for insert
  with check (
    user_id = auth.uid()
    or public.is_active_group_member(group_id)
  );

create policy "Members can update own profile or admin can update members"
  on public.group_members for update
  using (
    public.is_active_group_member(group_id)
    and (user_id = auth.uid() or public.is_group_admin(group_id))
  )
  with check (
    public.is_active_group_member(group_id)
    and (user_id = auth.uid() or public.is_group_admin(group_id))
  );

-- MONEY ENTRIES
create policy "Group members can view money entries"
  on public.money_entries for select
  using (public.is_active_group_member(group_id));

create policy "Members can insert only their own money entries"
  on public.money_entries for insert
  with check (
    public.is_active_group_member(group_id)
    and exists (
      select 1
      from public.group_members gm
      where gm.id = created_by_member_id
        and gm.group_id = money_entries.group_id
        and gm.user_id = auth.uid()
        and gm.left_at is null
    )
    and (
      (entry_type = 'expense' and (
        (paid_by_kind = 'member' and paid_by_member_id = created_by_member_id)
        or (paid_by_kind = 'pool' and exists (
          select 1 from public.groups g
          where g.id = money_entries.group_id
            and g.pool_holder_member_id = created_by_member_id
        ))
      ))
      or (entry_type = 'pool_topup' and member_id = created_by_member_id)
      or (entry_type = 'pool_refund' and pool_holder_member_id = created_by_member_id)
      or (entry_type = 'settlement' and to_member_id = created_by_member_id)
    )
  );

create policy "Only creator can edit/delete or receiver can confirm settlement"
  on public.money_entries for update
  using (
    public.is_active_group_member(group_id)
    and (
      exists (
        select 1 from public.group_members gm
        where gm.id = created_by_member_id
          and gm.user_id = auth.uid()
          and gm.left_at is null
      )
      or (
        entry_type = 'settlement'
        and exists (
          select 1 from public.group_members gm
          where gm.id = to_member_id
            and gm.user_id = auth.uid()
            and gm.left_at is null
        )
      )
    )
  )
  with check (
    public.is_active_group_member(group_id)
  );

-- EXPENSE SPLITS
create policy "Group members can view expense splits"
  on public.expense_splits for select
  using (public.is_active_group_member(group_id));

create policy "Group members can insert expense splits"
  on public.expense_splits for insert
  with check (public.is_active_group_member(group_id));

create policy "Group members can update expense splits"
  on public.expense_splits for update
  using (public.is_active_group_member(group_id))
  with check (public.is_active_group_member(group_id));

create policy "Group members can delete expense splits"
  on public.expense_splits for delete
  using (public.is_active_group_member(group_id));

-- AUDIT LOGS (append-only for group members)
create policy "Group members can view audit logs"
  on public.entry_audit_logs for select
  using (public.is_active_group_member(group_id));

create policy "Group members can insert audit logs"
  on public.entry_audit_logs for insert
  with check (public.is_active_group_member(group_id));

-- -----------------------------------------------------------------------------
-- 4. Realtime Publication
-- -----------------------------------------------------------------------------
alter publication supabase_realtime add table
  public.groups,
  public.group_members,
  public.money_entries,
  public.expense_splits,
  public.entry_audit_logs;
