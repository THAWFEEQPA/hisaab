import { describe, expect, it } from 'vitest';
import { calculateGroupLedger } from './ledger';
import { aedToFils } from './money';
import {
  MAX_CO_ADMINS,
  canEditMemberName,
  canRemoveMember,
  canToggleCoAdmin,
  isGroupAdmin,
} from './permissions';
import type { Group, GroupMember } from '../types/hisaab';

function makeMembers(count = 6): GroupMember[] {
  const names = ['Ayman', 'Bilal', 'Chanda', 'Dhanish', 'Ehsan', 'Faris'];
  return names.slice(0, count).map((name, i) => ({
    id: `m-${i + 1}`,
    groupId: 'grp-1',
    userId: `u-${i + 1}`,
    displayName: name,
    role: i === 0 ? 'admin' : 'member',
    joinedAt: '2026-12-01T08:00:00Z',
    leftAt: null,
  }));
}

function makeGroup(overrides: Partial<Group> = {}): Group {
  return {
    id: 'grp-1',
    name: 'Marina Flatmates',
    inviteCode: 'MARINA26',
    adminMemberId: 'm-1',
    coAdminMemberIds: [],
    poolHolderMemberId: 'm-1',
    weeklyBudgetFils: aedToFils(600),
    budgetAlertPercent: 80,
    createdAt: '2026-12-01T08:00:00Z',
    ...overrides,
  };
}

describe('Settings permissions: multi-admin, name editing, and member removal', () => {
  it('allows everyone to edit their own name, and admins to edit any name', () => {
    const group = makeGroup({ coAdminMemberIds: ['m-2'] });

    // Primary admin can edit anyone
    expect(canEditMemberName('m-1', 'm-3', group)).toBe(true);
    // Co-admin can edit anyone
    expect(canEditMemberName('m-2', 'm-3', group)).toBe(true);
    // Regular member can edit their own name
    expect(canEditMemberName('m-3', 'm-3', group)).toBe(true);
    // Regular member cannot edit another member's name
    expect(canEditMemberName('m-3', 'm-4', group)).toBe(false);
  });

  it('allows admins to assign up to 3 co-admins and blocks a 4th', () => {
    const group = makeGroup({ coAdminMemberIds: ['m-2', 'm-3'] });

    expect(isGroupAdmin('m-1', group)).toBe(true);
    expect(isGroupAdmin('m-2', group)).toBe(true);
    expect(isGroupAdmin('m-4', group)).toBe(false);

    // 3rd co-admin is allowed
    expect(canToggleCoAdmin('m-1', 'm-4', group).allowed).toBe(true);

    // Once 3 co-admins exist, adding a 4th is blocked
    const fullGroup = makeGroup({ coAdminMemberIds: ['m-2', 'm-3', 'm-4'] });
    expect(fullGroup.coAdminMemberIds).toHaveLength(MAX_CO_ADMINS);
    const fourthAttempt = canToggleCoAdmin('m-1', 'm-5', fullGroup);
    expect(fourthAttempt.allowed).toBe(false);
    expect(fourthAttempt.reason).toContain('3');

    // Demoting an existing co-admin is still allowed
    expect(canToggleCoAdmin('m-1', 'm-2', fullGroup).allowed).toBe(true);

    // Primary admin cannot be demoted
    expect(canToggleCoAdmin('m-2', 'm-1', fullGroup).allowed).toBe(false);

    // Non-admin cannot promote
    expect(canToggleCoAdmin('m-5', 'm-6', group).allowed).toBe(false);
  });

  it('allows admins to remove a settled member and blocks unsettled or primary admin', () => {
    const members = makeMembers(4);
    const group = makeGroup({ coAdminMemberIds: ['m-2'] });

    // All balances are 0 initially
    const settledLedger = calculateGroupLedger(members, [], group.poolHolderMemberId);

    // Primary admin and co-admin can remove m-3 (balance === 0)
    expect(canRemoveMember('m-1', 'm-3', group, settledLedger).allowed).toBe(true);
    expect(canRemoveMember('m-2', 'm-3', group, settledLedger).allowed).toBe(true);

    // Non-admin cannot remove anyone
    expect(canRemoveMember('m-3', 'm-4', group, settledLedger).allowed).toBe(false);

    // Primary admin cannot be removed
    expect(canRemoveMember('m-2', 'm-1', group, settledLedger).allowed).toBe(false);

    // Unsettled member cannot be removed
    const unsettledLedger = calculateGroupLedger(
      members,
      [
        {
          id: 'e-1',
          clientId: 'c-1',
          groupId: 'grp-1',
          type: 'expense',
          amountFils: aedToFils(40),
          title: 'Groceries',
          shop: 'Carrefour',
          category: 'Groceries',
          entryDate: '2026-12-28',
          paidBy: { kind: 'member', memberId: 'm-1' },
          splitMethod: 'equal',
          splits: [
            { memberId: 'm-1', amountFils: aedToFils(20) },
            { memberId: 'm-3', amountFils: aedToFils(20) },
          ],
          createdBy: 'm-1',
          createdAt: '2026-12-28T10:00:00Z',
          updatedAt: '2026-12-28T10:00:00Z',
          deletedAt: null,
        },
      ],
      group.poolHolderMemberId,
    );
    const blocked = canRemoveMember('m-1', 'm-3', group, unsettledLedger);
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toContain('AED 0.00');
  });
});
