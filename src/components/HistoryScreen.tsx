import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  Car,
  Filter,
  History as HistoryIcon,
  Home as HomeIcon,
  MoreHorizontal,
  Pencil,
  Receipt,
  ReceiptText,
  Search,
  ShoppingBasket,
  Utensils,
  X,
  Zap,
} from 'lucide-react';
import {
  formatShortDubaiDate,
  getDubaiWeekRange,
  isDateInRange,
  type WeekRange,
} from '../lib/dubaiDate';
import { formatAed } from '../lib/money';
import { useHisaab } from '../store/HisaabContext';
import {
  EXPENSE_CATEGORIES,
  type AuditAction,
  type ExpenseCategory,
  type MoneyEntry,
} from '../types/hisaab';
import { EditEntrySheet } from './EditEntrySheet';

interface HistoryScreenProps {
  onNotify: (message: string) => void;
}

const CATEGORY_ICONS: Record<ExpenseCategory, typeof ShoppingBasket> = {
  Groceries: ShoppingBasket,
  Meals: Utensils,
  Household: HomeIcon,
  Transport: Car,
  Bills: Zap,
  Other: MoreHorizontal,
};

const ACTION_BADGE_STYLES: Record<AuditAction, string> = {
  created: 'bg-[var(--color-teal-soft)] text-[var(--color-on-teal-soft)]',
  updated: 'bg-[var(--color-warn-soft)] text-[var(--color-warn)]',
  deleted: 'bg-[var(--color-owe-soft)] text-[var(--color-owe)]',
  confirmed: 'bg-[var(--color-receive-soft)] text-[var(--color-receive)]',
  rejected: 'bg-[var(--color-owe-soft)] text-[var(--color-owe)]',
};

const ACTION_LABELS: Record<AuditAction, string> = {
  created: 'Added',
  updated: 'Edited',
  deleted: 'Deleted',
  confirmed: 'Confirmed',
  rejected: 'Rejected',
};

function formatDubaiTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-AE', {
      timeZone: 'Asia/Dubai',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function HistoryScreen({ onNotify }: HistoryScreenProps) {
  const {
    activeEntries,
    activeMembers,
    auditLogs,
    currentMember,
    currentWeek,
    getMemberName,
  } = useHisaab();

  const [viewMode, setViewMode] = useState<'entries' | 'changelog'>('entries');
  const [searchQuery, setSearchQuery] = useState('');
  const [weekFilter, setWeekFilter] = useState<string>('all');
  const [personFilter, setPersonFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [shopFilter, setShopFilter] = useState<string>('all');
  const [editingEntry, setEditingEntry] = useState<MoneyEntry | null>(null);

  const availableWeeks = useMemo(() => {
    const map = new Map<string, WeekRange>();
    map.set(currentWeek.start, currentWeek);
    for (const e of activeEntries) {
      const range = getDubaiWeekRange(e.entryDate);
      map.set(range.start, range);
    }
    return Array.from(map.values()).sort((a, b) =>
      b.start.localeCompare(a.start),
    );
  }, [activeEntries, currentWeek]);

  const availableShops = useMemo(() => {
    const set = new Set<string>();
    for (const e of activeEntries) {
      if (e.type === 'expense' && e.shop.trim()) {
        set.add(e.shop.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeEntries]);

  const editCountByEntry = useMemo(() => {
    const map = new Map<string, number>();
    for (const log of auditLogs) {
      if (log.action === 'updated') {
        map.set(log.entryId, (map.get(log.entryId) ?? 0) + 1);
      }
    }
    return map;
  }, [auditLogs]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    weekFilter !== 'all' ||
    personFilter !== 'all' ||
    categoryFilter !== 'all' ||
    shopFilter !== 'all';

  const clearFilters = () => {
    setSearchQuery('');
    setWeekFilter('all');
    setPersonFilter('all');
    setCategoryFilter('all');
    setShopFilter('all');
  };

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const selectedWeek = availableWeeks.find((w) => w.start === weekFilter);

    return activeEntries.filter((entry) => {
      if (
        selectedWeek &&
        !isDateInRange(entry.entryDate, selectedWeek.start, selectedWeek.end)
      ) {
        return false;
      }

      if (personFilter !== 'all') {
        if (personFilter === 'pool') {
          const isPoolRelated =
            (entry.type === 'expense' && entry.paidBy.kind === 'pool') ||
            entry.type === 'pool_topup' ||
            entry.type === 'pool_refund';
          if (!isPoolRelated) return false;
        } else {
          let involvesPerson = false;
          if (entry.type === 'expense') {
            involvesPerson =
              (entry.paidBy.kind === 'member' &&
                entry.paidBy.memberId === personFilter) ||
              entry.splits.some((s) => s.memberId === personFilter);
          } else if (
            entry.type === 'pool_topup' ||
            entry.type === 'pool_refund'
          ) {
            involvesPerson = entry.memberId === personFilter;
          } else if (entry.type === 'settlement') {
            involvesPerson =
              entry.fromMemberId === personFilter ||
              entry.toMemberId === personFilter;
          }
          if (!involvesPerson) return false;
        }
      }

      if (categoryFilter !== 'all') {
        if (categoryFilter === 'Pool') {
          if (
            entry.type !== 'pool_topup' &&
            entry.type !== 'pool_refund' &&
            !(entry.type === 'expense' && entry.paidBy.kind === 'pool')
          ) {
            return false;
          }
        } else if (categoryFilter === 'Settlement') {
          if (entry.type !== 'settlement') return false;
        } else if (entry.type !== 'expense' || entry.category !== categoryFilter) {
          return false;
        }
      }

      if (shopFilter !== 'all') {
        if (entry.type !== 'expense' || entry.shop.trim() !== shopFilter) {
          return false;
        }
      }

      if (q) {
        const haystackParts: string[] = [entry.note ?? '', entry.entryDate];
        if (entry.type === 'expense') {
          haystackParts.push(
            entry.title,
            entry.shop,
            entry.category,
            entry.paidBy.kind === 'pool'
              ? 'pool'
              : getMemberName(entry.paidBy.memberId),
          );
        } else if (entry.type === 'pool_topup') {
          haystackParts.push('pool top-up', getMemberName(entry.memberId));
        } else if (entry.type === 'pool_refund') {
          haystackParts.push('pool refund', getMemberName(entry.memberId));
        } else {
          haystackParts.push(
            'settlement',
            getMemberName(entry.fromMemberId),
            getMemberName(entry.toMemberId),
          );
        }

        if (!haystackParts.join(' ').toLowerCase().includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [
    activeEntries,
    searchQuery,
    weekFilter,
    personFilter,
    categoryFilter,
    shopFilter,
    availableWeeks,
    getMemberName,
  ]);

  const quickCategoryPills = [
    'all',
    ...EXPENSE_CATEGORIES,
    'Pool',
    'Settlement',
  ];

  return (
    <div className="flex flex-col gap-4">
      {/* Segmented Control: All Entries vs Change Log */}
      <div
        className="grid grid-cols-2 gap-1 rounded-2xl bg-[var(--color-surface-muted)] p-1"
        role="tablist"
      >
        <button
          id="history-tab-entries"
          type="button"
          role="tab"
          aria-selected={viewMode === 'entries'}
          onClick={() => setViewMode('entries')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-[14px] font-semibold transition-colors ${
            viewMode === 'entries'
              ? 'bg-[var(--color-teal-primary)] text-white shadow-xs'
              : 'text-[var(--color-ink)]'
          }`}
        >
          <ReceiptText className="h-4 w-4" />
          All Entries
        </button>
        <button
          id="history-tab-changelog"
          type="button"
          role="tab"
          aria-selected={viewMode === 'changelog'}
          onClick={() => setViewMode('changelog')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-[14px] font-semibold transition-colors ${
            viewMode === 'changelog'
              ? 'bg-[var(--color-teal-primary)] text-white shadow-xs'
              : 'text-[var(--color-ink)]'
          }`}
        >
          <HistoryIcon className="h-4 w-4" />
          Change Log ({auditLogs.length})
        </button>
      </div>

      {viewMode === 'entries' ? (
        <>
          {/* Search + Person Row (Stitch style) */}
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--color-ink-muted)]" />
              <input
                id="history-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search shop, item, or note…"
                className="min-h-[46px] w-full rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] pr-9 pl-10 text-[15px] text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus:border-[var(--color-teal-primary)] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute top-1/2 right-1.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--color-ink-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <select
              id="filter-person"
              aria-label="Filter by person"
              value={personFilter}
              onChange={(e) => setPersonFilter(e.target.value)}
              className="min-h-[46px] shrink-0 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3 text-[14px] font-semibold text-[var(--color-ink)]"
            >
              <option value="all">Everyone</option>
              {activeMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName}
                </option>
              ))}
              <option value="pool">Pool</option>
            </select>
          </div>

          {/* Horizontal Category / Type Pill Row */}
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
            {quickCategoryPills.map((pill) => {
              const active = categoryFilter === pill;
              return (
                <button
                  key={pill}
                  type="button"
                  onClick={() => setCategoryFilter(pill)}
                  className={`min-h-[42px] shrink-0 rounded-full px-4 text-[14px] font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--color-teal-primary)] text-white'
                      : 'border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                  }`}
                >
                  {pill === 'all' ? 'All' : pill}
                </button>
              );
            })}
          </div>

          {/* Secondary Week & Shop Filters */}
          <div className="grid grid-cols-2 gap-2">
            <select
              id="filter-week"
              aria-label="Filter by week"
              value={weekFilter}
              onChange={(e) => setWeekFilter(e.target.value)}
              className="min-h-[44px] rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3 text-[13px] font-semibold text-[var(--color-ink)]"
            >
              <option value="all">All weeks</option>
              {availableWeeks.map((w) => (
                <option key={w.start} value={w.start}>
                  {w.start === currentWeek.start ? `This week (${w.label})` : w.label}
                </option>
              ))}
            </select>

            <select
              id="filter-shop"
              aria-label="Filter by shop"
              value={shopFilter}
              onChange={(e) => setShopFilter(e.target.value)}
              className="min-h-[44px] rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3 text-[13px] font-semibold text-[var(--color-ink)]"
            >
              <option value="all">All shops</option>
              {availableShops.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {/* Section Header */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <h2 className="text-[16px] font-bold text-[var(--color-ink)]">
              {weekFilter === 'all'
                ? `This Week · ${currentWeek.label}`
                : availableWeeks.find((w) => w.start === weekFilter)?.label ??
                  'Filtered'}
            </h2>
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-[var(--color-ink-secondary)] tabular-nums-strict">
                {filteredEntries.length}{' '}
                {filteredEntries.length === 1 ? 'entry' : 'entries'}
              </span>
              {hasActiveFilters && (
                <button
                  id="history-clear-filters"
                  type="button"
                  onClick={clearFilters}
                  className="rounded-full bg-[var(--color-teal-soft)] px-2.5 py-1 text-[12px] font-semibold text-[var(--color-on-teal-soft)]"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Entries Cards */}
          {filteredEntries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-7 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--color-surface-muted)] text-[var(--color-ink-muted)]">
                <Filter className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-base font-bold text-[var(--color-ink)]">
                {hasActiveFilters ? 'No matching entries' : 'No history yet'}
              </h3>
              <p className="mt-1 text-sm text-[var(--color-ink-secondary)]">
                {hasActiveFilters
                  ? 'Try adjusting your search or filter selections.'
                  : 'Entries you record will appear here with full edit history.'}
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--color-teal-primary)] px-5 text-sm font-semibold text-white"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <ul id="history-entries-list" className="flex flex-col gap-3">
              {filteredEntries.map((entry) => {
                const edits = editCountByEntry.get(entry.id) ?? 0;
                return (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => setEditingEntry(entry)}
                      className="w-full rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4 text-left transition-colors hover:bg-[var(--color-surface-muted)]/40"
                    >
                      <HistoryEntryCardBody
                        entry={entry}
                        edits={edits}
                        currentMemberId={currentMember.id}
                        getMemberName={getMemberName}
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : (
        /* Visible Group Change Log */
        <section aria-label="Change log" className="flex flex-col gap-3">
          {auditLogs.length === 0 ? (
            <div className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-6 text-center text-sm text-[var(--color-ink-secondary)]">
              No changes logged yet.
            </div>
          ) : (
            <ul id="history-changelog-list" className="flex flex-col gap-2.5">
              {auditLogs.map((log) => (
                <li
                  key={log.id}
                  className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${ACTION_BADGE_STYLES[log.action]}`}
                    >
                      {ACTION_LABELS[log.action]}
                    </span>
                    <span className="text-xs text-[var(--color-ink-muted)] tabular-nums-strict">
                      {formatDubaiTimestamp(log.createdAt)}
                    </span>
                  </div>
                  <p className="mt-2 text-[15px] font-semibold text-[var(--color-ink)]">
                    {log.summary}
                  </p>
                  <p className="mt-1 text-xs text-[var(--color-ink-secondary)]">
                    By {getMemberName(log.actorMemberId)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <EditEntrySheet
        entry={editingEntry}
        onClose={() => setEditingEntry(null)}
        onNotify={onNotify}
      />
    </div>
  );
}

function HistoryEntryCardBody({
  entry,
  edits,
  currentMemberId,
  getMemberName,
}: {
  entry: MoneyEntry;
  edits: number;
  currentMemberId: string;
  getMemberName: (id: string) => string;
}) {
  if (entry.type === 'expense') {
    const Icon = CATEGORY_ICONS[entry.category];
    const paidByMe =
      entry.paidBy.kind === 'member' && entry.paidBy.memberId === currentMemberId;
    const payer =
      entry.paidBy.kind === 'pool'
        ? 'Pool'
        : paidByMe
          ? `${getMemberName(entry.paidBy.memberId)} (You)`
          : getMemberName(entry.paidBy.memberId);
    const myShare =
      entry.splits.find((s) => s.memberId === currentMemberId)?.amountFils ?? 0;

    return (
      <div className="flex flex-col gap-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl bg-[var(--color-teal-soft)] text-[var(--color-on-teal-soft)]">
              <Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[16px] font-bold text-[var(--color-ink)]">
                {entry.shop || entry.title}
              </p>
              <p className="text-[13px] text-[var(--color-ink-secondary)]">
                {entry.shop ? `${entry.title} · ` : ''}Paid by {payer}
              </p>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[16px] font-bold text-[var(--color-ink)] tabular-nums-strict">
              {formatAed(entry.amountFils, { alwaysShowFils: true })}
            </p>
            {myShare > 0 && (
              <p
                className={`text-[12px] font-semibold tabular-nums-strict ${
                  paidByMe
                    ? 'text-[var(--color-receive)]'
                    : 'text-[var(--color-owe)]'
                }`}
              >
                Your share {formatAed(myShare, { alwaysShowFils: true })}
              </p>
            )}
          </div>
        </div>

        {(entry.note || entry.splits.length > 0) && (
          <p className="text-[13px] text-[var(--color-ink-secondary)]">
            {entry.note ? `Note: ${entry.note} · ` : ''}
            Split {entry.splitMethod === 'equal' ? 'equally' : entry.splitMethod} (
            {entry.splits.length})
          </p>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-2.5 text-[12px]">
          <span className="text-[var(--color-ink-secondary)]">
            {formatShortDubaiDate(entry.entryDate)}
          </span>
          <div className="flex items-center gap-1.5">
            {edits > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-warn-soft)] px-2.5 py-0.5 font-semibold text-[var(--color-warn)]">
                <Pencil className="h-3 w-3" />
                Edited
              </span>
            )}
            {entry.receiptUrl && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-surface-muted)] px-2.5 py-0.5 font-semibold text-[var(--color-ink)]">
                <Receipt className="h-3 w-3" />
                Receipt
              </span>
            )}
            <span className="rounded-full bg-[var(--color-surface-muted)] px-2.5 py-0.5 font-semibold text-[var(--color-ink-secondary)]">
              {entry.category}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (entry.type === 'pool_topup' || entry.type === 'pool_refund') {
    const isTopup = entry.type === 'pool_topup';
    return (
      <div className="flex flex-col gap-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl bg-[var(--color-teal-soft)] text-[var(--color-on-teal-soft)]">
              {isTopup ? (
                <ArrowDownLeft className="h-5 w-5" />
              ) : (
                <ArrowUpRight className="h-5 w-5" />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-[16px] font-bold text-[var(--color-ink)]">
                {isTopup ? 'Pool Top-up' : 'Pool Refund'}
              </p>
              <p className="text-[13px] text-[var(--color-ink-secondary)]">
                {isTopup
                  ? `${getMemberName(entry.memberId)} added cash · Held by ${getMemberName(entry.poolHolderMemberId)}`
                  : `Returned to ${getMemberName(entry.memberId)}`}
              </p>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <p
              className={`text-[16px] font-bold tabular-nums-strict ${
                isTopup ? 'text-[var(--color-receive)]' : 'text-[var(--color-ink)]'
              }`}
            >
              {isTopup ? '+' : ''}
              {formatAed(entry.amountFils, { alwaysShowFils: true })}
            </p>
            <p className="text-[12px] text-[var(--color-ink-secondary)]">
              Shared Pool
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[var(--color-border-subtle)] pt-2.5 text-[12px]">
          <span className="text-[var(--color-ink-secondary)]">
            {formatShortDubaiDate(entry.entryDate)}
          </span>
          <span className="rounded-full bg-[var(--color-teal-soft)] px-2.5 py-0.5 font-semibold text-[var(--color-on-teal-soft)]">
            {isTopup ? 'Pool Top-up' : 'Pool Refund'}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl bg-[var(--color-teal-soft)] text-[var(--color-on-teal-soft)]">
            <ArrowRightLeft className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[16px] font-bold text-[var(--color-ink)]">
              {getMemberName(entry.fromMemberId)} paid{' '}
              {getMemberName(entry.toMemberId)}
            </p>
            <p className="text-[13px] text-[var(--color-ink-secondary)]">
              Settlement ·{' '}
              {entry.status === 'confirmed'
                ? `Confirmed by ${getMemberName(entry.toMemberId)}`
                : entry.status === 'pending'
                  ? 'Awaiting confirmation'
                  : 'Rejected'}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[16px] font-bold text-[var(--color-ink)] tabular-nums-strict">
            {formatAed(entry.amountFils, { alwaysShowFils: true })}
          </p>
          <p
            className={`text-[12px] font-semibold capitalize ${
              entry.status === 'confirmed'
                ? 'text-[var(--color-receive)]'
                : entry.status === 'pending'
                  ? 'text-[var(--color-warn)]'
                  : 'text-[var(--color-owe)]'
            }`}
          >
            {entry.status}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-[var(--color-border-subtle)] pt-2.5 text-[12px]">
        <span className="text-[var(--color-ink-secondary)]">
          {formatShortDubaiDate(entry.entryDate)}
        </span>
        <span className="rounded-full bg-[var(--color-surface-muted)] px-2.5 py-0.5 font-semibold text-[var(--color-ink-secondary)]">
          Settlement
        </span>
      </div>
    </div>
  );
}
