import type {
  DubaiDate,
  ExpenseEntry,
  Fils,
  Group,
  GroupLedgerSummary,
  GroupMember,
  MemberBalanceSummary,
  MoneyEntry,
  SettleUpTransfer,
  SettlementEntry,
} from '../types/hisaab';
import { isDateInRange } from './dubaiDate';
import { assertFils } from './money';

/**
 * Calculates every member's balance, the shared pool cash, invariant checks,
 * and the fewest practical Settle Up transfers.
 *
 * Formulas:
 * - Member balance = paidFromPocket + poolTopUps - expenseShare
 *                  + settlementsSent (confirmed) - settlementsReceived (confirmed)
 *                  - poolRefundsReceived
 * - Pool cash = poolTopUps - poolExpenses - poolRefunds
 * - Invariant: sum(all member balances) === poolCash
 */
export function calculateGroupLedger(
  members: GroupMember[],
  entries: MoneyEntry[],
  poolHolderMemberId: string,
): GroupLedgerSummary {
  const byId = new Map<string, MemberBalanceSummary>();

  for (const member of members) {
    byId.set(member.id, {
      memberId: member.id,
      displayName: member.displayName,
      paidFromPocketFils: 0,
      poolTopUpsFils: 0,
      expenseShareFils: 0,
      settlementsSentFils: 0,
      settlementsReceivedFils: 0,
      poolRefundsReceivedFils: 0,
      balanceFils: 0,
    });
  }

  const getRow = (memberId: string): MemberBalanceSummary => {
    const row = byId.get(memberId);
    if (!row) {
      throw new Error(`Unknown memberId referenced in ledger: ${memberId}`);
    }
    return row;
  };

  let poolTopUpsTotal = 0;
  let poolExpensesTotal = 0;
  let poolRefundsTotal = 0;
  let totalExpensesFils = 0;
  const pendingSettlements: SettlementEntry[] = [];

  for (const entry of entries) {
    // Ignore soft-deleted entries
    if (entry.deletedAt !== null) continue;

    assertFils(entry.amountFils, `entry(${entry.id}).amountFils`);
    if (entry.amountFils <= 0) {
      throw new Error(`Entry ${entry.id} has non-positive amountFils`);
    }

    switch (entry.type) {
      case 'expense': {
        totalExpensesFils += entry.amountFils;

        if (entry.paidBy.kind === 'member') {
          getRow(entry.paidBy.memberId).paidFromPocketFils += entry.amountFils;
        } else {
          poolExpensesTotal += entry.amountFils;
        }

        let splitSum = 0;
        for (const split of entry.splits) {
          assertFils(split.amountFils, `split(${entry.id}:${split.memberId})`);
          if (split.amountFils < 0) {
            throw new Error(`Negative split amount in entry ${entry.id}`);
          }
          getRow(split.memberId).expenseShareFils += split.amountFils;
          splitSum += split.amountFils;
        }

        if (splitSum !== entry.amountFils) {
          throw new Error(
            `Expense ${entry.id} splits sum (${splitSum}) !== amountFils (${entry.amountFils})`,
          );
        }
        break;
      }

      case 'pool_topup': {
        getRow(entry.memberId).poolTopUpsFils += entry.amountFils;
        poolTopUpsTotal += entry.amountFils;
        break;
      }

      case 'pool_refund': {
        getRow(entry.memberId).poolRefundsReceivedFils += entry.amountFils;
        poolRefundsTotal += entry.amountFils;
        break;
      }

      case 'settlement': {
        if (entry.status === 'pending') {
          pendingSettlements.push(entry);
        } else if (entry.status === 'confirmed') {
          // Only confirmed settlements count toward balances
          getRow(entry.fromMemberId).settlementsSentFils += entry.amountFils;
          getRow(entry.toMemberId).settlementsReceivedFils += entry.amountFils;
        }
        // 'rejected' settlements are ignored for balance math
        break;
      }
    }
  }

  let totalBalancesFils = 0;
  const memberBalances: MemberBalanceSummary[] = [];

  for (const row of byId.values()) {
    row.balanceFils =
      row.paidFromPocketFils +
      row.poolTopUpsFils -
      row.expenseShareFils +
      row.settlementsSentFils -
      row.settlementsReceivedFils -
      row.poolRefundsReceivedFils;

    totalBalancesFils += row.balanceFils;
    memberBalances.push(row);
  }

  const poolCashFils = poolTopUpsTotal - poolExpensesTotal - poolRefundsTotal;

  // Fundamental accounting invariant: sum of all member balances MUST equal pool cash
  if (totalBalancesFils !== poolCashFils) {
    throw new Error(
      `Ledger invariant violated: sum(balances)=${totalBalancesFils} !== poolCash=${poolCashFils}`,
    );
  }

  const settleUpTransfers = calculateSettleUp(
    memberBalances,
    poolCashFils,
    poolHolderMemberId,
  );

  return {
    memberBalances,
    poolCashFils,
    totalBalancesFils,
    totalExpensesFils,
    settleUpTransfers,
    pendingSettlements,
  };
}

/**
 * Computes the fewest practical payments to settle all balances to zero,
 * treating unspent pool cash as money the pool holder must hand out.
 */
export function calculateSettleUp(
  memberBalances: MemberBalanceSummary[],
  poolCashFils: Fils,
  poolHolderMemberId: string,
): SettleUpTransfer[] {
  assertFils(poolCashFils, 'poolCashFils');

  // Effective settlement position:
  // If poolCashFils > 0, the pool holder physically holds that cash and must hand it out,
  // so subtract poolCashFils from the pool holder's net position.
  // Sum of effective positions is guaranteed to be 0.
  const effective = memberBalances.map((m) => ({
    memberId: m.memberId,
    netFils:
      m.memberId === poolHolderMemberId
        ? m.balanceFils - poolCashFils
        : m.balanceFils,
  }));

  const effectiveSum = effective.reduce((acc, item) => acc + item.netFils, 0);
  if (effectiveSum !== 0) {
    throw new Error(
      `Effective settle-up positions must sum to 0, got ${effectiveSum}`,
    );
  }

  const debtors: Array<{ memberId: string; owesFils: Fils }> = [];
  const creditors: Array<{ memberId: string; getsFils: Fils }> = [];

  for (const item of effective) {
    if (item.netFils < 0) {
      debtors.push({ memberId: item.memberId, owesFils: -item.netFils });
    } else if (item.netFils > 0) {
      creditors.push({ memberId: item.memberId, getsFils: item.netFils });
    }
  }

  // Sort deterministically: largest amount first, then memberId
  const sortDebtors = () =>
    debtors.sort(
      (a, b) => b.owesFils - a.owesFils || a.memberId.localeCompare(b.memberId),
    );
  const sortCreditors = () =>
    creditors.sort(
      (a, b) => b.getsFils - a.getsFils || a.memberId.localeCompare(b.memberId),
    );

  const transfers: SettleUpTransfer[] = [];

  // Pass 1: Match exact opposite pairs (debtor === creditor) to minimize payment count
  sortDebtors();
  sortCreditors();

  for (let i = debtors.length - 1; i >= 0; i -= 1) {
    const debtor = debtors[i];
    const matchIdx = creditors.findIndex((c) => c.getsFils === debtor.owesFils);
    if (matchIdx !== -1) {
      const creditor = creditors[matchIdx];
      transfers.push({
        fromMemberId: debtor.memberId,
        toMemberId: creditor.memberId,
        amountFils: debtor.owesFils,
        fromPoolCash:
          debtor.memberId === poolHolderMemberId && poolCashFils > 0,
      });
      debtors.splice(i, 1);
      creditors.splice(matchIdx, 1);
    }
  }

  // Pass 2: Greedy largest-debtor to largest-creditor matching
  while (debtors.length > 0 && creditors.length > 0) {
    sortDebtors();
    sortCreditors();

    const debtor = debtors[0];
    const creditor = creditors[0];
    const amountFils = Math.min(debtor.owesFils, creditor.getsFils);

    transfers.push({
      fromMemberId: debtor.memberId,
      toMemberId: creditor.memberId,
      amountFils,
      fromPoolCash: debtor.memberId === poolHolderMemberId && poolCashFils > 0,
    });

    debtor.owesFils -= amountFils;
    creditor.getsFils -= amountFils;

    if (debtor.owesFils === 0) debtors.shift();
    if (creditor.getsFils === 0) creditors.shift();
  }

  // Keep output order deterministic and clean (largest transfer first, then payer ID)
  transfers.sort(
    (a, b) =>
      b.amountFils - a.amountFils ||
      a.fromMemberId.localeCompare(b.fromMemberId) ||
      a.toMemberId.localeCompare(b.toMemberId),
  );

  return transfers;
}

/**
 * Checks whether a member is allowed to leave the group.
 * Rule: Members can leave only when their balance is zero (and if they hold pool cash,
 * pool cash must be zero or transferred to another holder first).
 */
export function canMemberLeave(
  memberId: string,
  ledger: GroupLedgerSummary,
  group: Pick<Group, 'adminMemberId' | 'poolHolderMemberId'>,
): { allowed: boolean; reason?: string } {
  const row = ledger.memberBalances.find((m) => m.memberId === memberId);
  if (!row) {
    return { allowed: false, reason: 'Member not found in group.' };
  }
  if (row.balanceFils !== 0) {
    return {
      allowed: false,
      reason: 'Balance must be AED 0 before leaving the group.',
    };
  }
  if (group.poolHolderMemberId === memberId && ledger.poolCashFils !== 0) {
    return {
      allowed: false,
      reason:
        'Transfer the pool holder role or refund remaining pool cash before leaving.',
    };
  }
  if (group.adminMemberId === memberId) {
    return {
      allowed: false,
      reason: 'Transfer group admin role to another member before leaving.',
    };
  }
  return { allowed: true };
}

/**
 * Computes total spend and per-person average share for a given Dubai date range (e.g. a Mon–Sun week).
 */
export function calculatePeriodSpend(
  entries: MoneyEntry[],
  activeMemberCount: number,
  startDate: DubaiDate,
  endDate: DubaiDate,
): {
  totalSpendFils: Fils;
  perPersonAverageFils: Fils;
  expenseCount: number;
  expenses: ExpenseEntry[];
} {
  const expenses = entries.filter(
    (e): e is ExpenseEntry =>
      e.type === 'expense' &&
      e.deletedAt === null &&
      isDateInRange(e.entryDate, startDate, endDate),
  );

  const totalSpendFils = expenses.reduce((sum, e) => sum + e.amountFils, 0);
  const perPersonAverageFils =
    activeMemberCount > 0
      ? Math.floor(
          (totalSpendFils + Math.floor(activeMemberCount / 2)) /
            activeMemberCount,
        )
      : 0;

  return {
    totalSpendFils,
    perPersonAverageFils,
    expenseCount: expenses.length,
    expenses,
  };
}
