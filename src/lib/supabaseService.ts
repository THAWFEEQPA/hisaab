import type {
  EntryAuditLog,
  ExpenseCategory,
  ExpenseSplit,
  Fils,
  Group,
  GroupMember,
  MoneyEntry,
  SettlementStatus,
  SplitMethod,
} from '../types/hisaab';
import { supabase } from './supabase';

/* eslint-disable @typescript-eslint/no-explicit-any */

function mapGroupRow(row: any): Group {
  return {
    id: row.id,
    name: row.name,
    inviteCode: row.invite_code,
    adminMemberId: '', // resolved from group_members where role === 'admin'
    coAdminMemberIds: Array.isArray(row.co_admin_member_ids)
      ? row.co_admin_member_ids
      : [],
    poolHolderMemberId: row.pool_holder_member_id ?? '',
    weeklyBudgetFils:
      row.weekly_budget_fils !== null && row.weekly_budget_fils !== undefined
        ? Number(row.weekly_budget_fils)
        : null,
    budgetAlertPercent:
      typeof row.budget_alert_percent === 'number'
        ? row.budget_alert_percent
        : 80,
    createdAt: row.created_at,
  };
}

function mapMemberRow(row: any): GroupMember {
  return {
    id: row.id,
    groupId: row.group_id,
    userId: row.user_id,
    displayName: row.display_name,
    phone: row.phone ?? undefined,
    avatarUrl: row.avatar_url ?? undefined,
    role: row.role,
    joinedAt: row.joined_at,
    leftAt: row.left_at ?? null,
  };
}

function mapEntryRow(row: any, splits: ExpenseSplit[]): MoneyEntry {
  const base = {
    id: row.id,
    clientId: row.client_id,
    groupId: row.group_id,
    entryDate: row.entry_date,
    note: row.note ?? undefined,
    createdBy: row.created_by_member_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? null,
  };

  if (row.entry_type === 'expense') {
    return {
      ...base,
      type: 'expense',
      amountFils: Number(row.amount_fils),
      title: row.title ?? '',
      shop: row.shop ?? '',
      category: (row.category ?? 'Other') as ExpenseCategory,
      paidBy:
        row.paid_by_kind === 'pool'
          ? { kind: 'pool' }
          : { kind: 'member', memberId: row.paid_by_member_id },
      splitMethod: (row.split_method ?? 'equal') as SplitMethod,
      splits,
      receiptUrl: row.receipt_url ?? undefined,
    };
  }

  if (row.entry_type === 'pool_topup') {
    return {
      ...base,
      type: 'pool_topup',
      amountFils: Number(row.amount_fils),
      memberId: row.member_id,
      poolHolderMemberId: row.pool_holder_member_id,
    };
  }

  if (row.entry_type === 'pool_refund') {
    return {
      ...base,
      type: 'pool_refund',
      amountFils: Number(row.amount_fils),
      memberId: row.member_id,
      poolHolderMemberId: row.pool_holder_member_id,
    };
  }

  return {
    ...base,
    type: 'settlement',
    amountFils: Number(row.amount_fils),
    fromMemberId: row.from_member_id,
    toMemberId: row.to_member_id,
    status: (row.settlement_status ?? 'confirmed') as SettlementStatus,
    confirmedAt: row.confirmed_at ?? null,
    confirmedBy: row.confirmed_by_member_id ?? null,
  };
}

function mapAuditRow(row: any): EntryAuditLog {
  return {
    id: row.id,
    groupId: row.group_id,
    entryId: row.entry_id,
    entryType: row.entry_type,
    action: row.action,
    actorMemberId: row.actor_member_id,
    summary: row.summary,
    beforeSnapshot: row.before_snapshot ?? null,
    afterSnapshot: row.after_snapshot ?? null,
    createdAt: row.created_at,
  };
}

export interface LoadedGroupBundle {
  group: Group;
  members: GroupMember[];
  entries: MoneyEntry[];
  auditLogs: EntryAuditLog[];
  currentMemberId: string;
}

/**
 * Loads the authenticated user's active group, members, entries, splits, and audit logs.
 */
export async function fetchUserGroupBundle(
  userId: string,
): Promise<LoadedGroupBundle | null> {
  if (!supabase) return null;

  const { data: myMembership, error: memErr } = await supabase
    .from('group_members')
    .select('id, group_id')
    .eq('user_id', userId)
    .is('left_at', null)
    .order('joined_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (memErr) throw memErr;
  if (!myMembership) return null;

  const groupId = myMembership.group_id as string;

  const [groupRes, membersRes, entriesRes, splitsRes, logsRes] =
    await Promise.all([
      supabase.from('groups').select('*').eq('id', groupId).single(),
      supabase
        .from('group_members')
        .select('*')
        .eq('group_id', groupId)
        .order('joined_at', { ascending: true }),
      supabase
        .from('money_entries')
        .select('*')
        .eq('group_id', groupId)
        .order('created_at', { ascending: false }),
      supabase.from('expense_splits').select('*').eq('group_id', groupId),
      supabase
        .from('entry_audit_logs')
        .select('*')
        .eq('group_id', groupId)
        .order('created_at', { ascending: false })
        .limit(150),
    ]);

  if (groupRes.error) throw groupRes.error;
  if (membersRes.error) throw membersRes.error;
  if (entriesRes.error) throw entriesRes.error;
  if (splitsRes.error) throw splitsRes.error;
  if (logsRes.error) throw logsRes.error;

  const members = (membersRes.data ?? []).map(mapMemberRow);
  const adminMember = members.find((m) => m.role === 'admin' && !m.leftAt);
  const group = mapGroupRow(groupRes.data);
  group.adminMemberId = adminMember?.id ?? myMembership.id;
  if (!group.poolHolderMemberId) {
    group.poolHolderMemberId = group.adminMemberId;
  }

  const splitsByEntry = new Map<string, ExpenseSplit[]>();
  for (const s of splitsRes.data ?? []) {
    const arr = splitsByEntry.get(s.entry_id) ?? [];
    arr.push({
      memberId: s.member_id,
      amountFils: Number(s.amount_fils),
      shareWeight: s.share_weight ?? undefined,
    });
    splitsByEntry.set(s.entry_id, arr);
  }

  const entries = (entriesRes.data ?? []).map((row) =>
    mapEntryRow(row, splitsByEntry.get(row.id) ?? []),
  );
  const auditLogs = (logsRes.data ?? []).map(mapAuditRow);

  return {
    group,
    members,
    entries,
    auditLogs,
    currentMemberId: myMembership.id,
  };
}

/**
 * Creates a new group and registers the creator as admin & initial pool holder.
 */
export async function createSupabaseGroup(
  userId: string,
  groupName: string,
  displayName: string,
  weeklyBudgetFils: Fils | null,
): Promise<LoadedGroupBundle> {
  if (!supabase) throw new Error('Supabase is not configured');

  const { data: grp, error: grpErr } = await supabase
    .from('groups')
    .insert({
      name: groupName.trim(),
      admin_user_id: userId,
      weekly_budget_fils: weeklyBudgetFils,
    })
    .select('*')
    .single();

  if (grpErr) throw grpErr;

  const { data: member, error: memErr } = await supabase
    .from('group_members')
    .insert({
      group_id: grp.id,
      user_id: userId,
      display_name: displayName.trim(),
      role: 'admin',
    })
    .select('*')
    .single();

  if (memErr) throw memErr;

  await supabase
    .from('groups')
    .update({ pool_holder_member_id: member.id })
    .eq('id', grp.id);

  const bundle = await fetchUserGroupBundle(userId);
  if (!bundle) throw new Error('Failed to load newly created group');
  return bundle;
}

/**
 * Joins an existing group by invite code.
 */
export async function joinSupabaseGroupByCode(
  userId: string,
  inviteCode: string,
  displayName: string,
): Promise<LoadedGroupBundle> {
  if (!supabase) throw new Error('Supabase is not configured');

  const { data: grp, error: grpErr } = await supabase
    .from('groups')
    .select('id')
    .eq('invite_code', inviteCode.trim())
    .maybeSingle();

  if (grpErr) throw grpErr;
  if (!grp) throw new Error('Invite code not found. Check the link and try again.');

  const { error: joinErr } = await supabase.from('group_members').upsert(
    {
      group_id: grp.id,
      user_id: userId,
      display_name: displayName.trim(),
      role: 'member',
      left_at: null,
    },
    { onConflict: 'group_id,user_id' },
  );

  if (joinErr) throw joinErr;

  const bundle = await fetchUserGroupBundle(userId);
  if (!bundle) throw new Error('Failed to load group after joining');
  return bundle;
}

/**
 * Idempotently syncs a MoneyEntry (and its splits + audit log) to Supabase using (group_id, client_id).
 */
export async function upsertMoneyEntryToSupabase(
  entry: MoneyEntry,
  auditLog?: EntryAuditLog,
): Promise<void> {
  if (!supabase) return;

  const row: Record<string, unknown> = {
    id: entry.id,
    client_id: entry.clientId,
    group_id: entry.groupId,
    entry_type: entry.type,
    amount_fils: entry.amountFils,
    entry_date: entry.entryDate,
    note: entry.note ?? null,
    created_by_member_id: entry.createdBy,
    deleted_at: entry.deletedAt,
  };

  if (entry.type === 'expense') {
    row.title = entry.title;
    row.shop = entry.shop;
    row.category = entry.category;
    row.paid_by_kind = entry.paidBy.kind;
    row.paid_by_member_id =
      entry.paidBy.kind === 'member' ? entry.paidBy.memberId : null;
    row.split_method = entry.splitMethod;
    row.receipt_url = entry.receiptUrl ?? null;
  } else if (entry.type === 'pool_topup' || entry.type === 'pool_refund') {
    row.member_id = entry.memberId;
    row.pool_holder_member_id = entry.poolHolderMemberId;
  } else if (entry.type === 'settlement') {
    row.from_member_id = entry.fromMemberId;
    row.to_member_id = entry.toMemberId;
    row.settlement_status = entry.status;
    row.confirmed_at = entry.confirmedAt;
    row.confirmed_by_member_id = entry.confirmedBy;
  }

  const { data: saved, error: entryErr } = await supabase
    .from('money_entries')
    .upsert(row, { onConflict: 'group_id,client_id' })
    .select('id')
    .single();

  if (entryErr) throw entryErr;

  if (entry.type === 'expense' && saved?.id) {
    await supabase.from('expense_splits').delete().eq('entry_id', saved.id);
    const splitRows = entry.splits.map((s) => ({
      entry_id: saved.id,
      group_id: entry.groupId,
      member_id: s.memberId,
      amount_fils: s.amountFils,
      share_weight: s.shareWeight ?? null,
    }));
    const { error: splitErr } = await supabase
      .from('expense_splits')
      .insert(splitRows);
    if (splitErr) throw splitErr;
  }

  if (auditLog && saved?.id) {
    await supabase.from('entry_audit_logs').insert({
      group_id: auditLog.groupId,
      entry_id: saved.id,
      entry_type: auditLog.entryType,
      action: auditLog.action,
      actor_member_id: auditLog.actorMemberId,
      summary: auditLog.summary,
      before_snapshot: auditLog.beforeSnapshot,
      after_snapshot: auditLog.afterSnapshot,
    });
  }
}

export async function updateGroupInSupabase(
  groupId: string,
  patch: {
    name?: string;
    poolHolderMemberId?: string;
    weeklyBudgetFils?: Fils | null;
    budgetAlertPercent?: number;
    coAdminMemberIds?: string[];
    inviteCode?: string;
  },
): Promise<void> {
  if (!supabase) return;
  const payload: Record<string, unknown> = {};
  if (patch.name !== undefined) payload.name = patch.name;
  if (patch.poolHolderMemberId !== undefined)
    payload.pool_holder_member_id = patch.poolHolderMemberId;
  if (patch.weeklyBudgetFils !== undefined)
    payload.weekly_budget_fils = patch.weeklyBudgetFils;
  if (patch.budgetAlertPercent !== undefined)
    payload.budget_alert_percent = patch.budgetAlertPercent;
  if (patch.coAdminMemberIds !== undefined)
    payload.co_admin_member_ids = patch.coAdminMemberIds;
  if (patch.inviteCode !== undefined) payload.invite_code = patch.inviteCode;

  const { error } = await supabase
    .from('groups')
    .update(payload)
    .eq('id', groupId);
  if (error) throw error;
}

export async function updateMemberProfileInSupabase(
  memberId: string,
  patch: {
    displayName?: string;
    phone?: string | null;
    avatarUrl?: string | null;
  },
): Promise<void> {
  if (!supabase) return;
  const payload: Record<string, unknown> = {};
  if (patch.displayName !== undefined) payload.display_name = patch.displayName;
  if (patch.phone !== undefined) payload.phone = patch.phone;
  if (patch.avatarUrl !== undefined) payload.avatar_url = patch.avatarUrl;

  const { error } = await supabase
    .from('group_members')
    .update(payload)
    .eq('id', memberId);
  if (error) throw error;
}

export async function updateMemberAvatarInSupabase(
  memberId: string,
  avatarUrl: string | undefined,
): Promise<void> {
  await updateMemberProfileInSupabase(memberId, {
    avatarUrl: avatarUrl ?? null,
  });
}

export async function insertGroupMemberInSupabase(
  member: Pick<GroupMember, 'id' | 'groupId' | 'displayName' | 'phone'>,
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('group_members').insert({
    id: member.id,
    group_id: member.groupId,
    user_id: null,
    display_name: member.displayName,
    phone: member.phone ?? null,
    role: 'member',
  });
  if (error) throw error;
}

export async function markMemberLeftInSupabase(memberId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('group_members')
    .update({ left_at: new Date().toISOString() })
    .eq('id', memberId);
  if (error) throw error;
}
