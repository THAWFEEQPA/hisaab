import type {
  DubaiDate,
  ExpenseCategory,
  ExpenseEntry,
  Fils,
  GroupLedgerSummary,
  GroupMember,
  MoneyEntry,
} from '../types/hisaab';
import {
  formatWeekRangeLabel,
  getPreviousWeekRange,
  isDateInRange,
  type WeekRange,
} from './dubaiDate';
import { formatAed } from './money';

export interface CategorySpendRow {
  category: ExpenseCategory;
  amountFils: Fils;
  count: number;
  percent: number;
}

export interface ShopSpendRow {
  shop: string;
  amountFils: Fils;
  count: number;
  percent: number;
}

export interface MemberPeriodRow {
  memberId: string;
  displayName: string;
  paidFils: Fils;
  shareFils: Fils;
}

export interface PeriodReport {
  start: DubaiDate;
  end: DubaiDate;
  label: string;
  totalSpendFils: Fils;
  previousTotalSpendFils: Fils;
  deltaFils: Fils;
  /** Integer percentage change vs previous period, or null if previous period was 0 */
  deltaPercent: number | null;
  expenseCount: number;
  perPersonAverageFils: Fils;
  memberBreakdown: MemberPeriodRow[];
  byCategory: CategorySpendRow[];
  byShop: ShopSpendRow[];
  expenses: ExpenseEntry[];
}

export function getMonthRange(yearMonth: string): {
  start: DubaiDate;
  end: DubaiDate;
  label: string;
  previousYearMonth: string;
} {
  const [yStr, mStr] = yearMonth.split('-');
  const year = Number.parseInt(yStr, 10);
  const month = Number.parseInt(mStr, 10); // 1..12

  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const start = `${year}-${String(month).padStart(2, '0')}-01`;
  const end = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

  const monthNames = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  const label = `${monthNames[month - 1]} ${year}`;

  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const previousYearMonth = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;

  return { start, end, label, previousYearMonth };
}

export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const [yStr, mStr] = yearMonth.split('-');
  const dt = new Date(
    Date.UTC(Number.parseInt(yStr, 10), Number.parseInt(mStr, 10) - 1 + deltaMonths, 1),
  );
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function buildPeriodReport(
  members: GroupMember[],
  entries: MoneyEntry[],
  start: DubaiDate,
  end: DubaiDate,
  label: string,
  prevStart: DubaiDate,
  prevEnd: DubaiDate,
): PeriodReport {
  const activeExpenses = entries.filter(
    (e): e is ExpenseEntry => e.type === 'expense' && e.deletedAt === null,
  );

  const expenses = activeExpenses.filter((e) =>
    isDateInRange(e.entryDate, start, end),
  );
  const prevExpenses = activeExpenses.filter((e) =>
    isDateInRange(e.entryDate, prevStart, prevEnd),
  );

  const totalSpendFils = expenses.reduce((sum, e) => sum + e.amountFils, 0);
  const previousTotalSpendFils = prevExpenses.reduce(
    (sum, e) => sum + e.amountFils,
    0,
  );
  const deltaFils = totalSpendFils - previousTotalSpendFils;
  const deltaPercent =
    previousTotalSpendFils > 0
      ? Math.round((deltaFils * 100) / previousTotalSpendFils)
      : null;

  const activeMembers = members.filter((m) => m.leftAt === null);
  const memberCount = activeMembers.length;
  const perPersonAverageFils =
    memberCount > 0
      ? Math.floor((totalSpendFils + Math.floor(memberCount / 2)) / memberCount)
      : 0;

  // Per-person paid and share in this period
  const memberMap = new Map<string, MemberPeriodRow>();
  for (const m of members) {
    memberMap.set(m.id, {
      memberId: m.id,
      displayName: m.displayName,
      paidFils: 0,
      shareFils: 0,
    });
  }

  const categoryMap = new Map<ExpenseCategory, { amountFils: Fils; count: number }>();
  const shopMap = new Map<string, { amountFils: Fils; count: number }>();

  for (const exp of expenses) {
    if (exp.paidBy.kind === 'member') {
      const row = memberMap.get(exp.paidBy.memberId);
      if (row) row.paidFils += exp.amountFils;
    }

    for (const split of exp.splits) {
      const row = memberMap.get(split.memberId);
      if (row) row.shareFils += split.amountFils;
    }

    const catEntry = categoryMap.get(exp.category) ?? { amountFils: 0, count: 0 };
    catEntry.amountFils += exp.amountFils;
    catEntry.count += 1;
    categoryMap.set(exp.category, catEntry);

    const shopName = exp.shop.trim() || 'Unspecified shop';
    const shopEntry = shopMap.get(shopName) ?? { amountFils: 0, count: 0 };
    shopEntry.amountFils += exp.amountFils;
    shopEntry.count += 1;
    shopMap.set(shopName, shopEntry);
  }

  const byCategory: CategorySpendRow[] = Array.from(categoryMap.entries())
    .map(([category, data]) => ({
      category,
      amountFils: data.amountFils,
      count: data.count,
      percent:
        totalSpendFils > 0
          ? Math.round((data.amountFils * 100) / totalSpendFils)
          : 0,
    }))
    .sort((a, b) => b.amountFils - a.amountFils);

  const byShop: ShopSpendRow[] = Array.from(shopMap.entries())
    .map(([shop, data]) => ({
      shop,
      amountFils: data.amountFils,
      count: data.count,
      percent:
        totalSpendFils > 0
          ? Math.round((data.amountFils * 100) / totalSpendFils)
          : 0,
    }))
    .sort((a, b) => b.amountFils - a.amountFils);

  const memberBreakdown = Array.from(memberMap.values()).filter(
    (row) =>
      activeMembers.some((m) => m.id === row.memberId) ||
      row.paidFils > 0 ||
      row.shareFils > 0,
  );

  return {
    start,
    end,
    label,
    totalSpendFils,
    previousTotalSpendFils,
    deltaFils,
    deltaPercent,
    expenseCount: expenses.length,
    perPersonAverageFils,
    memberBreakdown,
    byCategory,
    byShop,
    expenses,
  };
}

export function buildWeeklyReport(
  members: GroupMember[],
  entries: MoneyEntry[],
  week: WeekRange,
): PeriodReport {
  const prev = getPreviousWeekRange(week.start);
  return buildPeriodReport(
    members,
    entries,
    week.start,
    week.end,
    formatWeekRangeLabel(week.start, week.end),
    prev.start,
    prev.end,
  );
}

export function buildMonthlyReport(
  members: GroupMember[],
  entries: MoneyEntry[],
  yearMonth: string,
): PeriodReport {
  const current = getMonthRange(yearMonth);
  const prev = getMonthRange(current.previousYearMonth);
  return buildPeriodReport(
    members,
    entries,
    current.start,
    current.end,
    current.label,
    prev.start,
    prev.end,
  );
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Generates a RFC 4180 CSV string for the given expenses with exact AED formatting.
 */
export function generateExpensesCsv(
  expenses: ExpenseEntry[],
  getMemberName: (id: string) => string,
): string {
  const header = [
    'Date (Asia/Dubai)',
    'Item',
    'Shop',
    'Category',
    'Paid By',
    'Split Method',
    'Amount (AED)',
    'Amount (Fils)',
    'Note',
  ];

  const rows = expenses.map((exp) => {
    const paidBy =
      exp.paidBy.kind === 'pool'
        ? 'Shared Pool'
        : getMemberName(exp.paidBy.memberId);
    const aedDecimal = formatAed(exp.amountFils, {
      alwaysShowFils: true,
      includeCurrency: false,
    }).replace(/,/g, '');

    return [
      exp.entryDate,
      exp.title,
      exp.shop,
      exp.category,
      paidBy,
      exp.splitMethod,
      aedDecimal,
      String(exp.amountFils),
      exp.note ?? '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [header.join(','), ...rows].join('\n');
}

/**
 * Generates a concise WhatsApp-friendly weekly summary message.
 */
export function generateShareableSummary(
  groupName: string,
  report: PeriodReport,
  ledger: GroupLedgerSummary,
  getMemberName: (id: string) => string,
): string {
  const lines: string[] = [
    `Hisaab Summary — ${groupName}`,
    `Period: ${report.label}`,
    `Total spend: ${formatAed(report.totalSpendFils)} (${report.expenseCount} expenses)`,
    `Per-person avg: ${formatAed(report.perPersonAverageFils)}`,
  ];

  if (report.previousTotalSpendFils > 0) {
    const dir = report.deltaFils >= 0 ? '+' : '-';
    const pct =
      report.deltaPercent !== null ? ` (${dir}${Math.abs(report.deltaPercent)}%)` : '';
    lines.push(
      `Vs previous period: ${dir}${formatAed(Math.abs(report.deltaFils))}${pct}`,
    );
  }

  if (report.byCategory.length > 0) {
    lines.push('');
    lines.push('By category:');
    for (const row of report.byCategory.slice(0, 4)) {
      lines.push(`• ${row.category}: ${formatAed(row.amountFils)} (${row.percent}%)`);
    }
  }

  lines.push('');
  lines.push(`Pool cash: ${formatAed(ledger.poolCashFils)}`);

  if (ledger.settleUpTransfers.length > 0) {
    lines.push('Settle up:');
    for (const t of ledger.settleUpTransfers) {
      lines.push(
        `• ${getMemberName(t.fromMemberId)} → ${getMemberName(t.toMemberId)}: ${formatAed(t.amountFils)}`,
      );
    }
  } else {
    lines.push('Everyone is settled up!');
  }

  return lines.join('\n');
}
