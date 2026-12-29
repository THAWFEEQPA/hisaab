import type {
  ExpensePayer,
  Group,
  MoneyEntry,
  SettleUpTransfer,
  SettlementEntry,
} from '../types/hisaab';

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
