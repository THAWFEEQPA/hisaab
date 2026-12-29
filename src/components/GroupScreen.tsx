import { useRef, useState, type ChangeEvent } from 'react';
import {
  Bell,
  Camera,
  Copy,
  Lock,
  Mail,
  MessageCircle,
  RotateCcw,
  Trash2,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { MemberAvatar, processAvatarFile } from './MemberAvatar';
import { canMemberLeave } from '../lib/ledger';
import { formatAed, parseAedToFils } from '../lib/money';
import { supabase } from '../lib/supabase';
import { useHisaab } from '../store/HisaabContext';

interface GroupScreenProps {
  onNotify: (message: string) => void;
  onNavigateBalances?: () => void;
}

export function GroupScreen({
  onNotify,
  onNavigateBalances,
}: GroupScreenProps) {
  const {
    group,
    activeMembers,
    currentMember,
    setCurrentMemberId,
    ledger,
    weeklySpend,
    isSupabaseMode,
    updateGroupSettings,
    addMember,
    updateMemberAvatar,
    leaveGroup,
    resetDemoData,
  } = useHisaab();

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const isAdmin = currentMember.id === group.adminMemberId;

  const handleAvatarChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await processAvatarFile(file);
      updateMemberAvatar(currentMember.id, dataUrl);
      onNotify('Profile picture updated');
    } catch {
      onNotify('Could not load that image — try a JPG or PNG');
    } finally {
      e.target.value = '';
    }
  };

  const [budgetInput, setBudgetInput] = useState(() =>
    group.weeklyBudgetFils !== null
      ? String(Math.floor(group.weeklyBudgetFils / 100))
      : '',
  );
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberPhone, setNewMemberPhone] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [authStatus, setAuthStatus] = useState<string | null>(null);

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?invite=${group.inviteCode}`
      : `https://hisaab.app/?invite=${group.inviteCode}`;

  const whatsAppInviteHref = `https://wa.me/?text=${encodeURIComponent(
    `Join our Hisaab group "${group.name}" to track shared UAE expenses in AED: ${inviteUrl}`,
  )}`;

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      onNotify('Invite link copied');
    } catch {
      onNotify(`Invite code: ${group.inviteCode}`);
    }
  };

  const handleSaveBudget = () => {
    const trimmed = budgetInput.trim();
    if (!trimmed) {
      updateGroupSettings({ weeklyBudgetFils: null });
      onNotify('Weekly budget alert cleared');
      return;
    }
    const parsed = parseAedToFils(trimmed);
    if (parsed === null || parsed <= 0) {
      onNotify('Enter a valid AED amount for the weekly budget');
      return;
    }
    updateGroupSettings({ weeklyBudgetFils: parsed });
    onNotify(`Weekly budget set to ${formatAed(parsed)}`);
  };

  const handleAddMember = () => {
    if (!newMemberName.trim()) return;
    addMember(newMemberName, newMemberPhone);
    onNotify(`Added ${newMemberName.trim()} to ${group.name}`);
    setNewMemberName('');
    setNewMemberPhone('');
  };

  const myBalance =
    ledger.memberBalances.find((b) => b.memberId === currentMember.id)
      ?.balanceFils ?? 0;
  const myLeaveCheck = canMemberLeave(currentMember.id, ledger, group);

  const handleLeaveGroup = () => {
    const res = leaveGroup(currentMember.id);
    if (!res.ok) {
      onNotify(res.reason ?? 'Cannot leave group right now.');
      return;
    }
    onNotify(`${currentMember.displayName} left ${group.name}`);
  };

  const handleGoogleSignIn = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) setAuthStatus(error.message);
  };

  const handleEmailLinkSignIn = async () => {
    if (!supabase || !emailInput.trim()) return;
    const { error } = await supabase.auth.signInWithOtp({
      email: emailInput.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) {
      setAuthStatus(error.message);
    } else {
      setAuthStatus('Magic sign-in link sent to your email.');
    }
  };

  const isOverBudget =
    group.weeklyBudgetFils !== null &&
    weeklySpend.totalSpendFils > group.weeklyBudgetFils;

  return (
    <div className="flex flex-col gap-5">
      {/* Live Group Sync Emerald Hero Card */}
      <article
        aria-label="Live group sync and invite"
        className="stitch-hero-card flex flex-col gap-3 rounded-2xl p-5 shadow-sm"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[14px] font-medium text-white/90">
            Live Group Sync
          </span>
          <span className="rounded-full bg-black/20 px-3 py-1 text-[12px] font-semibold text-white">
            {activeMembers.length} Members
          </span>
        </div>

        <h2 className="text-[24px] leading-tight font-bold text-white">
          {group.name}
        </h2>

        <p className="text-[13px] leading-relaxed text-white/90">
          Currency: AED · Timezone: Asia/Dubai · Weeks: Mon – Sun
        </p>

        <div className="mt-1 grid grid-cols-2 gap-2.5">
          <a
            id="group-invite-whatsapp"
            href={whatsAppInviteHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[46px] items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-white px-4 text-[14px] font-bold text-[#065F46] hover:bg-white/95"
          >
            <MessageCircle className="h-4 w-4 shrink-0" />
            WhatsApp
          </a>
          <button
            id="group-copy-invite"
            type="button"
            onClick={handleCopyInvite}
            className="flex min-h-[46px] items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-black/20 px-4 text-[14px] font-bold text-white hover:bg-black/30"
          >
            <Copy className="h-4 w-4 shrink-0" />
            Copy link
          </button>
        </div>
      </article>

      {/* Your Profile Photo Card */}
      <section
        aria-label="Your profile picture"
        className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <MemberAvatar
              member={currentMember}
              size="lg"
              variant="primary"
            />
            <div className="min-w-0">
              <p className="truncate text-[16px] font-bold text-[var(--color-ink)]">
                {currentMember.displayName}
              </p>
              <p className="text-[13px] text-[var(--color-ink-secondary)]">
                {currentMember.avatarUrl
                  ? 'Custom profile photo'
                  : 'Using initials avatar'}
              </p>
            </div>
          </div>

          <input
            ref={avatarInputRef}
            id="profile-photo-input"
            type="file"
            accept="image/*"
            onChange={handleAvatarChange}
            className="sr-only"
          />

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              id="upload-profile-photo"
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--color-teal-soft)] px-3.5 text-[13px] font-bold text-[var(--color-on-teal-soft)] hover:opacity-90"
            >
              <Camera className="h-4 w-4" />
              {currentMember.avatarUrl ? 'Change' : 'Upload photo'}
            </button>
            {currentMember.avatarUrl && (
              <button
                id="remove-profile-photo"
                type="button"
                aria-label="Remove profile photo and use initials"
                onClick={() => {
                  updateMemberAvatar(currentMember.id, undefined);
                  onNotify('Switched back to initials avatar');
                }}
                className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] text-[var(--color-owe)] hover:bg-[var(--color-owe-soft)]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Members Card */}
      <section aria-label="Group members" className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-bold text-[var(--color-ink)]">
            Members
          </h2>
          <span className="text-[13px] text-[var(--color-ink-secondary)]">
            1 group admin
          </span>
        </div>

        <ul className="divide-y divide-[var(--color-border-subtle)] overflow-hidden rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)]">
          {activeMembers.map((m) => {
            const bal =
              ledger.memberBalances.find((b) => b.memberId === m.id)
                ?.balanceFils ?? 0;
            const isMe = m.id === currentMember.id;
            const isPoolHolder = group.poolHolderMemberId === m.id;
            const subtitle =
              m.role === 'admin'
                ? 'Group Admin · Google'
                : isPoolHolder
                  ? `Pool Holder · ${formatAed(ledger.poolCashFils, { alwaysShowFils: true })}`
                  : 'Member';

            return (
              <li
                key={m.id}
                className="flex items-center justify-between gap-3 px-4 py-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <MemberAvatar
                    member={m}
                    size="md"
                    variant={isMe ? 'primary' : 'soft'}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-[16px] font-bold text-[var(--color-ink)]">
                      {m.displayName}
                      {isMe ? ' (You)' : ''}
                    </p>
                    <p className="truncate text-[13px] text-[var(--color-ink-secondary)]">
                      {subtitle}
                    </p>
                  </div>
                </div>

                <span
                  className={`shrink-0 rounded-full px-3 py-1 text-[13px] font-bold tabular-nums-strict ${
                    bal > 0
                      ? 'bg-[var(--color-receive-soft)] text-[var(--color-receive)]'
                      : bal < 0
                        ? 'bg-[var(--color-owe-soft)] text-[var(--color-owe)]'
                        : 'bg-[var(--color-surface-muted)] text-[var(--color-ink-secondary)]'
                  }`}
                >
                  {formatAed(bal, { alwaysShowFils: true, showSign: bal !== 0 })}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Leave Group Card (Zero-Balance Rule) */}
      <section
        aria-label="Leave group"
        className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4"
      >
        <div className="flex items-start gap-3">
          <span className="inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[var(--color-owe-soft)] text-[var(--color-owe)]">
            <Lock className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[16px] font-bold text-[var(--color-ink)]">
              Leave Group
            </h2>
            <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--color-ink-secondary)]">
              Members can leave only when their balance is AED 0.00. Your balance
              is currently{' '}
              <strong className="font-semibold text-[var(--color-ink)] tabular-nums-strict">
                {formatAed(myBalance, {
                  alwaysShowFils: true,
                  showSign: myBalance !== 0,
                })}
              </strong>
              .
            </p>
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onNavigateBalances}
            className="flex min-h-[44px] items-center justify-center rounded-full bg-[var(--color-teal-primary)] px-3 text-[14px] font-semibold text-white hover:bg-[var(--color-teal-primary-hover)]"
          >
            Settle up first
          </button>
          <button
            id="group-leave-button"
            type="button"
            disabled={!myLeaveCheck.allowed}
            onClick={handleLeaveGroup}
            className="flex min-h-[44px] items-center justify-center rounded-full bg-[var(--color-surface-muted)] px-3 text-[14px] font-semibold text-[var(--color-ink-secondary)] disabled:opacity-60"
          >
            Leave group
          </button>
        </div>
      </section>

      {/* Pool Holder & Weekly Budget Card */}
      <section
        aria-label="Pool holder and budget"
        className="space-y-4 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4"
      >
        <div>
          <label
            htmlFor="group-pool-holder"
            className="flex items-center gap-1.5 text-[15px] font-bold text-[var(--color-ink)]"
          >
            <Wallet className="h-4 w-4 text-[var(--color-teal-primary)]" />
            Pool Holder
          </label>
          <p className="mt-0.5 text-[13px] text-[var(--color-ink-secondary)]">
            Holds shared pool cash ({formatAed(ledger.poolCashFils, { alwaysShowFils: true })})
          </p>
          <select
            id="group-pool-holder"
            value={group.poolHolderMemberId}
            disabled={!isAdmin}
            onChange={(e) => {
              updateGroupSettings({ poolHolderMemberId: e.target.value });
              onNotify('Updated pool holder');
            }}
            className="mt-2 min-h-[44px] w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3 text-[15px] font-semibold text-[var(--color-ink)] disabled:opacity-60"
          >
            {activeMembers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.displayName}
              </option>
            ))}
          </select>
        </div>

        <div className="border-t border-[var(--color-border-subtle)] pt-4">
          <label
            htmlFor="group-weekly-budget"
            className="flex items-center gap-1.5 text-[15px] font-bold text-[var(--color-ink)]"
          >
            <Bell className="h-4 w-4 text-[var(--color-teal-primary)]" />
            Weekly Budget Alert (AED)
          </label>
          <p className="mt-0.5 text-[13px] text-[var(--color-ink-secondary)]">
            This week: {formatAed(weeklySpend.totalSpendFils)}
            {isOverBudget ? ' · Over budget!' : ''}
          </p>
          <div className="mt-2 flex gap-2">
            <input
              id="group-weekly-budget"
              type="text"
              inputMode="decimal"
              value={budgetInput}
              onChange={(e) => setBudgetInput(e.target.value)}
              placeholder="e.g. 600"
              className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3.5 text-[15px] font-semibold text-[var(--color-ink)] tabular-nums-strict"
            />
            <button
              id="group-save-budget"
              type="button"
              onClick={handleSaveBudget}
              className="min-h-[44px] shrink-0 rounded-full bg-[var(--color-teal-primary)] px-5 text-[14px] font-semibold text-white hover:bg-[var(--color-teal-primary-hover)]"
            >
              Save
            </button>
          </div>
        </div>
      </section>

      {/* Add Member */}
      <section className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4">
        <p className="flex items-center gap-1.5 text-[15px] font-bold text-[var(--color-ink)]">
          <UserPlus className="h-4 w-4 text-[var(--color-teal-primary)]" />
          Add Member
        </p>
        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            id="group-new-member-name"
            type="text"
            value={newMemberName}
            onChange={(e) => setNewMemberName(e.target.value)}
            placeholder="Friend's name"
            className="min-h-[44px] rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3 text-[15px] text-[var(--color-ink)]"
          />
          <input
            id="group-new-member-phone"
            type="tel"
            value={newMemberPhone}
            onChange={(e) => setNewMemberPhone(e.target.value)}
            placeholder="+971 50 xxx xxxx"
            className="min-h-[44px] rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3 text-[15px] text-[var(--color-ink)]"
          />
        </div>
        <button
          id="group-add-member-button"
          type="button"
          disabled={!newMemberName.trim()}
          onClick={handleAddMember}
          className="mt-2.5 flex min-h-[44px] w-full items-center justify-center rounded-full bg-[var(--color-teal-primary)] text-[14px] font-semibold text-white disabled:opacity-40"
        >
          Add to group
        </button>
      </section>

      {/* Sign in & Sync */}
      <section
        aria-label="Account and sync"
        className="space-y-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4"
      >
        <h2 className="text-[16px] font-bold text-[var(--color-ink)]">
          Sign in &amp; Sync
        </h2>

        {isSupabaseMode ? (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="flex min-h-[46px] w-full items-center justify-center rounded-full bg-[var(--color-teal-primary)] text-[14px] font-semibold text-white"
            >
              Sign in with Google
            </button>
            <div className="flex gap-2">
              <input
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="you@example.com"
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3 text-[15px] text-[var(--color-ink)]"
              />
              <button
                type="button"
                onClick={handleEmailLinkSignIn}
                className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-4 text-[14px] font-semibold text-[var(--color-ink)]"
              >
                <Mail className="h-4 w-4" />
                Email link
              </button>
            </div>
            {authStatus && (
              <p className="text-xs text-[var(--color-ink-secondary)]">
                {authStatus}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <label className="block">
              <span className="text-xs font-semibold text-[var(--color-ink-secondary)]">
                Demo view as member
              </span>
              <select
                id="member-switcher"
                value={currentMember.id}
                onChange={(e) => {
                  setCurrentMemberId(e.target.value);
                  onNotify('Switched active member view');
                }}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3 text-[15px] font-semibold text-[var(--color-ink)]"
              >
                {activeMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-[13px] text-[var(--color-ink-secondary)]">
              Running in offline-ready local mode. Set{' '}
              <code className="rounded bg-[var(--color-surface-muted)] px-1 py-0.5 text-xs">
                VITE_SUPABASE_URL
              </code>{' '}
              and{' '}
              <code className="rounded bg-[var(--color-surface-muted)] px-1 py-0.5 text-xs">
                VITE_SUPABASE_ANON_KEY
              </code>{' '}
              to enable Google/email sign-in and live Supabase realtime sync.
            </p>
            <button
              id="group-reset-demo"
              type="button"
              onClick={() => {
                resetDemoData();
                onNotify('Demo data reset to acceptance test state');
              }}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] text-[14px] font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
            >
              <RotateCcw className="h-4 w-4 text-[var(--color-teal-primary)]" />
              Reset demo data
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
