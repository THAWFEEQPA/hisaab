import {
  Check,
  CheckCircle2,
  Clock,
  MessageCircle,
  X,
} from 'lucide-react';
import { MemberAvatar } from './MemberAvatar';
import { getTodayDubai } from '../lib/dubaiDate';
import { formatAed } from '../lib/money';
import { useHisaab } from '../store/HisaabContext';
import type { SettleUpTransfer } from '../types/hisaab';

interface BalancesScreenProps {
  onNotify: (message: string) => void;
}

function buildWhatsAppReminderUrl(
  payerName: string,
  payerPhone: string | undefined,
  receiverName: string,
  amountFils: number,
  groupName: string,
  fromPoolCash: boolean,
  style: 'polite' | 'short',
): string {
  const amountText = formatAed(amountFils);
  const message =
    style === 'short'
      ? fromPoolCash
        ? `Hisaab (${groupName}): ${amountText} pool cash to ${receiverName}.`
        : `Hisaab (${groupName}): ${amountText} to ${receiverName}.`
      : fromPoolCash
        ? `Hi ${payerName}, friendly Hisaab reminder for ${groupName}: please hand over ${amountText} from pool cash to ${receiverName}. Thanks!`
        : `Hi ${payerName}, friendly Hisaab reminder for ${groupName}: ${amountText} to ${receiverName} to settle up. Thanks!`;

  const digits = payerPhone ? payerPhone.replace(/[^\d]/g, '') : '';
  const base = digits ? `https://wa.me/${digits}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(message)}`;
}

export function BalancesScreen({ onNotify }: BalancesScreenProps) {
  const {
    group,
    members,
    currentMember,
    ledger,
    preferences,
    addEntry,
    confirmSettlement,
    rejectSettlement,
    getMemberName,
  } = useHisaab();

  const poolHolderName = getMemberName(group.poolHolderMemberId);

  const sortedBalances = [...ledger.memberBalances].sort(
    (a, b) =>
      b.balanceFils - a.balanceFils ||
      a.displayName.localeCompare(b.displayName),
  );

  const isTransferAlreadyPending = (transfer: SettleUpTransfer) =>
    ledger.pendingSettlements.some(
      (s) =>
        s.fromMemberId === transfer.fromMemberId &&
        s.toMemberId === transfer.toMemberId &&
        s.amountFils === transfer.amountFils,
    );

  const handleMarkAsPaid = (transfer: SettleUpTransfer) => {
    try {
      addEntry({
        type: 'settlement',
        amountFils: transfer.amountFils,
        fromMemberId: transfer.fromMemberId,
        toMemberId: transfer.toMemberId,
        entryDate: getTodayDubai(),
        note: transfer.fromPoolCash
          ? 'Pool cash handover via Settle Up'
          : 'Recorded via Settle Up',
      });

      const payerName = getMemberName(transfer.fromMemberId);
      onNotify(
        `Marked ${formatAed(transfer.amountFils)} received from ${payerName}`,
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not mark payment as paid',
      );
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Shared Pool Cash Hero Card */}
      <article
        aria-label="Shared pool cash"
        className="stitch-hero-card flex flex-col gap-3 rounded-2xl p-5 shadow-sm"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[14px] font-medium text-white/90">
            Shared Pool Cash
          </span>
          <span className="rounded-full bg-black/20 px-3 py-1 text-[13px] font-semibold text-white">
            Held by {poolHolderName}
          </span>
        </div>

        <p
          id="balances-pool-cash"
          className="text-[32px] leading-tight font-bold tracking-tight text-white tabular-nums-strict"
        >
          {formatAed(ledger.poolCashFils, { alwaysShowFils: true })}
        </p>

        <p className="border-t border-white/20 pt-2.5 text-[13px] leading-relaxed text-white/90">
          Sum of member balances equals{' '}
          <strong className="font-semibold text-white tabular-nums-strict">
            {formatAed(ledger.totalBalancesFils, { alwaysShowFils: true })}
          </strong>
          . Unspent pool cash is included in Settle Up below.
        </p>
      </article>

      {/* Pending Settlement Confirmations */}
      {ledger.pendingSettlements.length > 0 && (
        <section
          aria-label="Pending settlement confirmations"
          className="flex flex-col gap-2.5"
        >
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[var(--color-warn)]" />
            <h2 className="text-[16px] font-bold text-[var(--color-ink)]">
              Awaiting Confirmation ({ledger.pendingSettlements.length})
            </h2>
          </div>

          {ledger.pendingSettlements.map((settlement) => {
            const fromName = getMemberName(settlement.fromMemberId);
            const toName = getMemberName(settlement.toMemberId);
            const isReceiver = currentMember.id === settlement.toMemberId;

            return (
              <div
                key={settlement.id}
                className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[16px] font-bold text-[var(--color-ink)]">
                      {fromName} paid {toName}
                    </p>
                    <p className="text-[13px] text-[var(--color-ink-secondary)]">
                      Counts once {toName} confirms
                    </p>
                  </div>
                  <span className="shrink-0 text-[17px] font-bold text-[var(--color-ink)] tabular-nums-strict">
                    {formatAed(settlement.amountFils, { alwaysShowFils: true })}
                  </span>
                </div>

                {isReceiver ? (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      id={`confirm-settlement-${settlement.id}`}
                      type="button"
                      onClick={() => {
                        confirmSettlement(settlement.id);
                        onNotify(
                          `Confirmed ${formatAed(settlement.amountFils)} from ${fromName}`,
                        );
                      }}
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[var(--color-teal-primary)] px-4 text-[14px] font-semibold text-white"
                    >
                      <Check className="h-4 w-4" />
                      Confirm received
                    </button>
                    <button
                      id={`reject-settlement-${settlement.id}`}
                      type="button"
                      onClick={() => {
                        rejectSettlement(settlement.id);
                        onNotify(`Rejected settlement from ${fromName}`);
                      }}
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[var(--color-owe-soft)] px-4 text-[14px] font-semibold text-[var(--color-owe)]"
                    >
                      <X className="h-4 w-4" />
                      Not received
                    </button>
                  </div>
                ) : (
                  <p className="mt-3 rounded-xl bg-[var(--color-warn-soft)] px-3 py-2 text-xs font-medium text-[var(--color-warn)]">
                    Waiting for {toName} to confirm receipt.
                  </p>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* Settle Up Plan */}
      <section aria-label="Settle up plan" className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-bold text-[var(--color-ink)]">
            Settle Up ({ledger.settleUpTransfers.length}{' '}
            {ledger.settleUpTransfers.length === 1 ? 'payment' : 'payments'})
          </h2>
          <span className="text-[13px] font-medium text-[var(--color-ink-secondary)]">
            Fewest steps
          </span>
        </div>

        {ledger.settleUpTransfers.length === 0 ? (
          <div className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-receive-soft)] text-[var(--color-receive)]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h3 className="mt-3 text-base font-bold text-[var(--color-ink)]">
              Everyone is settled up
            </h3>
            <p className="mt-1 text-sm text-[var(--color-ink-secondary)]">
              All member balances and shared pool cash are at AED 0.00.
            </p>
          </div>
        ) : (
          <ul id="settle-up-list" className="flex flex-col gap-3">
            {ledger.settleUpTransfers.map((transfer, idx) => {
              const fromMember = members.find(
                (m) => m.id === transfer.fromMemberId,
              );
              const fromName = getMemberName(transfer.fromMemberId);
              const toName =
                transfer.toMemberId === currentMember.id
                  ? 'You'
                  : getMemberName(transfer.toMemberId);
              const alreadyPending = isTransferAlreadyPending(transfer);
              const waHref = buildWhatsAppReminderUrl(
                fromName,
                fromMember?.phone,
                getMemberName(transfer.toMemberId),
                transfer.amountFils,
                group.name,
                transfer.fromPoolCash,
                preferences.whatsAppStyle,
              );

              return (
                <li
                  key={`${transfer.fromMemberId}-${transfer.toMemberId}-${transfer.amountFils}`}
                  className={`rounded-2xl p-4 ${
                    idx === 0
                      ? 'stitch-elevated-card'
                      : 'border border-[var(--color-border-subtle)] bg-[var(--color-surface)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <MemberAvatar
                        member={fromMember}
                        name={fromName}
                        size="md"
                        variant="soft"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[16px] font-bold text-[var(--color-ink)]">
                          {fromName} pays {toName}
                        </p>
                        <p className="truncate text-[13px] text-[var(--color-ink-secondary)]">
                          {transfer.fromPoolCash
                            ? 'From shared pool cash'
                            : `Counts once ${toName.toLowerCase()} confirm${toName === 'You' ? '' : 's'}`}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 text-[16px] font-bold text-[var(--color-teal-primary)] tabular-nums-strict">
                      {formatAed(transfer.amountFils, { alwaysShowFils: true })}
                    </span>
                  </div>

                  {(() => {
                    const receiverBalance =
                      ledger.memberBalances.find(
                        (m) => m.memberId === transfer.toMemberId,
                      )?.balanceFils ?? 0;
                    const canMarkReceived =
                      transfer.toMemberId === currentMember.id &&
                      receiverBalance > 0;
                    const receiverLabel = getMemberName(transfer.toMemberId);

                    return canMarkReceived ? (
                      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={alreadyPending}
                          onClick={() => handleMarkAsPaid(transfer)}
                          className="glow-pill-primary flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-3 text-[14px] font-semibold text-white transition-opacity disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Mark as paid
                        </button>

                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[var(--color-teal-soft)] px-3 text-[14px] font-semibold text-[var(--color-on-teal-soft)] hover:opacity-90"
                        >
                          <MessageCircle className="h-4 w-4" />
                          WhatsApp
                        </a>
                      </div>
                    ) : (
                      <div className="mt-3.5 space-y-2">
                        <p className="text-center text-[12px] font-medium text-[var(--color-ink-secondary)]">
                          Only {receiverLabel} can mark this as paid once received
                        </p>
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-[var(--color-teal-soft)] px-4 text-[14px] font-semibold text-[var(--color-on-teal-soft)] hover:opacity-90"
                        >
                          <MessageCircle className="h-4 w-4" />
                          WhatsApp {fromName}
                        </a>
                      </div>
                    );
                  })()}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Member Breakdown */}
      <section aria-label="Member breakdown" className="flex flex-col gap-3">
        <h2 className="text-[17px] font-bold text-[var(--color-ink)]">
          Member Breakdown
        </h2>

        <ul className="flex flex-col gap-3">
          {sortedBalances.map((row) => {
            const member = members.find((m) => m.id === row.memberId);
            const totalContributedFils =
              row.paidFromPocketFils + row.poolTopUpsFils;
            const isReceive = row.balanceFils > 0;
            const isOwe = row.balanceFils < 0;
            const isPoolHolder = group.poolHolderMemberId === row.memberId;

            const roleSubtitle = isPoolHolder
              ? `Pool holder · ${formatAed(ledger.poolCashFils, { alwaysShowFils: true })}`
              : member?.role === 'admin'
                ? 'Group Admin'
                : 'Member';

            return (
              <li
                key={row.memberId}
                className="glossy-orange-box rounded-2xl p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <MemberAvatar
                      member={member}
                      name={row.displayName}
                      size="md"
                      variant={
                        row.memberId === currentMember.id ? 'primary' : 'soft'
                      }
                    />
                    <div className="min-w-0">
                      <p className="truncate text-[16px] font-bold text-[var(--color-ink)]">
                        {row.displayName}
                        {row.memberId === currentMember.id ? ' (You)' : ''}
                      </p>
                      <p className="truncate text-[13px] text-[var(--color-ink-secondary)]">
                        {roleSubtitle}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-[13px] font-bold tabular-nums-strict ${
                      isReceive
                        ? 'bg-[var(--color-receive-soft)] text-[var(--color-receive)]'
                        : isOwe
                          ? 'bg-[var(--color-owe-soft)] text-[var(--color-owe)]'
                          : 'bg-[var(--color-surface-muted)] text-[var(--color-ink-secondary)]'
                    }`}
                  >
                    {isReceive
                      ? `Gets ${formatAed(row.balanceFils, { alwaysShowFils: true })}`
                      : isOwe
                        ? `Owes ${formatAed(Math.abs(row.balanceFils), { alwaysShowFils: true })}`
                        : 'Settled'}
                  </span>
                </div>

                <div className="mt-3.5 grid grid-cols-3 gap-2 border-t border-[var(--color-border-subtle)] pt-3 text-[13px]">
                  <div>
                    <p className="text-[var(--color-ink-secondary)]">Paid</p>
                    <p className="font-bold text-[var(--color-ink)] tabular-nums-strict">
                      {formatAed(totalContributedFils, { alwaysShowFils: true })}
                    </p>
                  </div>
                  <div>
                    <p className="text-[var(--color-ink-secondary)]">Share</p>
                    <p className="font-bold text-[var(--color-ink)] tabular-nums-strict">
                      {formatAed(row.expenseShareFils, { alwaysShowFils: true })}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[var(--color-ink-secondary)]">Balance</p>
                    <p
                      className={`font-bold tabular-nums-strict ${
                        isReceive
                          ? 'text-[var(--color-receive)]'
                          : isOwe
                            ? 'text-[var(--color-owe)]'
                            : 'text-[var(--color-ink)]'
                      }`}
                    >
                      {formatAed(row.balanceFils, {
                        alwaysShowFils: true,
                        showSign: true,
                      })}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
