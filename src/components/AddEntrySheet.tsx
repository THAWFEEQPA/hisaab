import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Camera,
  Car,
  Check,
  Delete,
  FileText,
  Home as HomeIcon,
  Minus,
  MoreHorizontal,
  Plus,
  ShoppingBasket,
  Store,
  Utensils,
  X,
  Zap,
} from 'lucide-react';
import { getTodayDubai } from '../lib/dubaiDate';
import { formatAed, parseAedToFils } from '../lib/money';
import { splitByShares, splitEqual, splitExact } from '../lib/splits';
import { useHisaab } from '../store/HisaabContext';
import {
  EXPENSE_CATEGORIES,
  type EntryType,
  type ExpenseCategory,
  type ExpensePayer,
  type SplitMethod,
} from '../types/hisaab';

interface AddEntrySheetProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (message: string) => void;
}

const ENTRY_TABS: Array<{ id: EntryType; label: string }> = [
  { id: 'expense', label: 'Expense' },
  { id: 'pool_topup', label: 'Top-up' },
  { id: 'pool_refund', label: 'Refund' },
  { id: 'settlement', label: 'Settle' },
];

const CATEGORY_ICONS: Record<ExpenseCategory, typeof ShoppingBasket> = {
  Groceries: ShoppingBasket,
  Meals: Utensils,
  Household: HomeIcon,
  Transport: Car,
  Bills: Zap,
  Other: MoreHorizontal,
};

const QUICK_SHOPS = ['Carrefour', 'Lulu', 'Spinneys', 'Noon', 'Al Mallah', 'Al Baik'];
const NUMPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'BACK'];

export function AddEntrySheet({ isOpen, onClose, onSaved }: AddEntrySheetProps) {
  const {
    group,
    activeMembers,
    currentMember,
    ledger,
    preferences,
    updatePreferences,
    addEntry,
    getMemberName,
  } = useHisaab();

  const myBalanceFils =
    ledger.memberBalances.find((m) => m.memberId === currentMember.id)
      ?.balanceFils ?? 0;
  const iShouldReceive = myBalanceFils > 0;

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [entryType, setEntryType] = useState<EntryType>('expense');
  const [amountStr, setAmountStr] = useState('');

  // Expense fields
  const [title, setTitle] = useState('');
  const [shop, setShop] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Groceries');
  const [entryDate, setEntryDate] = useState(() => getTodayDubai());
  const [paidBy, setPaidBy] = useState<ExpensePayer>({
    kind: 'member',
    memberId: currentMember.id,
  });
  const [splitMethod, setSplitMethod] = useState<SplitMethod>('equal');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>(() =>
    activeMembers.map((m) => m.id),
  );
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [shareWeights, setShareWeights] = useState<Record<string, number>>({});
  const [receiptPreview, setReceiptPreview] = useState<string | undefined>(
    undefined,
  );
  const [note, setNote] = useState('');

  // Inline expandable panels (keeps number pad visible by default for <10s entry)
  const [openPanel, setOpenPanel] = useState<
    null | 'payer' | 'split' | 'shop' | 'note'
  >(null);

  // Pool & Settlement fields
  const [poolMemberId, setPoolMemberId] = useState(currentMember.id);
  const [fromMemberId, setFromMemberId] = useState(
    () =>
      activeMembers.find((m) => m.id !== currentMember.id)?.id ??
      currentMember.id,
  );
  const [toMemberId, setToMemberId] = useState(currentMember.id);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setEntryType('expense');
    setAmountStr('');
    setTitle('');
    setShop('');
    setCategory('Groceries');
    setEntryDate(getTodayDubai());
    setPaidBy({ kind: 'member', memberId: currentMember.id });
    setSplitMethod('equal');
    const activeIds = activeMembers.map((m) => m.id);
    const remembered =
      preferences.defaultSplitPref === 'last'
        ? preferences.lastSplitMemberIds.filter((id) => activeIds.includes(id))
        : [];
    setSelectedMemberIds(remembered.length > 0 ? remembered : activeIds);
    setExactInputs({});
    const defaultWeights: Record<string, number> = {};
    for (const m of activeMembers) defaultWeights[m.id] = 1;
    setShareWeights(defaultWeights);
    setReceiptPreview(undefined);
    setNote('');
    setOpenPanel(null);
    setPoolMemberId(currentMember.id);
    setFromMemberId(
      activeMembers.find((m) => m.id !== currentMember.id)?.id ??
        currentMember.id,
    );
    setToMemberId(currentMember.id);
    setFormError(null);
  }, [
    isOpen,
    currentMember.id,
    activeMembers,
    preferences.defaultSplitPref,
    preferences.lastSplitMemberIds,
  ]);

  const amountFils = useMemo(() => {
    if (!amountStr) return 0;
    return parseAedToFils(amountStr) ?? 0;
  }, [amountStr]);

  const handlePadPress = (key: string) => {
    setFormError(null);
    setAmountStr((prev) => {
      if (key === 'BACK') return prev.slice(0, -1);
      if (key === '.') {
        if (prev.includes('.')) return prev;
        return prev === '' ? '0.' : `${prev}.`;
      }
      const dotIndex = prev.indexOf('.');
      if (dotIndex !== -1 && prev.length - dotIndex > 2) return prev;
      if (prev.length >= 9) return prev;
      if (prev === '0') return key;
      return `${prev}${key}`;
    });
  };

  const toggleSplitMember = (memberId: string) => {
    setSelectedMemberIds((prev) => {
      if (prev.includes(memberId)) {
        if (prev.length === 1) return prev;
        return prev.filter((id) => id !== memberId);
      }
      return [...prev, memberId];
    });
  };

  const computedSplits = useMemo(() => {
    if (amountFils <= 0 || selectedMemberIds.length === 0) {
      return { splits: [], error: null as string | null };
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
          throw new Error(`Enter a valid AED amount for ${getMemberName(id)}`);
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
    amountFils,
    selectedMemberIds,
    splitMethod,
    shareWeights,
    exactInputs,
    getMemberName,
  ]);

  const handleReceiptChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReceiptPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = () => {
    setFormError(null);
    if (amountFils <= 0) {
      setFormError('Tap the number pad to enter an AED amount.');
      return;
    }

    if (entryType === 'expense') {
      if (computedSplits.error || computedSplits.splits.length === 0) {
        setFormError(computedSplits.error ?? 'Check how the expense is split.');
        setOpenPanel('split');
        return;
      }
      const resolvedTitle =
        title.trim() || (shop.trim() ? `${category} · ${shop.trim()}` : category);

      addEntry({
        type: 'expense',
        amountFils,
        title: resolvedTitle,
        shop: shop.trim(),
        category,
        entryDate,
        paidBy,
        splitMethod,
        splits: computedSplits.splits,
        receiptUrl: receiptPreview,
        note: note.trim() || undefined,
      });

      updatePreferences({ lastSplitMemberIds: selectedMemberIds });

      onSaved?.(`Saved ${resolvedTitle} (${formatAed(amountFils)})`);
      onClose();
      return;
    }

    if (entryType === 'pool_topup') {
      addEntry({
        type: 'pool_topup',
        amountFils,
        memberId: poolMemberId,
        poolHolderMemberId: group.poolHolderMemberId,
        entryDate,
        note: note.trim() || undefined,
      });
      onSaved?.(`Added ${formatAed(amountFils)} to pool`);
      onClose();
      return;
    }

    if (entryType === 'pool_refund') {
      addEntry({
        type: 'pool_refund',
        amountFils,
        memberId: poolMemberId,
        poolHolderMemberId: group.poolHolderMemberId,
        entryDate,
        note: note.trim() || undefined,
      });
      onSaved?.(`Refunded ${formatAed(amountFils)} from pool`);
      onClose();
      return;
    }

    if (fromMemberId === toMemberId) {
      setFormError('Payer and receiver must be different members.');
      return;
    }
    addEntry({
      type: 'settlement',
      amountFils,
      fromMemberId,
      toMemberId,
      entryDate,
      note: note.trim() || undefined,
    });
    onSaved?.(
      `Settlement recorded — awaiting ${getMemberName(toMemberId)}'s confirmation`,
    );
    onClose();
  };

  if (!isOpen) return null;

  const payerText =
    paidBy.kind === 'pool'
      ? 'Pool'
      : paidBy.memberId === currentMember.id
        ? 'You'
        : getMemberName(paidBy.memberId);

  const splitText =
    splitMethod === 'equal'
      ? `Equal (${selectedMemberIds.length})`
      : splitMethod === 'exact'
        ? `Exact (${selectedMemberIds.length})`
        : `Shares (${selectedMemberIds.length})`;

  const formattedDisplay =
    amountStr === ''
      ? '0.00'
      : amountStr.includes('.')
        ? amountStr
        : `${amountStr}.00`;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end bg-[var(--color-surface-muted)]"
      role="dialog"
      aria-modal="true"
      aria-label="New Money Entry"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Top Sheet Header (Stitch style) */}
      <div className="mx-auto flex w-full max-w-md items-center justify-between px-5 pt-4 pb-3 text-[var(--color-ink)]">
        <div>
          <p className="text-[13px] font-medium text-[var(--color-ink-secondary)]">
            {group.name} · Quick add
          </p>
          <h2 className="text-[20px] font-bold leading-tight">
            New Money Entry
          </h2>
        </div>
        <button
          id="add-sheet-close"
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-ink)] shadow-xs"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Rounded Bottom Sheet */}
      <div className="animate-sheet-up mx-auto flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] bg-[var(--color-surface)] shadow-2xl">
        <div className="mx-auto mt-2.5 h-1.5 w-11 shrink-0 rounded-full bg-[var(--color-border-subtle)]" />

        <div className="flex-1 space-y-3.5 overflow-y-auto px-5 pt-3 pb-4">
          {/* Entry Type Pill Tabs */}
          <div
            className="grid grid-cols-4 gap-1 rounded-2xl bg-[var(--color-surface-muted)] p-1"
            role="tablist"
          >
            {ENTRY_TABS.map((tab) => {
              const active = entryType === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setEntryType(tab.id);
                    setOpenPanel(null);
                    setFormError(null);
                  }}
                  className={`min-h-[42px] rounded-xl text-[13px] font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--color-teal-primary)] text-white shadow-xs'
                      : 'text-[var(--color-ink)] hover:text-[var(--color-teal-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-xl bg-[var(--color-owe-soft)] px-3.5 py-2.5 text-sm font-medium text-[var(--color-owe)]"
            >
              {formError}
            </div>
          )}

          {/* Hero Amount Display */}
          <div className="py-1 text-center">
            <div className="inline-flex items-baseline justify-center gap-1.5">
              <span className="text-[18px] font-bold text-[var(--color-ink-secondary)]">
                AED
              </span>
              <span
                id="add-amount-display"
                className="text-[40px] leading-none font-bold tracking-tight text-[var(--color-ink)] tabular-nums-strict"
              >
                {formattedDisplay}
              </span>
            </div>
            {entryType === 'expense' && (
              <p className="mt-1.5 text-[13px] font-semibold text-[var(--color-teal-primary)] tabular-nums-strict">
                {splitMethod === 'equal'
                  ? `Equal split · ${selectedMemberIds.length} people · ${formatAed(
                      amountFils > 0
                        ? (splitEqual(amountFils, selectedMemberIds)[0]
                            ?.amountFils ?? 0)
                        : 0,
                      { alwaysShowFils: true },
                    )} each`
                  : `${splitText} · Tap Split to adjust`}
              </p>
            )}
          </div>

          {entryType === 'expense' && (
            <>
              {/* What Input */}
              <input
                id="input-expense-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="What for? (e.g. Carrefour groceries)"
                className="min-h-[46px] w-full rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-4 text-[15px] text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus:border-[var(--color-teal-primary)] focus:outline-none"
              />

              {/* Horizontal Category Pills */}
              <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
                {EXPENSE_CATEGORIES.map((cat) => {
                  const Icon = CATEGORY_ICONS[cat];
                  const active = category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-full px-4 text-[14px] font-semibold transition-colors ${
                        active
                          ? 'bg-[var(--color-teal-primary)] text-white'
                          : 'border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {cat}
                    </button>
                  );
                })}
              </div>

              {/* 1-Tap Individual / Selective Member Split Chips */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-[var(--color-ink-secondary)]">
                    Split between (tap to exclude)
                  </span>
                  <span className="font-semibold text-[var(--color-teal-primary)]">
                    {selectedMemberIds.length}/{activeMembers.length} included
                  </span>
                </div>
                <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
                  {activeMembers.map((m) => {
                    const included = selectedMemberIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleSplitMember(m.id)}
                        className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors ${
                          included
                            ? 'bg-[var(--color-teal-soft)] text-[var(--color-on-teal-soft)] border border-[var(--color-teal-primary)]/30'
                            : 'border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-canvas)] text-[var(--color-ink-muted)] line-through'
                        }`}
                      >
                        {included && <Check className="h-3.5 w-3.5" />}
                        {m.displayName}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Paid by & Split Mode 2-col Selectors */}
              <div className="grid grid-cols-2 gap-2.5">
                {group.poolHolderMemberId === currentMember.id ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPaidBy((prev) =>
                        prev.kind === 'pool'
                          ? { kind: 'member', memberId: currentMember.id }
                          : { kind: 'pool' },
                      )
                    }
                    className="flex min-h-[46px] items-center justify-between rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3.5 text-[14px]"
                  >
                    <span className="text-[var(--color-ink-secondary)]">
                      Paid by
                    </span>
                    <span className="font-bold text-[var(--color-ink)]">
                      {payerText}
                    </span>
                  </button>
                ) : (
                  <div className="flex min-h-[46px] items-center justify-between rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3.5 text-[14px]">
                    <span className="text-[var(--color-ink-secondary)]">
                      Paid by
                    </span>
                    <span className="font-bold text-[var(--color-ink)]">
                      You
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() =>
                    setOpenPanel((p) => (p === 'split' ? null : 'split'))
                  }
                  className={`flex min-h-[46px] items-center justify-between rounded-2xl border px-3.5 text-[14px] ${
                    openPanel === 'split'
                      ? 'border-[var(--color-teal-primary)] bg-[var(--color-surface-muted)]'
                      : 'border-[var(--color-border-subtle)] bg-[var(--color-canvas)]'
                  }`}
                >
                  <span className="text-[var(--color-ink-secondary)]">
                    Split
                  </span>
                  <span className="font-bold text-[var(--color-ink)]">
                    {splitText}
                  </span>
                </button>
              </div>

              {/* 3 Quick Option Pills: Shop, Receipt, Note */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setOpenPanel((p) => (p === 'shop' ? null : 'shop'))
                  }
                  className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold ${
                    shop || openPanel === 'shop'
                      ? 'border-[var(--color-teal-primary)] bg-[var(--color-teal-soft)] text-[var(--color-on-teal-soft)]'
                      : 'border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                  }`}
                >
                  <Store className="h-4 w-4" />
                  <span className="truncate">{shop || 'Shop'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold ${
                    receiptPreview
                      ? 'border-[var(--color-teal-primary)] bg-[var(--color-teal-soft)] text-[var(--color-on-teal-soft)]'
                      : 'border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                  }`}
                >
                  <Camera className="h-4 w-4" />
                  {receiptPreview ? 'Added' : 'Receipt'}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleReceiptChange}
                  className="sr-only"
                />

                <button
                  type="button"
                  onClick={() =>
                    setOpenPanel((p) => (p === 'note' ? null : 'note'))
                  }
                  className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold ${
                    note || openPanel === 'note'
                      ? 'border-[var(--color-teal-primary)] bg-[var(--color-teal-soft)] text-[var(--color-on-teal-soft)]'
                      : 'border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                  }`}
                >
                  <FileText className="h-4 w-4" />
                  Note
                </button>
              </div>

              {openPanel === 'split' && (
                <div className="space-y-2 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-3">
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--color-surface-muted)] p-1">
                    {(['equal', 'exact', 'shares'] as SplitMethod[]).map(
                      (method) => (
                        <button
                          key={method}
                          type="button"
                          onClick={() => setSplitMethod(method)}
                          className={`min-h-[36px] rounded-lg text-xs font-semibold capitalize ${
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

                  {activeMembers.map((m) => {
                    const included = selectedMemberIds.includes(m.id);
                    const splitRow = computedSplits.splits.find(
                      (s) => s.memberId === m.id,
                    );
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-surface)] px-3 py-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => toggleSplitMember(m.id)}
                          className="flex min-h-[40px] flex-1 items-center gap-2 text-left"
                        >
                          <span
                            className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                              included
                                ? 'border-[var(--color-teal-primary)] bg-[var(--color-teal-primary)] text-white'
                                : 'border-[var(--color-border-subtle)]'
                            }`}
                          >
                            {included && <Check className="h-3.5 w-3.5" />}
                          </span>
                          <span className="text-sm font-semibold text-[var(--color-ink)]">
                            {m.displayName}
                          </span>
                        </button>

                        {included && splitMethod === 'equal' && (
                          <span className="text-sm font-semibold text-[var(--color-teal-primary)] tabular-nums-strict">
                            {formatAed(splitRow?.amountFils ?? 0, {
                              alwaysShowFils: true,
                            })}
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
                            placeholder="0.00"
                            className="min-h-[38px] w-24 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-2 text-right text-sm font-semibold tabular-nums-strict"
                          />
                        )}

                        {included && splitMethod === 'shares' && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setShareWeights((prev) => ({
                                  ...prev,
                                  [m.id]: Math.max(1, (prev[m.id] ?? 1) - 1),
                                }))
                              }
                              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--color-surface-muted)]"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-7 text-center text-sm font-semibold tabular-nums-strict">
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
                              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--color-surface-muted)]"
                            >
                              <Plus className="h-3.5 w-3.5" />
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
              )}

              {openPanel === 'shop' && (
                <div className="space-y-2 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-3">
                  <input
                    id="input-expense-shop"
                    type="text"
                    value={shop}
                    onChange={(e) => setShop(e.target.value)}
                    placeholder="Shop name (e.g. Carrefour)"
                    className="min-h-[42px] w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_SHOPS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setShop(s);
                          setOpenPanel(null);
                        }}
                        className={`min-h-[34px] rounded-full px-3 text-xs font-semibold ${
                          shop === s
                            ? 'bg-[var(--color-teal-primary)] text-white'
                            : 'bg-[var(--color-surface-muted)] text-[var(--color-ink)]'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {openPanel === 'note' && (
                <div className="grid grid-cols-1 gap-2 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-3 sm:grid-cols-2">
                  <input
                    type="date"
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="min-h-[42px] rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                  />
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Short note"
                    className="min-h-[42px] rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]"
                  />
                </div>
              )}
            </>
          )}

          {entryType === 'pool_topup' && (
            <div className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-3.5 text-sm">
              <p className="font-semibold text-[var(--color-ink)]">
                Top-up by {currentMember.displayName} (You)
              </p>
              <p className="mt-0.5 text-xs text-[var(--color-ink-secondary)]">
                Cash handed to pool holder ({getMemberName(group.poolHolderMemberId)}).
              </p>
            </div>
          )}

          {entryType === 'pool_refund' && (
            group.poolHolderMemberId === currentMember.id ? (
              <div className="space-y-2">
                <p className="text-sm font-semibold text-[var(--color-ink-secondary)]">
                  Return pool cash to:
                </p>
                <div className="flex flex-wrap gap-2">
                  {activeMembers.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPoolMemberId(m.id)}
                      className={`min-h-[42px] rounded-full px-4 text-sm font-semibold ${
                        poolMemberId === m.id
                          ? 'bg-[var(--color-teal-primary)] text-white'
                          : 'border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] text-[var(--color-ink)]'
                      }`}
                    >
                      {m.displayName}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-[var(--color-owe-soft)] p-3.5 text-xs font-semibold text-[var(--color-owe)]">
                Only the pool holder ({getMemberName(group.poolHolderMemberId)}) can record a pool refund.
              </div>
            )
          )}

          {entryType === 'settlement' && (
            iShouldReceive ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-xs font-semibold text-[var(--color-ink-secondary)]">
                      Received from
                    </span>
                    <select
                      value={fromMemberId}
                      onChange={(e) => setFromMemberId(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3 text-sm font-semibold text-[var(--color-ink)]"
                    >
                      {activeMembers
                        .filter((m) => m.id !== currentMember.id)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.displayName}
                          </option>
                        ))}
                    </select>
                  </label>
                  <div className="block">
                    <span className="text-xs font-semibold text-[var(--color-ink-secondary)]">
                      Received by
                    </span>
                    <div className="mt-1 flex min-h-[44px] items-center rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3 text-sm font-bold text-[var(--color-ink)]">
                      {currentMember.displayName} (You)
                    </div>
                  </div>
                </div>
                <p className="rounded-xl bg-[var(--color-receive-soft)] px-3 py-2 text-xs font-medium text-[var(--color-receive)]">
                  Balances update immediately when you confirm receiving this payment.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-[var(--color-surface-muted)] p-3.5 text-xs font-semibold text-[var(--color-ink-secondary)]">
                Only the person supposed to receive money can mark a payment as paid.
              </div>
            )
          )}

          {/* One-Handed Number Pad (Always visible for <10s entry) */}
          <div
            className="grid grid-cols-3 gap-2 pt-1"
            aria-label="Amount number pad"
          >
            {NUMPAD_KEYS.map((key) => (
              <button
                key={key}
                id={`numpad-${key === '.' ? 'dot' : key.toLowerCase()}`}
                type="button"
                onClick={() => handlePadPress(key)}
                aria-label={key === 'BACK' ? 'Backspace' : key}
                className="flex min-h-[48px] items-center justify-center rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] text-[20px] font-bold text-[var(--color-ink)] tabular-nums-strict transition-transform active:scale-95"
              >
                {key === 'BACK' ? <Delete className="h-5 w-5" /> : key}
              </button>
            ))}
          </div>
        </div>

        {/* Full-Width Pill Save CTA */}
        <div className="shrink-0 px-5 pt-2 pb-safe">
          <button
            id="add-save-button"
            type="button"
            disabled={
              amountFils <= 0 ||
              (entryType === 'pool_refund' &&
                group.poolHolderMemberId !== currentMember.id) ||
              (entryType === 'settlement' && !iShouldReceive)
            }
            onClick={handleSave}
            className="glow-pill-primary flex min-h-[52px] w-full items-center justify-center rounded-full px-6 text-[16px] font-bold text-white shadow-md transition-opacity disabled:opacity-45"
          >
            Save {formatAed(amountFils, { alwaysShowFils: true })}
          </button>
        </div>
      </div>
    </div>
  );
}
