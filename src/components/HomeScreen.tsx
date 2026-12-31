import { useMemo, useState, type PointerEvent } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  Car,
  Check,
  Home as HomeIcon,
  MoreHorizontal,
  Plus,
  Receipt,
  ReceiptText,
  ShoppingBasket,
  Utensils,
  Zap,
} from 'lucide-react';
import { MemberAvatar } from './MemberAvatar';
import { formatShortDubaiDate } from '../lib/dubaiDate';
import { formatAed } from '../lib/money';
import { buildWeeklyReport } from '../lib/reports';
import { useHisaab } from '../store/HisaabContext';
import type { ExpenseCategory, MoneyEntry } from '../types/hisaab';

interface HomeScreenProps {
  onOpenAdd: () => void;
  onOpenAddMember: () => void;
  onNavigateTab: (tab: 'balances' | 'history' | 'reports' | 'group') => void;
}

const CATEGORY_ICONS: Record<ExpenseCategory, typeof ShoppingBasket> = {
  Groceries: ShoppingBasket,
  Meals: Utensils,
  Household: HomeIcon,
  Transport: Car,
  Bills: Zap,
  Other: MoreHorizontal,
};

const CIRCUMFERENCE = 2 * Math.PI * 38; // ~238.76

export function HomeScreen({
  onOpenAdd,
  onOpenAddMember,
  onNavigateTab,
}: HomeScreenProps) {
  const {
    group,
    members,
    activeMembers,
    entries,
    activeEntries,
    currentMember,
    ledger,
    currentWeek,
    weeklySpend,
    getMemberName,
    isLoading,
    error,
    clearError,
  } = useHisaab();

  const myBalance =
    ledger.memberBalances.find((m) => m.memberId === currentMember.id)
      ?.balanceFils ?? 0;

  const isReceive = myBalance > 0;
  const isOwe = myBalance < 0;
  const poolHolderName = getMemberName(group.poolHolderMemberId);

  const budgetFils = group.weeklyBudgetFils;
  const budgetPercent =
    budgetFils && budgetFils > 0
      ? Math.round((weeklySpend.totalSpendFils * 100) / budgetFils)
      : null;
  const budgetBarWidth =
    budgetPercent !== null ? Math.min(100, Math.max(0, budgetPercent)) : 0;
  const isOverBudget =
    budgetFils !== null && weeklySpend.totalSpendFils > budgetFils;

  const weeklyReport = useMemo(
    () => buildWeeklyReport(members, entries, currentWeek),
    [members, entries, currentWeek],
  );

  const topCategories = weeklyReport.byCategory.slice(0, 2);
  const firstArcLen =
    topCategories[0] && weeklyReport.totalSpendFils > 0
      ? Math.max(12, (topCategories[0].percent / 100) * CIRCUMFERENCE)
      : 0;
  const secondArcLen =
    topCategories[1] && weeklyReport.totalSpendFils > 0
      ? Math.max(10, (topCategories[1].percent / 100) * CIRCUMFERENCE)
      : 0;

  const otherFriends = activeMembers.filter((m) => m.id !== currentMember.id);
  const dockMembers = otherFriends.length > 0 ? otherFriends : [currentMember];

  const [tilt, setTilt] = useState({ rx: 4, ry: -3 });

  const handleCardPointerMove = (e: PointerEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: Math.round(-py * 12), ry: Math.round(px * 12) });
  };

  const resetCardTilt = () => setTilt({ rx: 4, ry: -3 });

  const recentEntries = activeEntries.slice(0, 6);

  if (isLoading) {
    return (
      <div className="space-y-4 animate-pulse" aria-busy="true">
        <div className="h-40 rounded-2xl bg-[var(--color-surface-muted)]" />
        <div className="h-28 rounded-2xl bg-[var(--color-surface-muted)]" />
        <div className="h-44 rounded-2xl bg-[var(--color-surface-muted)]" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-2xl bg-[var(--color-owe-soft)] p-4 text-[var(--color-owe)]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <p className="text-sm font-medium">{error}</p>
          </div>
          <button
            type="button"
            onClick={clearError}
            className="min-h-[44px] -my-2 -mr-2 rounded-xl px-3 text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Your Balance Hero Section */}
      <section aria-label="Your balance" className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-bold text-[var(--color-ink)]">
            Your Balance
          </h2>
          <button
            type="button"
            onClick={onOpenAdd}
            className="glow-pill-primary inline-flex min-h-[44px] items-center gap-1 rounded-full px-4 text-[14px] font-semibold text-white transition-transform active:scale-95"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            Add
          </button>
        </div>

        <article className="stitch-hero-card flex flex-col gap-4 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[14px] font-medium text-white/90">
              Net Balance · {activeMembers.length}{' '}
              {activeMembers.length === 1 ? 'Member' : 'Friends'}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[13px] font-semibold ${
                isOwe
                  ? 'bg-[#FFE2DC] text-[#B83521]'
                  : 'bg-[#D1FAE5] text-[#065F46]'
              }`}
            >
              {isReceive ? (
                <>
                  <ArrowDown className="h-3.5 w-3.5" />
                  You get
                </>
              ) : isOwe ? (
                <>
                  <ArrowUp className="h-3.5 w-3.5" />
                  You owe
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Settled
                </>
              )}
            </span>
          </div>

          <p
            id="home-my-balance"
            className="text-[32px] leading-tight font-bold tracking-tight text-white tabular-nums-strict"
          >
            {isReceive
              ? formatAed(myBalance, { alwaysShowFils: true })
              : isOwe
                ? formatAed(Math.abs(myBalance), { alwaysShowFils: true })
                : 'AED 0.00'}
          </p>

          <div className="flex items-center justify-between gap-2 border-t border-white/20 pt-2.5 text-[14px] text-white/90">
            <span className="truncate">
              Pool cash:{' '}
              <strong className="font-semibold text-white tabular-nums-strict">
                {formatAed(ledger.poolCashFils, { alwaysShowFils: true })}
              </strong>
            </span>
            <span className="shrink-0">Held by {poolHolderName}</span>
          </div>
        </article>
      </section>

      {/* Weekly Spend Progress */}
      {budgetFils !== null && budgetPercent !== null && (
        <section aria-label="Weekly spend" className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-[15px]">
            <span className="font-semibold text-[var(--color-ink)]">
              Weekly Spend
            </span>
            <span
              id="home-week-spend"
              className={`font-bold tabular-nums-strict ${
                isOverBudget
                  ? 'text-[var(--color-owe)]'
                  : 'text-[var(--color-ink)]'
              }`}
            >
              {budgetPercent}% · {formatAed(weeklySpend.totalSpendFils)} /{' '}
              {formatAed(budgetFils, { includeCurrency: false })}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--color-teal-soft)] dark:bg-[var(--color-surface)]">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isOverBudget ? 'bg-[var(--color-owe)]' : 'glow-bar'
              }`}
              style={{ width: `${budgetBarWidth}%` }}
            />
          </div>
          {isOverBudget && (
            <p className="text-xs font-medium text-[var(--color-owe)]">
              Over weekly budget by{' '}
              {formatAed(weeklySpend.totalSpendFils - budgetFils)}
            </p>
          )}
        </section>
      )}

      {/* Pending Settlements Alert */}
      {ledger.pendingSettlements.length > 0 && (
        <section
          aria-label="Pending settlements"
          className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--color-warn-soft)] px-4 py-3"
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--color-warn)]">
              {ledger.pendingSettlements.length}{' '}
              {ledger.pendingSettlements.length === 1
                ? 'settlement awaiting confirmation'
                : 'settlements awaiting confirmation'}
            </p>
            <p className="text-xs text-[var(--color-ink-secondary)]">
              Counts once the receiver confirms.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('balances')}
            className="min-h-[44px] shrink-0 rounded-full px-3 text-sm font-semibold text-[var(--color-warn)]"
          >
            Review
          </button>
        </section>
      )}

      {/* Friends & Pool Liquid Glass Dock */}
      <section aria-label="Friends and pool" className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-[17px] font-bold text-[var(--color-ink)]">
            Friends &amp; Pool
          </h2>
          <span className="text-[12px] font-semibold text-[var(--color-teal-primary)]">
            {activeMembers.length} active
          </span>
        </div>
        <div className="liquid-glass-dock rounded-[24px] px-3 py-3.5">
          <div className="no-scrollbar relative z-10 flex items-center justify-around gap-3 overflow-x-auto text-center">
            <button
              id="home-add-member-btn"
              type="button"
              onClick={onOpenAddMember}
              aria-label="Add new member"
              className="group flex w-[62px] shrink-0 flex-col items-center gap-1.5"
            >
              <span className="liquid-glass-orb inline-flex h-[50px] w-[50px] items-center justify-center rounded-full text-[var(--color-teal-primary)]">
                <Plus className="h-5 w-5 stroke-[2.5]" />
              </span>
              <span className="text-[12px] font-semibold text-[var(--color-ink)]">
                New
              </span>
            </button>

            {dockMembers.map((friend) => (
              <button
                key={friend.id}
                type="button"
                onClick={() => onNavigateTab('balances')}
                className="group flex w-[62px] shrink-0 flex-col items-center gap-1.5"
              >
                <span className="liquid-glass-orb inline-flex h-[50px] w-[50px] items-center justify-center overflow-hidden rounded-full text-[15px] font-bold text-[var(--color-teal-primary)]">
                  {friend.avatarUrl ? (
                    <img
                      src={friend.avatarUrl}
                      alt={friend.displayName}
                      className="h-full w-full rounded-full object-cover"
                    />
                  ) : (
                    <MemberAvatar
                      member={friend}
                      size="lg"
                      variant="outlined"
                      className="!border-0 !bg-transparent"
                    />
                  )}
                </span>
                <span className="w-full truncate text-[12px] font-semibold text-[var(--color-ink)]">
                  {friend.id === currentMember.id
                    ? friend.displayName.split(/\s+/)[0]
                    : friend.displayName}
                </span>
              </button>
            ))}

            <button
              type="button"
              onClick={() => onNavigateTab('balances')}
              className="group flex w-[62px] shrink-0 flex-col items-center gap-1.5"
            >
              <span className="liquid-glass-orb inline-flex h-[50px] w-[50px] items-center justify-center rounded-full text-[14px] font-bold text-[var(--color-teal-primary)]">
                PL
              </span>
              <span className="text-[12px] font-semibold text-[var(--color-ink)]">
                Pool
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Spending Overview Card (Sculpted 3D Card + Extruded Donut) */}
      <div style={{ perspective: '900px' }}>
        <section
          aria-label="Spending overview"
          onPointerMove={handleCardPointerMove}
          onPointerLeave={resetCardTilt}
          style={{
            transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          }}
          className="stitch-elevated-card flex flex-col gap-3.5 rounded-[22px] p-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-bold text-[var(--color-ink)]">
              Spending Overview
            </h2>
            <span className="rounded-full bg-[var(--color-teal-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--color-on-teal-soft)]">
              {currentWeek.label}
            </span>
          </div>

          <div className="flex items-center gap-4">
            {/* Deep 3D Extruded Donut Ring SVG */}
            <div className="relative flex h-[116px] w-[116px] shrink-0 items-center justify-center">
              {/* Ground shadow disc */}
              <div
                className="pointer-events-none absolute inset-x-3 bottom-0 h-4 rounded-full bg-[#047857]/25 blur-md"
                aria-hidden="true"
              />
              {/* Deep 3D extrusion base */}
              <svg
                viewBox="0 0 100 100"
                className="pointer-events-none absolute inset-0 h-full w-full -rotate-90 translate-y-[7px]"
                aria-hidden="true"
              >
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  stroke="#9EDAC0"
                  strokeWidth="14"
                />
                {firstArcLen > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="none"
                    stroke="#023A2B"
                    strokeWidth="14"
                    strokeDasharray={`${firstArcLen} ${CIRCUMFERENCE}`}
                    strokeLinecap="round"
                  />
                )}
                {secondArcLen > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="none"
                    stroke="#056647"
                    strokeWidth="14"
                    strokeDasharray={`${secondArcLen} ${CIRCUMFERENCE}`}
                    strokeDashoffset={-(firstArcLen + 4)}
                    strokeLinecap="round"
                  />
                )}
              </svg>

              {/* Mid extrusion rim */}
              <svg
                viewBox="0 0 100 100"
                className="pointer-events-none absolute inset-0 h-full w-full -rotate-90 translate-y-[3.5px]"
                aria-hidden="true"
              >
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  stroke="#B7E4CE"
                  strokeWidth="14"
                />
                {firstArcLen > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="none"
                    stroke="#04523C"
                    strokeWidth="14"
                    strokeDasharray={`${firstArcLen} ${CIRCUMFERENCE}`}
                    strokeLinecap="round"
                  />
                )}
                {secondArcLen > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="none"
                    stroke="#08875D"
                    strokeWidth="14"
                    strokeDasharray={`${secondArcLen} ${CIRCUMFERENCE}`}
                    strokeDashoffset={-(firstArcLen + 4)}
                    strokeLinecap="round"
                  />
                )}
              </svg>

              {/* Top glossy lit ring */}
              <svg
                viewBox="0 0 100 100"
                className="pointer-events-none absolute inset-0 h-full w-full -rotate-90 drop-shadow-[0_6px_10px_rgba(4,120,87,0.3)]"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient
                    id="stitch-arc-1"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#10B981" />
                    <stop offset="100%" stopColor="#047857" />
                  </linearGradient>
                  <linearGradient
                    id="stitch-arc-2"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#6EE7B7" />
                    <stop offset="100%" stopColor="#10B981" />
                  </linearGradient>
                </defs>
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  stroke="#D1FAE5"
                  strokeWidth="14"
                />
                {firstArcLen > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="none"
                    stroke="url(#stitch-arc-1)"
                    strokeWidth="14"
                    strokeDasharray={`${firstArcLen} ${CIRCUMFERENCE}`}
                    strokeLinecap="round"
                  />
                )}
                {secondArcLen > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="none"
                    stroke="url(#stitch-arc-2)"
                    strokeWidth="14"
                    strokeDasharray={`${secondArcLen} ${CIRCUMFERENCE}`}
                    strokeDashoffset={-(firstArcLen + 4)}
                    strokeLinecap="round"
                  />
                )}
              </svg>

              {/* Recessed 3D inner dial */}
              <div className="relative z-10 flex h-[66px] w-[66px] flex-col items-center justify-center rounded-full border border-white/70 bg-[var(--color-surface)] text-center shadow-[inset_0_4px_8px_rgba(4,120,87,0.16),0_2px_4px_rgba(255,255,255,0.8)]">
                <span className="text-[12px] font-bold text-[var(--color-ink)] tabular-nums-strict">
                  {formatAed(weeklySpend.totalSpendFils)}
                </span>
                <span className="text-[10px] font-medium text-[var(--color-ink-secondary)]">
                  This Week
                </span>
              </div>
            </div>

            {/* 3D Legend */}
            <div className="flex flex-1 flex-col gap-2 text-[14px]">
              {topCategories.length === 0 ? (
                <p className="text-sm text-[var(--color-ink-secondary)]">
                  No spend yet this week
                </p>
              ) : (
                topCategories.map((cat, idx) => (
                  <div
                    key={cat.category}
                    className="flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-2 font-medium text-[var(--color-ink)]">
                      <span
                        className={`h-3 w-3 rounded-full shadow-[0_2px_6px_rgba(4,120,87,0.45)] ${
                          idx === 0
                            ? 'bg-gradient-to-br from-[#34D399] to-[#047857]'
                            : 'bg-gradient-to-br from-[#6EE7B7] to-[#10B981]'
                        }`}
                      />
                      {cat.category}
                    </span>
                    <span className="font-bold text-[var(--color-ink)] tabular-nums-strict">
                      {cat.percent}%
                    </span>
                  </div>
                ))
              )}
              <div className="flex items-center justify-between border-t border-[var(--color-border-subtle)] pt-1.5 text-[var(--color-ink-secondary)]">
                <span>Per person</span>
                <span
                  id="home-week-per-person"
                  className="font-bold text-[var(--color-ink)] tabular-nums-strict"
                >
                  {formatAed(weeklySpend.perPersonAverageFils, {
                    alwaysShowFils: true,
                  })}
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Quick Navigation Tiles (4-up bar) */}
      <section aria-label="Quick actions" className="grid grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => onNavigateTab('group')}
          className="flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-2 text-[var(--color-teal-primary)]"
        >
          <HomeIcon className="h-5 w-5" />
          <span className="text-[13px] font-semibold">Group</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab('balances')}
          className="flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-2 text-[var(--color-ink)]"
        >
          <ArrowRightLeft className="h-5 w-5" />
          <span className="text-[13px] font-semibold">Settle</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab('history')}
          className="flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-2 text-[var(--color-ink)]"
        >
          <ReceiptText className="h-5 w-5" />
          <span className="text-[13px] font-semibold">History</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab('reports')}
          className="flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-2 text-[var(--color-ink)]"
        >
          <BarChart3 className="h-5 w-5" />
          <span className="text-[13px] font-semibold">Reports</span>
        </button>
      </section>

      {/* Recent Entries */}
      <section aria-label="Recent entries" className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-bold text-[var(--color-ink)]">
            Recent Entries
          </h2>
          {activeEntries.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab('history')}
              className="inline-flex min-h-[44px] items-center text-[14px] font-semibold text-[var(--color-teal-primary)]"
            >
              See All
            </button>
          )}
        </div>

        {recentEntries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-teal-soft)] text-[var(--color-on-teal-soft)]">
              <Receipt className="h-6 w-6" />
            </div>
            <h3 className="mt-3 text-base font-semibold text-[var(--color-ink)]">
              No entries yet
            </h3>
            <p className="mt-1 text-sm text-[var(--color-ink-secondary)]">
              Add your first grocery run, meal, or pool top-up in under 10 seconds.
            </p>
            <button
              type="button"
              onClick={onOpenAdd}
              className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--color-teal-primary)] px-6 text-sm font-semibold text-white"
            >
              Add entry
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {recentEntries.map((entry) => (
              <RecentEntryCard
                key={entry.id}
                entry={entry}
                currentMemberId={currentMember.id}
                getMemberName={getMemberName}
                onClick={() => onNavigateTab('history')}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function RecentEntryCard({
  entry,
  currentMemberId,
  getMemberName,
  onClick,
}: {
  entry: MoneyEntry;
  currentMemberId: string;
  getMemberName: (id: string) => string;
  onClick: () => void;
}) {
  if (entry.type === 'expense') {
    const Icon = CATEGORY_ICONS[entry.category];
    const paidByMe =
      entry.paidBy.kind === 'member' && entry.paidBy.memberId === currentMemberId;
    const payerLabel =
      entry.paidBy.kind === 'pool'
        ? 'Pool paid'
        : paidByMe
          ? 'You paid'
          : `${getMemberName(entry.paidBy.memberId)} paid`;

    const myShare =
      entry.splits.find((s) => s.memberId === currentMemberId)?.amountFils ?? 0;
    const myNetImpact = (paidByMe ? entry.amountFils : 0) - myShare;

    return (
      <button
        type="button"
        onClick={onClick}
        className="flex min-h-[68px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-3.5 text-left transition-colors hover:bg-[var(--color-surface-muted)]/50"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full bg-[var(--color-teal-soft)] text-[var(--color-on-teal-soft)]">
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[16px] font-semibold text-[var(--color-ink)]">
              {entry.shop ? `${entry.shop} · ${entry.title}` : entry.title}
            </p>
            <p className="truncate text-[13px] text-[var(--color-ink-secondary)]">
              {payerLabel} · {entry.splits.length} ways
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[15px] font-bold text-[var(--color-ink)] tabular-nums-strict">
            {formatAed(entry.amountFils, { alwaysShowFils: true })}
          </p>
          {myNetImpact !== 0 && (
            <p
              className={`text-[12px] font-semibold tabular-nums-strict ${
                myNetImpact > 0
                  ? 'text-[var(--color-receive)]'
                  : 'text-[var(--color-owe)]'
              }`}
            >
              {formatAed(myNetImpact, { alwaysShowFils: true, showSign: true })}
            </p>
          )}
        </div>
      </button>
    );
  }

  if (entry.type === 'pool_topup') {
    return (
      <button
        type="button"
        onClick={onClick}
        className="flex min-h-[68px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-3.5 text-left"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full bg-[var(--color-receive-soft)] text-[var(--color-receive)]">
            <ArrowDownLeft className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[16px] font-semibold text-[var(--color-ink)]">
              Pool Top-up
            </p>
            <p className="truncate text-[13px] text-[var(--color-ink-secondary)]">
              {getMemberName(entry.memberId)} · {formatShortDubaiDate(entry.entryDate)}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[15px] font-bold text-[var(--color-receive)] tabular-nums-strict">
            +{formatAed(entry.amountFils, { alwaysShowFils: true })}
          </p>
          <p className="text-[12px] text-[var(--color-ink-secondary)]">
            Shared Pool
          </p>
        </div>
      </button>
    );
  }

  if (entry.type === 'pool_refund') {
    return (
      <button
        type="button"
        onClick={onClick}
        className="flex min-h-[68px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-3.5 text-left"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-muted)] text-[var(--color-ink-secondary)]">
            <ArrowUpRight className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[16px] font-semibold text-[var(--color-ink)]">
              Pool Refund
            </p>
            <p className="truncate text-[13px] text-[var(--color-ink-secondary)]">
              To {getMemberName(entry.memberId)} · {formatShortDubaiDate(entry.entryDate)}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[15px] font-bold text-[var(--color-ink)] tabular-nums-strict">
            {formatAed(entry.amountFils, { alwaysShowFils: true })}
          </p>
          <p className="text-[12px] text-[var(--color-ink-secondary)]">
            Returned
          </p>
        </div>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[68px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-3.5 text-left"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full bg-[var(--color-teal-soft)] text-[var(--color-on-teal-soft)]">
          <ArrowRightLeft className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[16px] font-semibold text-[var(--color-ink)]">
            {getMemberName(entry.fromMemberId)} paid {getMemberName(entry.toMemberId)}
          </p>
          <p className="truncate text-[13px] text-[var(--color-ink-secondary)]">
            Settlement · {formatShortDubaiDate(entry.entryDate)}
          </p>
        </div>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-[15px] font-bold text-[var(--color-ink)] tabular-nums-strict">
          {formatAed(entry.amountFils, { alwaysShowFils: true })}
        </p>
        <p
          className={`text-[12px] font-semibold ${
            entry.status === 'confirmed'
              ? 'text-[var(--color-receive)]'
              : entry.status === 'pending'
                ? 'text-[var(--color-warn)]'
                : 'text-[var(--color-owe)]'
          }`}
        >
          {entry.status === 'confirmed'
            ? 'Confirmed'
            : entry.status === 'pending'
              ? 'Pending'
              : 'Rejected'}
        </p>
      </div>
    </button>
  );
}
