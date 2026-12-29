import type { ExpenseSplit, Fils } from '../types/hisaab';
import { assertFils } from './money';

/**
 * Splits totalFils equally across the given memberIds.
 * Leftover fils are distributed one at a time in member order
 * so splits ALWAYS sum exactly to totalFils.
 */
export function splitEqual(totalFils: Fils, memberIds: string[]): ExpenseSplit[] {
  assertFils(totalFils, 'totalFils');
  if (totalFils <= 0) {
    throw new Error('totalFils must be greater than 0');
  }
  const uniqueIds = Array.from(new Set(memberIds));
  if (uniqueIds.length === 0) {
    throw new Error('At least one member is required for a split');
  }

  const count = uniqueIds.length;
  const base = Math.floor(totalFils / count);
  const remainder = totalFils % count;

  return uniqueIds.map((memberId, index) => ({
    memberId,
    amountFils: base + (index < remainder ? 1 : 0),
  }));
}

/**
 * Validates and normalizes an exact-amount split.
 * Throws if any amount is negative/non-integer or if amounts do not sum to totalFils.
 */
export function splitExact(
  totalFils: Fils,
  allocations: Array<{ memberId: string; amountFils: Fils }>,
): ExpenseSplit[] {
  assertFils(totalFils, 'totalFils');
  if (totalFils <= 0) {
    throw new Error('totalFils must be greater than 0');
  }
  if (allocations.length === 0) {
    throw new Error('At least one member is required for a split');
  }

  const seen = new Set<string>();
  let sum = 0;

  const result: ExpenseSplit[] = allocations.map(({ memberId, amountFils }) => {
    if (seen.has(memberId)) {
      throw new Error(`Duplicate memberId in exact split: ${memberId}`);
    }
    seen.add(memberId);
    assertFils(amountFils, `amountFils for ${memberId}`);
    if (amountFils < 0) {
      throw new Error(`Exact split for ${memberId} cannot be negative`);
    }
    sum += amountFils;
    return { memberId, amountFils };
  });

  if (sum !== totalFils) {
    throw new Error(
      `Exact split total (${sum} fils) does not match expense amount (${totalFils} fils)`,
    );
  }

  return result;
}

/**
 * Splits totalFils proportionally by integer share weights using BigInt integer arithmetic
 * and the Largest Remainder Method (distributing leftover fils one at a time).
 * Zero floating-point math; splits ALWAYS sum exactly to totalFils.
 */
export function splitByShares(
  totalFils: Fils,
  shares: Array<{ memberId: string; shareWeight: number }>,
): ExpenseSplit[] {
  assertFils(totalFils, 'totalFils');
  if (totalFils <= 0) {
    throw new Error('totalFils must be greater than 0');
  }
  if (shares.length === 0) {
    throw new Error('At least one member is required for a split');
  }

  const seen = new Set<string>();
  let totalWeight = 0n;

  const normalized = shares.map((item, index) => {
    if (seen.has(item.memberId)) {
      throw new Error(`Duplicate memberId in share split: ${item.memberId}`);
    }
    seen.add(item.memberId);
    if (!Number.isSafeInteger(item.shareWeight) || item.shareWeight <= 0) {
      throw new Error(
        `shareWeight for ${item.memberId} must be a positive integer`,
      );
    }
    const weightBig = BigInt(item.shareWeight);
    totalWeight += weightBig;
    return {
      memberId: item.memberId,
      shareWeight: item.shareWeight,
      weightBig,
      index,
    };
  });

  const totalBig = BigInt(totalFils);
  let distributed = 0;

  const preliminary = normalized.map((item) => {
    const numerator = totalBig * item.weightBig;
    const base = Number(numerator / totalWeight);
    const remainder = numerator % totalWeight;
    distributed += base;
    return {
      ...item,
      amountFils: base,
      remainder,
    };
  });

  const leftover = totalFils - distributed;

  // Sort by largest remainder descending, deterministic tie-break by original index
  const orderForLeftover = [...preliminary].sort((a, b) => {
    if (a.remainder !== b.remainder) {
      return b.remainder > a.remainder ? 1 : -1;
    }
    return a.index - b.index;
  });

  for (let i = 0; i < leftover; i += 1) {
    orderForLeftover[i].amountFils += 1;
  }

  return preliminary.map(({ memberId, amountFils, shareWeight }) => ({
    memberId,
    amountFils,
    shareWeight,
  }));
}
