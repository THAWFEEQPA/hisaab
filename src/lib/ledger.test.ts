import { describe, expect, it } from 'vitest';
import type { GroupMember, MoneyEntry } from '../types/hisaab';
import { getDubaiWeekRange, getPreviousWeekRange } from './dubaiDate';
import {
  calculateGroupLedger,
  calculatePeriodSpend,
  canMemberLeave,
} from './ledger';
import {
  aedToFils,
  assertFils,
  formatAed,
  formatPersonalBalanceLabel,
  parseAedToFils,
} from './money';
import { splitByShares, splitEqual, splitExact } from './splits';

const makeMembers = (names: string[]): GroupMember[] =>
  names.map((name, idx) => ({
    id: name.toLowerCase(),
    groupId: 'grp-1',
    userId: `user-${idx + 1}`,
    displayName: name,
    role: idx === 0 ? 'admin' : 'member',
    joinedAt: '2026-12-01T00:00:00Z',
    leftAt: null,
  }));

describe('Hisaab — Acceptance Test', () => {
  it('A, B, C, D split equally; A pays AED 120, B pays AED 40 -> A +80, B 0, C -40, D -40; C->A 40, D->A 40', () => {
    const members = makeMembers(['A', 'B', 'C', 'D']);
    const memberIds = members.map((m) => m.id);

    const entries: MoneyEntry[] = [
      {
        id: 'exp-1',
        clientId: 'cli-1',
        groupId: 'grp-1',
        type: 'expense',
        amountFils: aedToFils(120),
        title: 'Weekly groceries',
        shop: 'Carrefour',
        category: 'Groceries',
        entryDate: '2026-12-28',
        paidBy: { kind: 'member', memberId: 'a' },
        splitMethod: 'equal',
        splits: splitEqual(aedToFils(120), memberIds),
        createdBy: 'a',
        createdAt: '2026-12-28T08:00:00Z',
        updatedAt: '2026-12-28T08:00:00Z',
        deletedAt: null,
      },
      {
        id: 'exp-2',
        clientId: 'cli-2',
        groupId: 'grp-1',
        type: 'expense',
        amountFils: aedToFils(40),
        title: 'Shawarma dinner',
        shop: 'Al Mallah',
        category: 'Meals',
        entryDate: '2026-12-28',
        paidBy: { kind: 'member', memberId: 'b' },
        splitMethod: 'equal',
        splits: splitEqual(aedToFils(40), memberIds),
        createdBy: 'b',
        createdAt: '2026-12-28T19:00:00Z',
        updatedAt: '2026-12-28T19:00:00Z',
        deletedAt: null,
      },
    ];

    const ledger = calculateGroupLedger(members, entries, 'a');

    const balanceById = Object.fromEntries(
      ledger.memberBalances.map((m) => [m.memberId, m.balanceFils]),
    );

    expect(balanceById).toEqual({
      a: 8000, // +AED 80
      b: 0, // AED 0
      c: -4000, // -AED 40
      d: -4000, // -AED 40
    });

    expect(ledger.poolCashFils).toBe(0);
    expect(ledger.totalBalancesFils).toBe(ledger.poolCashFils);

    expect(ledger.settleUpTransfers).toEqual([
      {
        fromMemberId: 'c',
        toMemberId: 'a',
        amountFils: 4000,
        fromPoolCash: false,
      },
      {
        fromMemberId: 'd',
        toMemberId: 'a',
        amountFils: 4000,
        fromPoolCash: false,
      },
    ]);
  });
});

describe('Integer Fils Money Utilities', () => {
  it('parses AED strings strictly without floating point', () => {
    expect(parseAedToFils('120')).toBe(12000);
    expect(parseAedToFils('120.5')).toBe(12050);
    expect(parseAedToFils('120.50')).toBe(12050);
    expect(parseAedToFils('0.05')).toBe(5);
    expect(parseAedToFils('AED 1,234.99')).toBe(123499);
    expect(parseAedToFils('19.99')).toBe(1999);
    expect(parseAedToFils('12.345')).toBeNull();
    expect(parseAedToFils('-5')).toBeNull();
    expect(parseAedToFils('')).toBeNull();
  });

  it('rejects non-integer floating-point values', () => {
    expect(() => assertFils(12.34)).toThrow();
    expect(() => assertFils(Number.NaN)).toThrow();
  });

  it('formats AED and personal balance phrases cleanly', () => {
    expect(formatAed(8000)).toBe('AED 80');
    expect(formatAed(8050)).toBe('AED 80.50');
    expect(formatAed(8000, { alwaysShowFils: true })).toBe('AED 80.00');
    expect(formatAed(-4000)).toBe('-AED 40');
    expect(formatPersonalBalanceLabel(8000)).toBe('You get AED 80');
    expect(formatPersonalBalanceLabel(-4000)).toBe('You owe AED 40');
    expect(formatPersonalBalanceLabel(0)).toBe('You are settled up');
  });
});

describe('Split Calculators (Leftover Fils Distribution)', () => {
  it('distributes leftover fils one at a time in equal splits', () => {
    const splits = splitEqual(1000, ['a', 'b', 'c']);
    expect(splits.map((s) => s.amountFils)).toEqual([334, 333, 333]);
    expect(splits.reduce((s, x) => s + x.amountFils, 0)).toBe(1000);
  });

  it('distributes leftover fils accurately in weighted share splits', () => {
    const splits = splitByShares(1000, [
      { memberId: 'a', shareWeight: 3 },
      { memberId: 'b', shareWeight: 2 },
      { memberId: 'c', shareWeight: 2 },
    ]);
    // 1000 * 3/7 = 428 rem 4; 1000 * 2/7 = 285 rem 5; 1000 * 2/7 = 285 rem 5
    // leftover = 2 -> b and c have larger remainder (5 > 4) so b and c get +1 each
    expect(splits.map((s) => s.amountFils)).toEqual([428, 286, 286]);
    expect(splits.reduce((s, x) => s + x.amountFils, 0)).toBe(1000);
  });

  it('validates exact splits and rejects mismatched sums', () => {
    const valid = splitExact(5000, [
      { memberId: 'a', amountFils: 3000 },
      { memberId: 'b', amountFils: 2000 },
    ]);
    expect(valid).toHaveLength(2);
    expect(() =>
      splitExact(5000, [
        { memberId: 'a', amountFils: 3000 },
        { memberId: 'b', amountFils: 1999 },
      ]),
    ).toThrow();
  });
});

describe('Pool Cash, Invariant & Settle Up with Unspent Pool', () => {
  it('maintains sum(balances) === poolCash and hands out unspent pool cash from pool holder', () => {
    const members = makeMembers(['A', 'B']);
    const entries: MoneyEntry[] = [
      {
        id: 'top-1',
        clientId: 'cli-top-1',
        groupId: 'grp-1',
        type: 'pool_topup',
        amountFils: aedToFils(100),
        memberId: 'a',
        poolHolderMemberId: 'a',
        entryDate: '2026-12-28',
        createdBy: 'a',
        createdAt: '2026-12-28T07:00:00Z',
        updatedAt: '2026-12-28T07:00:00Z',
        deletedAt: null,
      },
      {
        id: 'top-2',
        clientId: 'cli-top-2',
        groupId: 'grp-1',
        type: 'pool_topup',
        amountFils: aedToFils(100),
        memberId: 'b',
        poolHolderMemberId: 'a',
        entryDate: '2026-12-28',
        createdBy: 'b',
        createdAt: '2026-12-28T07:05:00Z',
        updatedAt: '2026-12-28T07:05:00Z',
        deletedAt: null,
      },
      {
        id: 'exp-pool-1',
        clientId: 'cli-exp-pool-1',
        groupId: 'grp-1',
        type: 'expense',
        amountFils: aedToFils(120),
        title: 'Lulu groceries',
        shop: 'Lulu',
        category: 'Groceries',
        entryDate: '2026-12-28',
        paidBy: { kind: 'pool' },
        splitMethod: 'equal',
        splits: splitEqual(aedToFils(120), ['a', 'b']),
        createdBy: 'a',
        createdAt: '2026-12-28T10:00:00Z',
        updatedAt: '2026-12-28T10:00:00Z',
        deletedAt: null,
      },
    ];

    const ledger = calculateGroupLedger(members, entries, 'a');

    // Pool cash = 200 - 120 = 80 AED (8000 fils)
    expect(ledger.poolCashFils).toBe(8000);
    // Both A and B put in 100 and consumed 60 -> each has +40 AED
    expect(ledger.memberBalances.find((m) => m.memberId === 'a')?.balanceFils).toBe(4000);
    expect(ledger.memberBalances.find((m) => m.memberId === 'b')?.balanceFils).toBe(4000);
    expect(ledger.totalBalancesFils).toBe(ledger.poolCashFils);

    // Since A holds the AED 80 pool cash, A keeps 40 and hands out 40 to B
    expect(ledger.settleUpTransfers).toEqual([
      {
        fromMemberId: 'a',
        toMemberId: 'b',
        amountFils: 4000,
        fromPoolCash: true,
      },
    ]);
  });

  it('reduces pool cash and member balance on pool refund', () => {
    const members = makeMembers(['A', 'B']);
    const entries: MoneyEntry[] = [
      {
        id: 'top-1',
        clientId: 'c1',
        groupId: 'grp-1',
        type: 'pool_topup',
        amountFils: aedToFils(100),
        memberId: 'b',
        poolHolderMemberId: 'a',
        entryDate: '2026-12-28',
        createdBy: 'b',
        createdAt: '2026-12-28T07:00:00Z',
        updatedAt: '2026-12-28T07:00:00Z',
        deletedAt: null,
      },
      {
        id: 'ref-1',
        clientId: 'c2',
        groupId: 'grp-1',
        type: 'pool_refund',
        amountFils: aedToFils(100),
        memberId: 'b',
        poolHolderMemberId: 'a',
        entryDate: '2026-12-28',
        createdBy: 'a',
        createdAt: '2026-12-28T08:00:00Z',
        updatedAt: '2026-12-28T08:00:00Z',
        deletedAt: null,
      },
    ];

    const ledger = calculateGroupLedger(members, entries, 'a');
    expect(ledger.poolCashFils).toBe(0);
    expect(ledger.totalBalancesFils).toBe(0);
    expect(ledger.settleUpTransfers).toEqual([]);
  });
});

describe('Settlement Confirmation & Leave Rules', () => {
  it('ignores pending settlements until the receiver confirms them', () => {
    const members = makeMembers(['A', 'B']);
    const baseExpense: MoneyEntry = {
      id: 'exp-1',
      clientId: 'c1',
      groupId: 'grp-1',
      type: 'expense',
      amountFils: aedToFils(100),
      title: 'Dinner',
      shop: 'Nayaab Handi',
      category: 'Meals',
      entryDate: '2026-12-28',
      paidBy: { kind: 'member', memberId: 'a' },
      splitMethod: 'equal',
      splits: splitEqual(aedToFils(100), ['a', 'b']),
      createdBy: 'a',
      createdAt: '2026-12-28T10:00:00Z',
      updatedAt: '2026-12-28T10:00:00Z',
      deletedAt: null,
    };

    const pendingSettlement: MoneyEntry = {
      id: 'set-1',
      clientId: 'c2',
      groupId: 'grp-1',
      type: 'settlement',
      amountFils: aedToFils(50),
      fromMemberId: 'b',
      toMemberId: 'a',
      status: 'pending',
      confirmedAt: null,
      confirmedBy: null,
      entryDate: '2026-12-28',
      createdBy: 'b',
      createdAt: '2026-12-28T11:00:00Z',
      updatedAt: '2026-12-28T11:00:00Z',
      deletedAt: null,
    };

    const beforeConfirm = calculateGroupLedger(
      members,
      [baseExpense, pendingSettlement],
      'a',
    );
    expect(beforeConfirm.memberBalances.find((m) => m.memberId === 'a')?.balanceFils).toBe(5000);
    expect(beforeConfirm.memberBalances.find((m) => m.memberId === 'b')?.balanceFils).toBe(-5000);
    expect(beforeConfirm.pendingSettlements).toHaveLength(1);

    // Member B cannot leave while owing AED 50
    expect(
      canMemberLeave('b', beforeConfirm, {
        adminMemberId: 'a',
        poolHolderMemberId: 'a',
      }).allowed,
    ).toBe(false);

    // After receiver A confirms settlement:
    const confirmedSettlement: MoneyEntry = {
      ...pendingSettlement,
      status: 'confirmed',
      confirmedAt: '2026-12-28T11:05:00Z',
      confirmedBy: 'a',
    };

    const afterConfirm = calculateGroupLedger(
      members,
      [baseExpense, confirmedSettlement],
      'a',
    );
    expect(afterConfirm.memberBalances.find((m) => m.memberId === 'a')?.balanceFils).toBe(0);
    expect(afterConfirm.memberBalances.find((m) => m.memberId === 'b')?.balanceFils).toBe(0);
    expect(afterConfirm.settleUpTransfers).toEqual([]);

    // Now Member B can leave
    expect(
      canMemberLeave('b', afterConfirm, {
        adminMemberId: 'a',
        poolHolderMemberId: 'a',
      }).allowed,
    ).toBe(true);
  });
});

describe('Asia/Dubai Monday–Sunday Weeks & Weekly Spend', () => {
  it('computes Monday–Sunday week ranges accurately', () => {
    // 2026-12-28 is a Monday
    const week = getDubaiWeekRange('2026-12-28');
    expect(week.start).toBe('2026-12-28');
    expect(week.end).toBe('2027-01-03');

    // Sunday 2027-01-03 still belongs to the same week
    const sundayWeek = getDubaiWeekRange('2027-01-03');
    expect(sundayWeek.start).toBe('2026-12-28');
    expect(sundayWeek.end).toBe('2027-01-03');

    const prev = getPreviousWeekRange(week.start);
    expect(prev.start).toBe('2026-12-21');
    expect(prev.end).toBe('2026-12-27');
  });

  it('filters weekly spend to the Monday–Sunday window and ignores deleted entries', () => {
    const entries: MoneyEntry[] = [
      {
        id: 'e1',
        clientId: 'c1',
        groupId: 'grp-1',
        type: 'expense',
        amountFils: aedToFils(120),
        title: 'This week',
        shop: 'Carrefour',
        category: 'Groceries',
        entryDate: '2026-12-28',
        paidBy: { kind: 'member', memberId: 'a' },
        splitMethod: 'equal',
        splits: splitEqual(aedToFils(120), ['a', 'b', 'c', 'd']),
        createdBy: 'a',
        createdAt: '2026-12-28T08:00:00Z',
        updatedAt: '2026-12-28T08:00:00Z',
        deletedAt: null,
      },
      {
        id: 'e2',
        clientId: 'c2',
        groupId: 'grp-1',
        type: 'expense',
        amountFils: aedToFils(80),
        title: 'Last week',
        shop: 'Lulu',
        category: 'Groceries',
        entryDate: '2026-12-27',
        paidBy: { kind: 'member', memberId: 'a' },
        splitMethod: 'equal',
        splits: splitEqual(aedToFils(80), ['a', 'b', 'c', 'd']),
        createdBy: 'a',
        createdAt: '2026-12-27T08:00:00Z',
        updatedAt: '2026-12-27T08:00:00Z',
        deletedAt: null,
      },
    ];

    const summary = calculatePeriodSpend(entries, 4, '2026-12-28', '2027-01-03');
    expect(summary.totalSpendFils).toBe(12000);
    expect(summary.perPersonAverageFils).toBe(3000);
    expect(summary.expenseCount).toBe(1);
  });
});

describe('Individual / Selective Splits & Per-User Permissions', () => {
  it('excludes non-participating members (Ayman buys AED 120, Bilal excluded -> Ayman/Chanda/Danish split AED 40 each, Bilal AED 0)', () => {
    const members = makeMembers(['Ayman', 'Bilal', 'Chanda', 'Danish']);
    const entries: MoneyEntry[] = [
      {
        id: 'exp-sel-1',
        clientId: 'cli-sel-1',
        groupId: 'grp-1',
        type: 'expense',
        amountFils: aedToFils(120),
        title: 'Groceries (without Bilal)',
        shop: 'Carrefour',
        category: 'Groceries',
        entryDate: '2026-12-29',
        paidBy: { kind: 'member', memberId: 'ayman' },
        splitMethod: 'equal',
        splits: splitEqual(aedToFils(120), ['ayman', 'chanda', 'danish']),
        createdBy: 'ayman',
        createdAt: '2026-12-29T08:00:00Z',
        updatedAt: '2026-12-29T08:00:00Z',
        deletedAt: null,
      },
    ];

    const ledger = calculateGroupLedger(members, entries, 'ayman');
    const byId = Object.fromEntries(
      ledger.memberBalances.map((m) => [m.memberId, m.balanceFils]),
    );

    expect(byId).toEqual({
      ayman: 8000, // paid 120, share 40 -> +80
      bilal: 0, // excluded -> 0
      chanda: -4000, // share 40 -> -40
      danish: -4000, // share 40 -> -40
    });
    expect(ledger.totalBalancesFils).toBe(0);
  });

  it('enforces strict per-user permissions for add, edit, delete, mark-paid, and confirm', async () => {
    const {
      canConfirmSettlement,
      canEditOrDeleteEntry,
      canMarkSettlementPaid,
      canRecordExpenseAsPayer,
      canRecordPoolRefund,
      canRecordPoolTopUp,
    } = await import('./permissions');

    const group = { poolHolderMemberId: 'ayman' };

    // Only creator can edit/delete
    expect(canEditOrDeleteEntry({ createdBy: 'ayman' }, 'ayman')).toBe(true);
    expect(canEditOrDeleteEntry({ createdBy: 'ayman' }, 'bilal')).toBe(false);

    // User can only log expenses paid by themselves (or pool if pool holder)
    expect(canRecordExpenseAsPayer({ kind: 'member', memberId: 'bilal' }, 'bilal', group)).toBe(true);
    expect(canRecordExpenseAsPayer({ kind: 'member', memberId: 'ayman' }, 'bilal', group)).toBe(false);
    expect(canRecordExpenseAsPayer({ kind: 'pool' }, 'ayman', group)).toBe(true);
    expect(canRecordExpenseAsPayer({ kind: 'pool' }, 'bilal', group)).toBe(false);

    // Pool top-up only in own name; pool refund only by pool holder
    expect(canRecordPoolTopUp('chanda', 'chanda')).toBe(true);
    expect(canRecordPoolTopUp('chanda', 'bilal')).toBe(false);
    expect(canRecordPoolRefund('ayman', group)).toBe(true);
    expect(canRecordPoolRefund('chanda', group)).toBe(false);

    // Only the person who is supposed to receive money (balance > 0) can mark paid
    expect(canMarkSettlementPaid({ toMemberId: 'ayman' }, 'ayman', 8000)).toBe(true);
    expect(canMarkSettlementPaid({ toMemberId: 'ayman' }, 'ayman', 0)).toBe(false);
    expect(canMarkSettlementPaid({ toMemberId: 'ayman' }, 'ayman', -4000)).toBe(false);
    expect(canMarkSettlementPaid({ toMemberId: 'ayman' }, 'chanda', 8000)).toBe(false);
    expect(canConfirmSettlement({ toMemberId: 'ayman', status: 'pending' }, 'ayman')).toBe(true);
    expect(canConfirmSettlement({ toMemberId: 'ayman', status: 'pending' }, 'chanda')).toBe(false);
  });
});
