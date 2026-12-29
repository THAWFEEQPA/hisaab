import type {
  EntryAuditLog,
  Group,
  GroupMember,
  MoneyEntry,
} from '../types/hisaab';
import { getTodayDubai } from '../lib/dubaiDate';
import { aedToFils } from '../lib/money';
import { splitEqual } from '../lib/splits';

export function createSeedState(): {
  group: Group;
  members: GroupMember[];
  entries: MoneyEntry[];
  auditLogs: EntryAuditLog[];
} {
  const today = getTodayDubai();

  const group: Group = {
    id: 'grp-marina-1',
    name: 'Marina Flatmates',
    inviteCode: 'MARINA26',
    adminMemberId: 'm-a',
    coAdminMemberIds: [],
    poolHolderMemberId: 'm-a',
    weeklyBudgetFils: aedToFils(600),
    budgetAlertPercent: 80,
    createdAt: '2026-12-01T08:00:00Z',
  };

  const members: GroupMember[] = [
    {
      id: 'm-a',
      groupId: group.id,
      userId: 'u-a',
      displayName: 'Ayman',
      phone: '+971501112233',
      role: 'admin',
      joinedAt: '2026-12-01T08:00:00Z',
      leftAt: null,
    },
    {
      id: 'm-b',
      groupId: group.id,
      userId: 'u-b',
      displayName: 'Bilal',
      phone: '+971502223344',
      role: 'member',
      joinedAt: '2026-12-01T08:05:00Z',
      leftAt: null,
    },
    {
      id: 'm-c',
      groupId: group.id,
      userId: 'u-c',
      displayName: 'Chanda',
      phone: '+971503334455',
      role: 'member',
      joinedAt: '2026-12-01T08:10:00Z',
      leftAt: null,
    },
    {
      id: 'm-d',
      groupId: group.id,
      userId: 'u-d',
      displayName: 'Danish',
      phone: '+971504445566',
      role: 'member',
      joinedAt: '2026-12-01T08:15:00Z',
      leftAt: null,
    },
  ];

  const allIds = members.map((m) => m.id);

  // Seeded with the acceptance test scenario:
  // Ayman pays AED 120, Bilal pays AED 40, split equally among 4:
  // Ayman +AED 80, Bilal AED 0, Chanda -AED 40, Danish -AED 40
  const entries: MoneyEntry[] = [
    {
      id: 'ent-1',
      clientId: 'seed-client-1',
      groupId: group.id,
      type: 'expense',
      amountFils: aedToFils(120),
      title: 'Weekly groceries',
      shop: 'Carrefour',
      category: 'Groceries',
      entryDate: today,
      paidBy: { kind: 'member', memberId: 'm-a' },
      splitMethod: 'equal',
      splits: splitEqual(aedToFils(120), allIds),
      note: 'Milk, eggs, chicken, veggies & water',
      createdBy: 'm-a',
      createdAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
      updatedAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
      deletedAt: null,
    },
    {
      id: 'ent-2',
      clientId: 'seed-client-2',
      groupId: group.id,
      type: 'expense',
      amountFils: aedToFils(40),
      title: 'Shawarma & karak',
      shop: 'Al Mallah',
      category: 'Meals',
      entryDate: today,
      paidBy: { kind: 'member', memberId: 'm-b' },
      splitMethod: 'equal',
      splits: splitEqual(aedToFils(40), allIds),
      note: 'Late evening snacks',
      createdBy: 'm-b',
      createdAt: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
      updatedAt: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
      deletedAt: null,
    },
  ];

  const auditLogs: EntryAuditLog[] = [
    {
      id: 'log-1',
      groupId: group.id,
      entryId: 'ent-1',
      entryType: 'expense',
      action: 'created',
      actorMemberId: 'm-a',
      summary: 'Added Weekly groceries (AED 120) at Carrefour',
      beforeSnapshot: null,
      afterSnapshot: { amountFils: aedToFils(120), title: 'Weekly groceries' },
      createdAt: entries[0].createdAt,
    },
    {
      id: 'log-2',
      groupId: group.id,
      entryId: 'ent-2',
      entryType: 'expense',
      action: 'created',
      actorMemberId: 'm-b',
      summary: 'Added Shawarma & karak (AED 40) at Al Mallah',
      beforeSnapshot: null,
      afterSnapshot: { amountFils: aedToFils(40), title: 'Shawarma & karak' },
      createdAt: entries[1].createdAt,
    },
  ];

  return { group, members, entries, auditLogs };
}
