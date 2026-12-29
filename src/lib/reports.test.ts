import { describe, expect, it } from 'vitest';
import type { GroupMember, MoneyEntry } from '../types/hisaab';
import { getDubaiWeekRange } from './dubaiDate';
import { calculateGroupLedger } from './ledger';
import { aedToFils } from './money';
import {
  buildMonthlyReport,
  buildWeeklyReport,
  generateExpensesCsv,
  generateShareableSummary,
} from './reports';
import { splitEqual } from './splits';

const members: GroupMember[] = ['Ayman', 'Bilal', 'Chanda', 'Danish'].map(
  (name, idx) => ({
    id: `m-${idx + 1}`,
    groupId: 'grp-1',
    userId: `u-${idx + 1}`,
    displayName: name,
    role: idx === 0 ? 'admin' : 'member',
    joinedAt: '2026-12-01T00:00:00Z',
    leftAt: null,
  }),
);

const allIds = members.map((m) => m.id);
const getName = (id: string) =>
  members.find((m) => m.id === id)?.displayName ?? 'Member';

const sampleEntries: MoneyEntry[] = [
  {
    id: 'e-this-1',
    clientId: 'c1',
    groupId: 'grp-1',
    type: 'expense',
    amountFils: aedToFils(120),
    title: 'Weekly groceries',
    shop: 'Carrefour',
    category: 'Groceries',
    entryDate: '2026-12-28',
    paidBy: { kind: 'member', memberId: 'm-1' },
    splitMethod: 'equal',
    splits: splitEqual(aedToFils(120), allIds),
    createdBy: 'm-1',
    createdAt: '2026-12-28T08:00:00Z',
    updatedAt: '2026-12-28T08:00:00Z',
    deletedAt: null,
  },
  {
    id: 'e-this-2',
    clientId: 'c2',
    groupId: 'grp-1',
    type: 'expense',
    amountFils: aedToFils(40),
    title: 'Shawarma, karak',
    shop: 'Al Mallah',
    category: 'Meals',
    entryDate: '2026-12-28',
    paidBy: { kind: 'member', memberId: 'm-2' },
    splitMethod: 'equal',
    splits: splitEqual(aedToFils(40), allIds),
    createdBy: 'm-2',
    createdAt: '2026-12-28T19:00:00Z',
    updatedAt: '2026-12-28T19:00:00Z',
    deletedAt: null,
  },
  {
    id: 'e-last-week',
    clientId: 'c3',
    groupId: 'grp-1',
    type: 'expense',
    amountFils: aedToFils(100),
    title: 'Last week groceries',
    shop: 'Lulu',
    category: 'Groceries',
    entryDate: '2026-12-24',
    paidBy: { kind: 'member', memberId: 'm-1' },
    splitMethod: 'equal',
    splits: splitEqual(aedToFils(100), allIds),
    createdBy: 'm-1',
    createdAt: '2026-12-24T12:00:00Z',
    updatedAt: '2026-12-24T12:00:00Z',
    deletedAt: null,
  },
];

describe('Reports Engine (Weekly, Monthly, CSV, Shareable Summary)', () => {
  it('computes weekly totals, last-week comparison, category & shop breakdowns', () => {
    const week = getDubaiWeekRange('2026-12-28');
    const report = buildWeeklyReport(members, sampleEntries, week);

    expect(report.totalSpendFils).toBe(16000);
    expect(report.previousTotalSpendFils).toBe(10000);
    expect(report.deltaFils).toBe(6000);
    expect(report.deltaPercent).toBe(60);
    expect(report.perPersonAverageFils).toBe(4000);

    expect(report.byCategory).toEqual([
      { category: 'Groceries', amountFils: 12000, count: 1, percent: 75 },
      { category: 'Meals', amountFils: 4000, count: 1, percent: 25 },
    ]);

    expect(report.byShop.map((s) => s.shop)).toEqual([
      'Carrefour',
      'Al Mallah',
    ]);
  });

  it('computes monthly totals across all December 2026 expenses', () => {
    const report = buildMonthlyReport(members, sampleEntries, '2026-12');
    expect(report.totalSpendFils).toBe(26000);
    expect(report.expenseCount).toBe(3);
  });

  it('generates properly escaped CSV and WhatsApp shareable summary', () => {
    const week = getDubaiWeekRange('2026-12-28');
    const report = buildWeeklyReport(members, sampleEntries, week);
    const csv = generateExpensesCsv(report.expenses, getName);

    expect(csv).toContain('Date (Asia/Dubai),Item,Shop,Category,Paid By');
    // Title with comma must be RFC 4180 quoted
    expect(csv).toContain('"Shawarma, karak"');
    expect(csv).toContain('120.00,12000');

    const ledger = calculateGroupLedger(members, sampleEntries, 'm-1');
    const summary = generateShareableSummary(
      'Marina Flatmates',
      report,
      ledger,
      getName,
    );
    expect(summary).toContain('Hisaab Summary — Marina Flatmates');
    expect(summary).toContain('Total spend: AED 160 (2 expenses)');
    expect(summary).toContain('Vs previous period: +AED 60 (+60%)');
    expect(summary).toContain('Settle up:');
  });
});
