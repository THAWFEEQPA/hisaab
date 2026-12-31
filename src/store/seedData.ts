import type {
  EntryAuditLog,
  Group,
  GroupMember,
  MoneyEntry,
} from '../types/hisaab';
import { aedToFils } from '../lib/money';

export function createSeedState(): {
  group: Group;
  members: GroupMember[];
  entries: MoneyEntry[];
  auditLogs: EntryAuditLog[];
} {
  const now = new Date().toISOString();

  const group: Group = {
    id: 'grp-hisaab-1',
    name: 'Hisaab Group',
    inviteCode: 'HISAAB26',
    adminMemberId: 'm-1',
    coAdminMemberIds: [],
    poolHolderMemberId: 'm-1',
    weeklyBudgetFils: aedToFils(600),
    budgetAlertPercent: 80,
    createdAt: now,
  };

  const members: GroupMember[] = [
    {
      id: 'm-1',
      groupId: group.id,
      userId: 'u-1',
      displayName: 'Mohammed Muheeth',
      role: 'admin',
      joinedAt: now,
      leftAt: null,
    },
  ];

  return {
    group,
    members,
    entries: [],
    auditLogs: [],
  };
}
