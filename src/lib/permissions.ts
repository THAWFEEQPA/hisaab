import type {
  ExpensePayer,
  Group,
  GroupLedgerSummary,
  MoneyEntry,
  SettleUpTransfer,
  SettlementEntry,
} from '../types/hisaab';
import { formatAed } from './money';

export const MAX_CO_ADMINS = 3;

export function isPrimaryAdmin(
  memberId: string,
  group: Pick<Group, 'adminMemberId'>,
): boolean {
  return group.adminMemberId === memberId;
}

export function isGroupAdmin(
  memberId: string,
  group: Pick<Group, 'adminMemberId' | 'coAdminMemberIds'>,
): boolean {
  return (
    group.adminMemberId === memberId ||
    (group.coAdminMemberIds ?? []).includes(memberId)
  );
}

/**
 * Everyone can edit their own display name; group admins can also fix other members' names.
 */
export function canEditMemberName(
  actorMemberId: string,
  targetMemberId: string,
  group: Pick<Group, 'adminMemberId' | 'coAdminMemberIds'>,
): boolean {
  return actorMemberId === targetMemberId || isGroupAdmin(actorMemberId, group);
}

/**
 * Admins can assign up to 3 co-admins (MAX_CO_ADMINS) and remove co-admin status.
 * The primary admin cannot be demoted via co-admin toggle.
 */
export function canToggleCoAdmin(
  actorMemberId: string,
  targetMemberId: string,
  group: Pick<Group, 'adminMemberId' | 'coAdminMemberIds'>,
): { allowed: boolean; reason?: string } {
  if (!isGroupAdmin(actorMemberId, group)) {
    return { allowed: false, reason: 'Only admins can manage co-admins.' };
  }
  if (targetMemberId === group.adminMemberId) {
    return {
      allowed: false,
      reason: 'Primary admin role cannot be removed here.',
    };
  }
  const currentCoAdmins = group.coAdminMemberIds ?? [];
  const isAlreadyCoAdmin = currentCoAdmins.includes(targetMemberId);
  if (!isAlreadyCoAdmin && currentCoAdmins.length >= MAX_CO_ADMINS) {
    return {
      allowed: false,
      reason: `Maximum of ${MAX_CO_ADMINS} co-admins already assigned.`,
    };
  }
  return { allowed: true };
}

/**
 * Admins can remove another member only when that member's balance is AED 0.00
 * and they are not currently holding unspent pool cash (and not the Primary Admin).
 */
export function canRemoveMember(
  actorMemberId: string,
  targetMemberId: string,
  group: Pick<Group, 'adminMemberId' | 'coAdminMemberIds' | 'poolHolderMemberId'>,
  ledger: GroupLedgerSummary,
): { allowed: boolean; reason?: string } {
  if (!isGroupAdmin(actorMemberId, group)) {
    return { allowed: false, reason: 'Only admins can remove members.' };
  }
  if (targetMemberId === group.adminMemberId) {
    return { allowed: false, reason: 'The primary admin cannot be removed.' };
  }
  if (targetMemberId === actorMemberId) {
    return {
      allowed: false,
      reason: 'Use Leave Group to remove yourself.',
    };
  }
  const bal = ledger.memberBalances.find((b) => b.memberId === targetMemberId);
  if (bal && bal.balanceFils !== 0) {
    const sign = bal.balanceFils > 0 ? '+' : '-';
    return {
      allowed: false,
      reason: `Balance must be AED 0.00 before removal (currently ${sign}${formatAed(Math.abs(bal.balanceFils))}).`,
    };
  }
  if (targetMemberId === group.poolHolderMemberId && ledger.poolCashFils > 0) {
    return {
      allowed: false,
      reason: `Reassign the pool holder first (holds ${formatAed(ledger.poolCashFils)} in pool cash).`,
    };
  }
  return { allowed: true };
}

/**
 * Only the member who created an entry may edit or delete it.
 */
export function canEditOrDeleteEntry(
  entry: Pick<MoneyEntry, 'createdBy'>,
  currentMemberId: string,
): boolean {
  return entry.createdBy === currentMemberId;
}

/**
 * A user may only record an expense paid by themselves,
 * or paid from the Shared Pool if they are the named pool holder.
 */
export function canRecordExpenseAsPayer(
  paidBy: ExpensePayer,
  currentMemberId: string,
  group: Pick<Group, 'poolHolderMemberId'>,
): boolean {
  if (paidBy.kind === 'member') {
    return paidBy.memberId === currentMemberId;
  }
  return group.poolHolderMemberId === currentMemberId;
}

/**
 * A user may only record a pool top-up in their own name.
 */
export function canRecordPoolTopUp(
  memberId: string,
  currentMemberId: string,
): boolean {
  return memberId === currentMemberId;
}

/**
 * Only the pool holder may record a pool refund back to a member.
 */
export function canRecordPoolRefund(
  currentMemberId: string,
  group: Pick<Group, 'poolHolderMemberId'>,
): boolean {
  return group.poolHolderMemberId === currentMemberId;
}

/**
 * Only the person who is supposed to receive the money (toMemberId === currentMemberId
 * and receiverBalanceFils > 0) has permission to mark a payment as paid.
 */
export function canMarkSettlementPaid(
  transfer: Pick<SettleUpTransfer, 'toMemberId'>,
  currentMemberId: string,
  receiverBalanceFils: number,
): boolean {
  return transfer.toMemberId === currentMemberId && receiverBalanceFils > 0;
}

/**
 * Only the receiver of a pending settlement may confirm or reject it.
 */
export function canConfirmSettlement(
  settlement: Pick<SettlementEntry, 'toMemberId' | 'status'>,
  currentMemberId: string,
): boolean {
  return (
    settlement.status === 'pending' &&
    settlement.toMemberId === currentMemberId
  );
}
