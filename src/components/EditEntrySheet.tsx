import { useEffect, useMemo, useState } from 'react';
import { Check, History, Lock, Minus, Plus, Trash2, X } from 'lucide-react';
import { formatAed, parseAedToFils } from '../lib/money';
import { canEditOrDeleteEntry } from '../lib/permissions';
import { splitByShares, splitEqual, splitExact } from '../lib/splits';
import { useHisaab } from '../store/HisaabContext';
import {
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ExpensePayer,
  type MoneyEntry,
  type SplitMethod,
} from '../types/hisaab';

interface EditEntrySheetProps {
  entry: MoneyEntry | null;
  onClose: () => void;
  onNotify: (message: string) => void;
}

function filsToEditableAed(fils: number): string {
  const whole = Math.floor(fils / 100);
  const rem = fils % 100;
  return rem === 0 ? String(whole) : `${whole}.${String(rem).padStart(2, '0')}`;
}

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

export function EditEntrySheet({
  entry,
  onClose,
  onNotify,
}: EditEntrySheetProps) {
  const {
    group,
    activeMembers,
    currentMember,
    auditLogs,
    updateEntry,
    deleteEntry,
    getMemberName,
  } = useHisaab();

  const canModify = entry ? canEditOrDeleteEntry(entry, currentMember.id) : false;

  const [amountStr, setAmountStr] = useState('');
  const [entryDate, setEntryDate] = useState('');
  const [note, setNote] = useState('');

  // Expense fields
  const [title, setTitle] = useState('');
  const [shop, setShop] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Groceries');
  const [paidBy, setPaidBy] = useState<ExpensePayer>({ kind: 'pool' });
  const [splitMethod, setSplitMethod] = useState<SplitMethod>('equal');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [shareWeights, setShareWeights] = useState<Record<string, number>>({});

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!entry) return;
    setAmountStr(filsToEditableAed(entry.amountFils));
    setEntryDate(entry.entryDate);
    setNote(entry.note ?? '');
    setConfirmDelete(false);
    setFormError(null);

    if (entry.type === 'expense') {
      setTitle(entry.title);
      setShop(entry.shop);
      setCategory(entry.category);
      setPaidBy(entry.paidBy);
      setSplitMethod(entry.splitMethod);
      setSelectedMemberIds(entry.splits.map((s) => s.memberId));

      const exactMap: Record<string, string> = {};
      const weightMap: Record<string, number> = {};
      for (const m of activeMembers) {
        weightMap[m.id] = 1;
      }
      for (const s of entry.splits) {
        exactMap[s.memberId] = filsToEditableAed(s.amountFils);
        weightMap[s.memberId] = s.shareWeight ?? 1;
      }
      setExactInputs(exactMap);
      setShareWeights(weightMap);
    }
  }, [entry, activeMembers]);

  const amountFils = useMemo(() => {
    const parsed = parseAedToFils(amountStr);
    return parsed ?? 0;
  }, [amountStr]);

  const computedSplits = useMemo(() => {
    if (!entry || entry.type !== 'expense') {
      return { splits: [], error: null as string | null };
    }
    if (amountFils <= 0 || selectedMemberIds.length === 0) {
      return { splits: [], error: 'Enter a valid amount and at least one member.' };
    }

    try {
      if (splitMethod === 'equal') {
        return { splits: splitEqual(amountFils, selectedMemberIds), error: null };
      }
      if (splitMethod === 'shares') {
        return {
          splits: splitByShares(
            amountFils,
            selectedMemberIds.map((id) => ({
              memberId: id,
              shareWeight: shareWeights[id] ?? 1,
            })),
          ),
          error: null,
        };
      }
      const allocations = selectedMemberIds.map((id) => {
        const raw = exactInputs[id] ?? '';
        const parsed = raw.trim() === '' ? 0 : parseAedToFils(raw);
        if (parsed === null) {
          throw new Error(`Invalid AED amount for ${getMemberName(id)}`);
        }
        return { memberId: id, amountFils: parsed };
      });
      return { splits: splitExact(amountFils, allocations), error: null };
    } catch (err) {
      return {
        splits: [],
        error: err instanceof Error ? err.message : 'Invalid split',
      };
    }
  }, [
    entry,
    amountFils,
    selectedMemberIds,
    splitMethod,
    shareWeights,
    exactInputs,
    getMemberName,
  ]);

  const entryLogs = useMemo(() => {
    if (!entry) return [];
    return auditLogs.filter((l) => l.entryId === entry.id);
  }, [auditLogs, entry]);

  if (!entry) return null;

  if (!canModify) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[1px]"
        role="dialog"
        aria-modal="true"
        aria-label="Entry details (read-only)"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="animate-sheet-up flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border-t border-[var(--color-border-subtle)] bg-[var(--color-surface)] shadow-xl">
          <div className="flex shrink-0 items-center justify-between border-b border-[var(--color-border-subtle)] px-4 py-3">
            <h2 className="text-base font-bold text-[var(--color-ink)]">
              Entry Details
            </h2>
            <button
              id="edit-sheet-close"
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--color-ink-secondary)]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
            <div className="flex items-start gap-2.5 rounded-2xl bg-[var(--color-surface-muted)] p-3.5 text-sm text-[var(--color-ink-secondary)]">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-teal-primary)]" />
              <p>
                Added by{' '}
                <strong className="font-semibold text-[var(--color-ink)]">
                  {getMemberName(entry.createdBy)}
                </strong>
                . Only {getMemberName(entry.createdBy)} can edit or delete this
                entry.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm text-[var(--color-ink-secondary)]">
                  Amount
                </span>
                <span className="text-xl font-bold text-[var(--color-ink)] tabular-nums-strict">
                  {formatAed(entry.amountFils, { alwaysShowFils: true })}
                </span>
              </div>
              {entry.type === 'expense' && (
                <>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[var(--color-ink-secondary)]">What</span>
                    <span className="font-semibold text-[var(--color-ink)]">
                      {entry.title}
                    </span>
                  </div>
                  {entry.shop && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-[var(--color-ink-secondary)]">Shop</span>
                      <span className="font-semibold text-[var(--color-ink)]">
                        {entry.shop}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[var(--color-ink-secondary)]">
                      Category
                    </span>
                    <span className="font-semibold text-[var(--color-ink)]">
                      {entry.category}
                    </span>
                  </div>
                  <div className="border-t border-[var(--color-border-subtle)] pt-2.5 space-y-1.5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-ink-muted)]">
                      Split ({entry.splits.length} members)
                    </p>
                    {entry.splits.map((s) => (
                      <div
                        key={s.memberId}
                        className="flex items-center justify-between text-sm"
                      >
                        <span className="text-[var(--color-ink)]">
                          {getMemberName(s.memberId)}
                        </span>
                        <span className="font-semibold text-[var(--color-ink)] tabular-nums-strict">
                          {formatAed(s.amountFils, { alwaysShowFils: true })}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
              {entry.note && (
                <p className="border-t border-[var(--color-border-subtle)] pt-2 text-xs text-[var(--color-ink-secondary)]">
                  Note: {entry.note}
                </p>
              )}
            </div>

            {entryLogs.length > 0 && (
              <div className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--color-ink-muted)]">
                  <History className="h-3.5 w-3.5" />
                  Change history ({entryLogs.length})
                </div>
                <ul className="mt-2 space-y-2">
                  {entryLogs.map((log) => (
                    <li
                      key={log.id}
                      className="text-xs text-[var(--color-ink-secondary)]"
                    >
                      <span className="font-semibold text-[var(--color-ink)]">
                        {getMemberName(log.actorMemberId)}
                      </span>{' '}
                      · {log.summary}{' '}
                      <span className="text-[var(--color-ink-muted)]">
                        ({formatDubaiTimestamp(log.createdAt)})
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const isPoolHolder = group.poolHolderMemberId === currentMember.id;

  const toggleSplitMember = (memberId: string) => {
    setSelectedMemberIds((prev) => {
      if (prev.includes(memberId)) {
        if (prev.length === 1) return prev;
        return prev.filter((id) => id !== memberId);
      }
      return [...prev, memberId];
    });
  };

  const handleSave = () => {
    setFormError(null);
    if (amountFils <= 0) {
      setFormError('Amount must be greater than AED 0.');
      return;
    }

    const changes: string[] = [];
    if (amountFils !== entry.amountFils) {
      changes.push(`${formatAed(entry.amountFils)} → ${formatAed(amountFils)}`);
    }
    if (entryDate !== entry.entryDate) {
      changes.push(`date ${entry.entryDate} → ${entryDate}`);
    }

    if (entry.type === 'expense') {
      if (computedSplits.error || computedSplits.splits.length === 0) {
        setFormError(computedSplits.error ?? 'Check split amounts.');
        return;
      }
      const nextTitle = title.trim() || category;
      const nextShop = shop.trim();
      if (nextTitle !== entry.title) {
        changes.push(`title "${nextTitle}"`);
      }
      if (nextShop !== entry.shop) {
        changes.push(`shop "${nextShop || 'none'}"`);
      }
      if (category !== entry.category) {
        changes.push(`category ${category}`);
      }
      const summary =
        changes.length > 0
          ? `Edited ${nextTitle}: ${changes.join(', ')}`
          : `Updated ${nextTitle} details`;

      updateEntry(
        entry.id,
        {
          ...entry,
          amountFils,
          title: nextTitle,
          shop: nextShop,
          category,
          entryDate,
          paidBy,
          splitMethod,
          splits: computedSplits.splits,
          note: note.trim() || undefined,
        },
        summary,
      );
      onNotify(`Saved changes to ${nextTitle}`);
      onClose();
      return;
    }

    const label =
      entry.type === 'pool_topup'
        ? 'Pool top-up'
        : entry.type === 'pool_refund'
          ? 'Pool refund'
          : 'Settlement';
    const summary =
      changes.length > 0
        ? `Edited ${label}: ${changes.join(', ')}`
        : `Updated ${label} note`;

    updateEntry(
      entry.id,
      {
        ...entry,
        amountFils,
        entryDate,
        note: note.trim() || undefined,
      },
      summary,
    );
    onNotify(`Saved changes to ${label}`);
    onClose();
  };

  const handleDelete = () => {
    deleteEntry(entry.id);
    onNotify('Entry deleted (recorded in change log)');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Edit entry"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-sheet-up flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border-t border-[var(--color-border-subtle)] bg-[var(--color-surface)] shadow-xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--color-border-subtle)] px-4 py-3">
          <h2 className="text-base font-semibold text-[var(--color-ink)]">
            Edit entry
          </h2>
          <button
            id="edit-sheet-close"
            type="button"
            onClick={onClose}
            aria-label="Close edit sheet"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--color-ink-secondary)] hover:bg-[var(--color-surface-muted)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {formError && (
            <div
              role="alert"
              className="rounded-xl bg-[var(--color-owe-soft)] px-3.5 py-2.5 text-sm font-medium text-[var(--color-owe)]"
            >
              {formError}
            </div>
          )}

          {/* Amount */}
          <label className="block">
            <span className="text-sm font-medium text-[var(--color-ink-secondary)]">
              Amount (AED)
            </span>
            <input
              id="edit-amount-input"
              type="text"
              inputMode="decimal"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              className="mt-1 min-h-[48px] w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3.5 text-xl font-bold text-[var(--color-ink)] tabular-nums-strict focus:border-[var(--color-teal-primary)] focus:outline-none"
            />
          </label>

          {entry.type === 'expense' && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-sm font-medium text-[var(--color-ink-secondary)]">
                    What
                  </span>
                  <input
                    id="edit-title-input"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3.5 text-base text-[var(--color-ink)]"
                  />
                </label>

                <label className="block">
                  <span className="text-sm font-medium text-[var(--color-ink-secondary)]">
                    Shop
                  </span>
                  <input
                    id="edit-shop-input"
                    type="text"
                    value={shop}
                    onChange={(e) => setShop(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3.5 text-base text-[var(--color-ink)]"
                  />
                </label>
              </div>

              {/* Category */}
              <div>
                <span className="text-sm font-medium text-[var(--color-ink-secondary)]">
                  Category
                </span>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`min-h-[44px] rounded-xl px-3.5 text-sm font-medium ${
                        category === cat
                          ? 'bg-[var(--color-teal-primary)] text-white'
                          : 'border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] text-[var(--color-ink)]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Paid by (locked to your own name or Pool if pool holder) */}
              <div>
                <span className="text-sm font-medium text-[var(--color-ink-secondary)]">
                  Paid by
                </span>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPaidBy({ kind: 'member', memberId: currentMember.id })
                    }
                    className={`min-h-[44px] rounded-xl px-3.5 text-sm font-medium ${
                      paidBy.kind === 'member'
                        ? 'bg-[var(--color-teal-primary)] text-white'
                        : 'border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] text-[var(--color-ink)]'
                    }`}
                  >
                    {currentMember.displayName} (You)
                  </button>
                  {isPoolHolder && (
                    <button
                      type="button"
                      onClick={() => setPaidBy({ kind: 'pool' })}
                      className={`min-h-[44px] rounded-xl px-3.5 text-sm font-medium ${
                        paidBy.kind === 'pool'
                          ? 'bg-[var(--color-teal-primary)] text-white'
                          : 'border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] text-[var(--color-ink)]'
                      }`}
                    >
                      Shared Pool
                    </button>
                  )}
                </div>
              </div>

              {/* Split */}
              <div className="space-y-2 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--color-ink)]">
                    Split between
                  </span>
                  <div className="flex rounded-lg bg-[var(--color-surface-muted)] p-0.5">
                    {(['equal', 'exact', 'shares'] as SplitMethod[]).map(
                      (method) => (
                        <button
                          key={method}
                          type="button"
                          onClick={() => setSplitMethod(method)}
                          className={`min-h-[34px] rounded-md px-2.5 text-xs font-semibold capitalize ${
                            splitMethod === method
                              ? 'bg-[var(--color-surface)] text-[var(--color-teal-primary)] shadow-xs'
                              : 'text-[var(--color-ink-secondary)]'
                          }`}
                        >
                          {method}
                        </button>
                      ),
                    )}
                  </div>
                </div>

                {activeMembers.map((m) => {
                  const included = selectedMemberIds.includes(m.id);
                  const splitRow = computedSplits.splits.find(
                    (s) => s.memberId === m.id,
                  );
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-surface)] px-3 py-2"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSplitMember(m.id)}
                        className="flex min-h-[44px] flex-1 items-center gap-2.5 text-left"
                      >
                        <span
                          className={`flex h-6 w-6 items-center justify-center rounded-md border ${
                            included
                              ? 'border-[var(--color-teal-primary)] bg-[var(--color-teal-primary)] text-white'
                              : 'border-[var(--color-border-subtle)]'
                          }`}
                        >
                          {included && <Check className="h-4 w-4" />}
                        </span>
                        <span className="text-base font-medium text-[var(--color-ink)]">
                          {m.displayName}
                        </span>
                      </button>

                      {included && splitMethod === 'equal' && (
                        <span className="text-sm font-semibold text-[var(--color-ink-secondary)] tabular-nums-strict">
                          {formatAed(splitRow?.amountFils ?? 0)}
                        </span>
                      )}

                      {included && splitMethod === 'exact' && (
                        <input
                          type="text"
                          inputMode="decimal"
                          value={exactInputs[m.id] ?? ''}
                          onChange={(e) =>
                            setExactInputs((prev) => ({
                              ...prev,
                              [m.id]: e.target.value,
                            }))
                          }
                          className="min-h-[40px] w-24 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-2.5 text-right text-sm font-semibold text-[var(--color-ink)] tabular-nums-strict"
                        />
                      )}

                      {included && splitMethod === 'shares' && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setShareWeights((prev) => ({
                                ...prev,
                                [m.id]: Math.max(1, (prev[m.id] ?? 1) - 1),
                              }))
                            }
                            className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--color-surface-muted)]"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="w-8 text-center text-sm font-semibold tabular-nums-strict">
                            {shareWeights[m.id] ?? 1}x
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setShareWeights((prev) => ({
                                ...prev,
                                [m.id]: (prev[m.id] ?? 1) + 1,
                              }))
                            }
                            className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--color-surface-muted)]"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {computedSplits.error && (
                  <p className="text-xs font-medium text-[var(--color-owe)]">
                    {computedSplits.error}
                  </p>
                )}
              </div>
            </>
          )}

          {/* Date & Note */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium text-[var(--color-ink-secondary)]">
                Date (Asia/Dubai)
              </span>
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3.5 text-base text-[var(--color-ink)]"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium text-[var(--color-ink-secondary)]">
                Note
              </span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional note"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3.5 text-base text-[var(--color-ink)]"
              />
            </label>
          </div>

          {/* Entry-specific Change Log */}
          {entryLogs.length > 0 && (
            <div className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--color-ink-muted)]">
                <History className="h-3.5 w-3.5" />
                Change history ({entryLogs.length})
              </div>
              <ul className="mt-2 space-y-2">
                {entryLogs.map((log) => (
                  <li key={log.id} className="text-xs text-[var(--color-ink-secondary)]">
                    <span className="font-semibold text-[var(--color-ink)]">
                      {getMemberName(log.actorMemberId)}
                    </span>{' '}
                    · {log.summary}{' '}
                    <span className="text-[var(--color-ink-muted)]">
                      ({formatDubaiTimestamp(log.createdAt)})
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Delete with confirmation */}
          <div className="pt-1">
            {!confirmDelete ? (
              <button
                id="edit-delete-button"
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] text-sm font-semibold text-[var(--color-owe)] hover:bg-[var(--color-owe-soft)]"
              >
                <Trash2 className="h-4 w-4" />
                Delete entry
              </button>
            ) : (
              <div className="rounded-2xl bg-[var(--color-owe-soft)] p-3.5">
                <p className="text-sm font-medium text-[var(--color-owe)]">
                  Delete this entry? Balances will recalculate and the deletion stays visible in the change log.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    id="edit-confirm-delete"
                    type="button"
                    onClick={handleDelete}
                    className="min-h-[44px] rounded-xl bg-[var(--color-owe)] px-3 text-sm font-semibold text-white"
                  >
                    Yes, delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[44px] rounded-xl bg-[var(--color-surface)] px-3 text-sm font-semibold text-[var(--color-ink)]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Save Footer */}
        <div className="shrink-0 border-t border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-4 pt-3 pb-safe">
          <button
            id="edit-save-button"
            type="button"
            onClick={handleSave}
            className="flex min-h-[52px] w-full items-center justify-center rounded-2xl bg-[var(--color-teal-primary)] px-5 text-base font-semibold text-white hover:bg-[var(--color-teal-primary-hover)]"
          >
            Save changes
          </button>
        </div>
      </div>
    </div>
  );
}
