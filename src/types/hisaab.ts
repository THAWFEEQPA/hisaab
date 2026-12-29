/**
 * Integer currency unit in UAE fils (1 AED = 100 fils).
 * Never store or compute money with floating-point numbers.
 */
export type Fils = number;

export const EXPENSE_CATEGORIES = [
  'Groceries',
  'Meals',
  'Household',
  'Transport',
  'Bills',
  'Other',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export type SplitMethod = 'equal' | 'exact' | 'shares';

export type MemberRole = 'admin' | 'member';

export type SettlementStatus = 'pending' | 'confirmed' | 'rejected';

export type EntryType = 'expense' | 'pool_topup' | 'pool_refund' | 'settlement';

export type AuditAction =
  | 'created'
  | 'updated'
  | 'deleted'
  | 'confirmed'
  | 'rejected';

/** ISO calendar date in Asia/Dubai timezone: YYYY-MM-DD */
export type DubaiDate = string;

export type ThemeMode = 'light' | 'dark' | 'system';

export type DefaultSplitPref = 'all' | 'last';

export type WhatsAppReminderStyle = 'polite' | 'short';

export interface UserPreferences {
  themeMode: ThemeMode;
  defaultSplitPref: DefaultSplitPref;
  lastSplitMemberIds: string[];
  whatsAppStyle: WhatsAppReminderStyle;
}

export interface Group {
  id: string;
  name: string;
  inviteCode: string;
  adminMemberId: string;
  /** Up to 3 additional co-admins assigned by an admin */
  coAdminMemberIds: string[];
  poolHolderMemberId: string;
  /** Optional weekly spending budget in integer fils */
  weeklyBudgetFils: Fils | null;
  /** Percentage of weekly budget at which to show an alert (e.g. 80, 90, 100) */
  budgetAlertPercent: number;
  createdAt: string;
}

export interface GroupMember {
  id: string;
  groupId: string;
  userId: string | null;
  displayName: string;
  phone?: string;
  avatarUrl?: string;
  role: MemberRole;
  joinedAt: string;
  /** Non-null when the member has left (only allowed when balance === 0) */
  leftAt: string | null;
}

export type ExpensePayer =
  | { kind: 'member'; memberId: string }
  | { kind: 'pool' };

export interface ExpenseSplit {
  memberId: string;
  amountFils: Fils;
  /** Used when splitMethod === 'shares' */
  shareWeight?: number;
}

interface BaseEntry {
  id: string;
  /** Client-generated UUID for idempotent offline sync without duplicates */
  clientId: string;
  groupId: string;
  entryDate: DubaiDate;
  note?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ExpenseEntry extends BaseEntry {
  type: 'expense';
  amountFils: Fils;
  title: string;
  shop: string;
  category: ExpenseCategory;
  paidBy: ExpensePayer;
  splitMethod: SplitMethod;
  splits: ExpenseSplit[];
  receiptUrl?: string;
}

export interface PoolTopUpEntry extends BaseEntry {
  type: 'pool_topup';
  amountFils: Fils;
  memberId: string;
  poolHolderMemberId: string;
}

export interface PoolRefundEntry extends BaseEntry {
  type: 'pool_refund';
  amountFils: Fils;
  memberId: string;
  poolHolderMemberId: string;
}

export interface SettlementEntry extends BaseEntry {
  type: 'settlement';
  amountFils: Fils;
  fromMemberId: string;
  toMemberId: string;
  status: SettlementStatus;
  confirmedAt: string | null;
  confirmedBy: string | null;
}

export type MoneyEntry =
  | ExpenseEntry
  | PoolTopUpEntry
  | PoolRefundEntry
  | SettlementEntry;

export interface EntryAuditLog {
  id: string;
  groupId: string;
  entryId: string;
  entryType: EntryType;
  action: AuditAction;
  actorMemberId: string;
  summary: string;
  beforeSnapshot: Record<string, unknown> | null;
  afterSnapshot: Record<string, unknown> | null;
  createdAt: string;
}

export interface MemberBalanceSummary {
  memberId: string;
  displayName: string;
  /** Total paid directly from own pocket for expenses */
  paidFromPocketFils: Fils;
  /** Total cash contributed to the shared pool */
  poolTopUpsFils: Fils;
  /** Total share of all expenses (both member-paid and pool-paid) */
  expenseShareFils: Fils;
  /** Confirmed settlements sent to other members */
  settlementsSentFils: Fils;
  /** Confirmed settlements received from other members */
  settlementsReceivedFils: Fils;
  /** Pool cash refunded back to this member */
  poolRefundsReceivedFils: Fils;
  /**
   * Net balance in fils:
   * paidFromPocket + poolTopUps - expenseShare + settlementsSent - settlementsReceived - poolRefundsReceived
   * Positive => should get money back. Negative => owes money.
   */
  balanceFils: Fils;
}

export interface SettleUpTransfer {
  fromMemberId: string;
  toMemberId: string;
  amountFils: Fils;
  /** True when the payer is the pool holder handing out unspent pool cash */
  fromPoolCash: boolean;
}

export interface GroupLedgerSummary {
  memberBalances: MemberBalanceSummary[];
  /** Pool cash = top-ups - pool expenses - pool refunds */
  poolCashFils: Fils;
  /** Sum of all member balances; must always equal poolCashFils */
  totalBalancesFils: Fils;
  /** Total confirmed expenses (both pocket-paid and pool-paid) */
  totalExpensesFils: Fils;
  /** Fewest practical payments to bring all balances and pool cash to zero */
  settleUpTransfers: SettleUpTransfer[];
  /** Pending (unconfirmed) settlements that do not yet affect balances */
  pendingSettlements: SettlementEntry[];
}
