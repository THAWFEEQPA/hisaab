import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  MessageCircle,
  Share2,
  Store,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { MemberAvatar } from './MemberAvatar';
import {
  addDays,
  getDubaiWeekRange,
  getTodayDubai,
} from '../lib/dubaiDate';
import { formatAed } from '../lib/money';
import {
  buildMonthlyReport,
  buildWeeklyReport,
  generateExpensesCsv,
  generateShareableSummary,
  shiftYearMonth,
} from '../lib/reports';
import { useHisaab } from '../store/HisaabContext';
import { EXPENSE_CATEGORIES } from '../types/hisaab';

interface ReportsScreenProps {
  onNotify: (message: string) => void;
}

export function ReportsScreen({ onNotify }: ReportsScreenProps) {
  const {
    group,
    members,
    entries,
    currentMember,
    ledger,
    currentWeek,
    getMemberName,
  } = useHisaab();

  const [periodMode, setPeriodMode] = useState<'weekly' | 'monthly'>('weekly');
  const [selectedWeekStart, setSelectedWeekStart] = useState(currentWeek.start);
  const [selectedMonth, setSelectedMonth] = useState(() =>
    getTodayDubai().slice(0, 7),
  );

  const selectedWeek = useMemo(
    () => getDubaiWeekRange(selectedWeekStart),
    [selectedWeekStart],
  );

  const report = useMemo(() => {
    if (periodMode === 'weekly') {
      return buildWeeklyReport(members, entries, selectedWeek);
    }
    return buildMonthlyReport(members, entries, selectedMonth);
  }, [periodMode, members, entries, selectedWeek, selectedMonth]);

  const handlePrevPeriod = () => {
    if (periodMode === 'weekly') {
      setSelectedWeekStart((prev) => addDays(prev, -7));
    } else {
      setSelectedMonth((prev) => shiftYearMonth(prev, -1));
    }
  };

  const handleNextPeriod = () => {
    if (periodMode === 'weekly') {
      setSelectedWeekStart((prev) => addDays(prev, 7));
    } else {
      setSelectedMonth((prev) => shiftYearMonth(prev, 1));
    }
  };

  const shareText = useMemo(
    () => generateShareableSummary(group.name, report, ledger, getMemberName),
    [group.name, report, ledger, getMemberName],
  );

  const handleExportCsv = () => {
    const csv = generateExpensesCsv(report.expenses, getMemberName);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safePeriod =
      periodMode === 'weekly' ? selectedWeek.start : selectedMonth;
    a.download = `hisaab-${periodMode}-${safePeriod}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify(`Exported ${report.expenses.length} expenses to CSV`);
  };

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      onNotify('Weekly summary copied for WhatsApp');
    } catch {
      onNotify('Summary ready to share');
    }
  };

  const whatsAppHref = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  const comparisonLabel = periodMode === 'weekly' ? 'last week' : 'last month';

  // Ensure key categories always display cleanly like Stitch
  const categoryRows = useMemo(() => {
    const byMap = new Map(report.byCategory.map((c) => [c.category, c]));
    const primaryOrder = EXPENSE_CATEGORIES.slice(0, 4);
    const extraNonZero = report.byCategory
      .map((c) => c.category)
      .filter((c) => !primaryOrder.includes(c));
    return [...primaryOrder, ...extraNonZero].map((cat) => {
      const found = byMap.get(cat);
      return (
        found ?? {
          category: cat,
          amountFils: 0,
          count: 0,
          percent: 0,
        }
      );
    });
  }, [report.byCategory]);

  return (
    <div className="flex flex-col gap-5">
      {/* Weekly / Monthly Segmented Pills */}
      <div
        className="grid grid-cols-2 gap-1 rounded-2xl bg-[var(--color-surface-muted)] p-1"
        role="tablist"
      >
        <button
          id="reports-tab-weekly"
          type="button"
          role="tab"
          aria-selected={periodMode === 'weekly'}
          onClick={() => setPeriodMode('weekly')}
          className={`min-h-[44px] rounded-xl text-[14px] font-semibold transition-colors ${
            periodMode === 'weekly'
              ? 'bg-[var(--color-teal-primary)] text-white shadow-xs'
              : 'text-[var(--color-ink)]'
          }`}
        >
          Weekly
        </button>
        <button
          id="reports-tab-monthly"
          type="button"
          role="tab"
          aria-selected={periodMode === 'monthly'}
          onClick={() => setPeriodMode('monthly')}
          className={`min-h-[44px] rounded-xl text-[14px] font-semibold transition-colors ${
            periodMode === 'monthly'
              ? 'bg-[var(--color-teal-primary)] text-white shadow-xs'
              : 'text-[var(--color-ink)]'
          }`}
        >
          Monthly
        </button>
      </div>

      {/* Period Stepper */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-2 py-1">
        <button
          id="reports-prev-period"
          type="button"
          onClick={handlePrevPeriod}
          aria-label={`Previous ${periodMode === 'weekly' ? 'week' : 'month'}`}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--color-ink-secondary)] hover:bg-[var(--color-surface-muted)]"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <span
          id="reports-period-label"
          className="text-[15px] font-bold text-[var(--color-ink)]"
        >
          {report.label}
        </span>
        <button
          id="reports-next-period"
          type="button"
          onClick={handleNextPeriod}
          aria-label={`Next ${periodMode === 'weekly' ? 'week' : 'month'}`}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--color-ink-secondary)] hover:bg-[var(--color-surface-muted)]"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      {/* Emerald Total Group Spend Hero Card */}
      <article
        aria-label="Period totals"
        className="stitch-hero-card flex flex-col gap-3 rounded-2xl p-5 shadow-sm"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[14px] font-medium text-white/90">
            Total Group Spend
          </span>
          <span className="rounded-full bg-black/20 px-3 py-1 text-[12px] font-semibold text-white">
            {periodMode === 'weekly' ? 'Mon – Sun · Asia/Dubai' : 'Asia/Dubai'}
          </span>
        </div>

        <p
          id="reports-total-spend"
          className="text-[32px] leading-tight font-bold tracking-tight text-white tabular-nums-strict"
        >
          {formatAed(report.totalSpendFils, { alwaysShowFils: true })}
        </p>

        <div className="flex items-center justify-between border-t border-white/20 pt-2.5 text-[14px] text-white/90">
          <span>Per-person {periodMode === 'weekly' ? 'weekly' : 'monthly'} share</span>
          <strong className="font-bold text-white tabular-nums-strict">
            {formatAed(report.perPersonAverageFils, { alwaysShowFils: true })}
          </strong>
        </div>

        {report.previousTotalSpendFils > 0 && (
          <div className="inline-flex items-center gap-1.5 text-[13px] font-medium text-white/90 tabular-nums-strict">
            {report.deltaFils > 0 ? (
              <TrendingUp className="h-4 w-4" />
            ) : (
              <TrendingDown className="h-4 w-4" />
            )}
            {report.deltaFils >= 0 ? '+' : '-'}
            {formatAed(Math.abs(report.deltaFils))}
            {report.deltaPercent !== null &&
              ` (${report.deltaFils >= 0 ? '+' : ''}${report.deltaPercent}%)`}{' '}
            vs {comparisonLabel}
          </div>
        )}
      </article>

      {/* By Category Card */}
      <section
        aria-label="Spend by category"
        className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-bold text-[var(--color-ink)]">
            By Category
          </h2>
          <span className="text-[13px] text-[var(--color-ink-secondary)]">
            {report.expenseCount}{' '}
            {report.expenseCount === 1 ? 'expense' : 'expenses'}
          </span>
        </div>

        <ul className="mt-4 flex flex-col gap-3.5">
          {categoryRows.map((row, idx) => (
            <li key={row.category} className="space-y-1.5">
              <div className="flex items-center justify-between text-[14px]">
                <span
                  className={
                    row.amountFils > 0
                      ? 'font-semibold text-[var(--color-ink)]'
                      : 'text-[var(--color-ink-secondary)]'
                  }
                >
                  {row.category}
                </span>
                <span className="tabular-nums-strict">
                  <strong
                    className={
                      row.amountFils > 0
                        ? 'font-bold text-[var(--color-ink)]'
                        : 'font-medium text-[var(--color-ink-secondary)]'
                    }
                  >
                    {formatAed(row.amountFils, { alwaysShowFils: true })}
                  </strong>{' '}
                  <span className="text-[var(--color-ink-secondary)]">
                    ({row.percent}%)
                  </span>
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--color-surface-muted)]">
                {row.percent > 0 && (
                  <div
                    className={`h-full rounded-full ${
                      idx === 0
                        ? 'bg-[var(--color-teal-primary)]'
                        : 'bg-[var(--color-teal-light)]'
                    }`}
                    style={{ width: `${Math.max(5, row.percent)}%` }}
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Per-Person Weekly Share Card */}
      <section
        aria-label="Per-person share"
        className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4"
      >
        <h2 className="text-[17px] font-bold text-[var(--color-ink)]">
          Per-Person {periodMode === 'weekly' ? 'Weekly' : 'Monthly'} Share
        </h2>
        <ul className="mt-3 divide-y divide-[var(--color-border-subtle)]">
          {report.memberBreakdown.map((row) => {
            const isMe = row.memberId === currentMember.id;
            const memberObj = members.find((m) => m.id === row.memberId);
            return (
              <li
                key={row.memberId}
                className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <MemberAvatar
                    member={memberObj}
                    name={row.displayName}
                    size="sm"
                    variant={isMe ? 'primary' : 'soft'}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-bold text-[var(--color-ink)]">
                      {row.displayName}
                      {isMe ? ' (You)' : ''}
                    </p>
                    <p className="text-[13px] text-[var(--color-ink-secondary)] tabular-nums-strict">
                      Paid {formatAed(row.paidFils, { alwaysShowFils: true })}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-[15px] font-bold text-[var(--color-ink)] tabular-nums-strict">
                  {formatAed(row.shareFils, { alwaysShowFils: true })}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Spend by Shop */}
      {report.byShop.length > 0 && (
        <section
          aria-label="Spend by shop"
          className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4"
        >
          <h2 className="text-[17px] font-bold text-[var(--color-ink)]">
            By Shop
          </h2>
          <ul className="mt-3 divide-y divide-[var(--color-border-subtle)]">
            {report.byShop.map((row) => (
              <li
                key={row.shop}
                className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Store className="h-4 w-4 shrink-0 text-[var(--color-teal-primary)]" />
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold text-[var(--color-ink)]">
                      {row.shop}
                    </p>
                    <p className="text-[12px] text-[var(--color-ink-secondary)]">
                      {row.count} {row.count === 1 ? 'visit' : 'visits'} ·{' '}
                      {row.percent}%
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-[15px] font-bold text-[var(--color-ink)] tabular-nums-strict">
                  {formatAed(row.amountFils, { alwaysShowFils: true })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Primary Share & Export Actions */}
      <div className="flex flex-col gap-2.5">
        <button
          id="reports-copy-summary"
          type="button"
          onClick={handleCopySummary}
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-[var(--color-teal-primary)] px-5 text-[15px] font-bold text-white shadow-sm hover:bg-[var(--color-teal-primary-hover)]"
        >
          <Share2 className="h-4 w-4" />
          Copy Weekly Summary for WhatsApp
        </button>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            id="reports-export-csv"
            type="button"
            disabled={report.expenses.length === 0}
            onClick={handleExportCsv}
            className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-4 text-[14px] font-semibold text-[var(--color-ink)] disabled:opacity-40"
          >
            <Download className="h-4 w-4 text-[var(--color-teal-primary)]" />
            Export CSV
          </button>

          <a
            id="reports-share-whatsapp"
            href={whatsAppHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-full bg-[var(--color-teal-soft)] px-4 text-[14px] font-semibold text-[var(--color-on-teal-soft)]"
          >
            <MessageCircle className="h-4 w-4" />
            WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}
