import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Bell,
  Camera,
  Check,
  Copy,
  Crown,
  Download,
  Lock,
  LogOut,
  MessageCircle,
  Monitor,
  Moon,
  Pencil,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldCheck,
  Sun,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { MemberAvatar, processAvatarFile } from './MemberAvatar';
import { canMemberLeave } from '../lib/ledger';
import { formatAed, parseAedToFils } from '../lib/money';
import {
  MAX_CO_ADMINS,
  canEditMemberName,
  canRemoveMember,
  canToggleCoAdmin,
  isGroupAdmin,
  isPrimaryAdmin,
} from '../lib/permissions';
import { generateExpensesCsv } from '../lib/reports';
import { useHisaab } from '../store/HisaabContext';
import type { ExpenseEntry, ThemeMode } from '../types/hisaab';

interface SettingsScreenProps {
  onNotify: (message: string) => void;
  onNavigateBalances?: () => void;
}

type SettingsSection = 'all' | 'profile' | 'members' | 'group' | 'app';

const ALERT_THRESHOLDS = [70, 80, 90, 100];

export function SettingsScreen({
  onNotify,
  onNavigateBalances,
}: SettingsScreenProps) {
  const {
    group,
    members,
    activeMembers,
    activeEntries,
    currentMember,
    setCurrentMemberId,
    ledger,
    weeklySpend,
    preferences,
    updatePreferences,
    isSupabaseMode,
    signOut,
    updateGroupSettings,
    regenerateInviteCode,
    addMember,
    updateMemberProfile,
    toggleCoAdmin,
    removeMember,
    updateMemberAvatar,
    leaveGroup,
    getMemberName,
    resetDemoData,
  } = useHisaab();

  const [section, setSection] = useState<SettingsSection>('all');
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const isAdmin = isGroupAdmin(currentMember.id, group);
  const coAdmins = group.coAdminMemberIds ?? [];

  // Own profile edit state
  const [myNameInput, setMyNameInput] = useState(currentMember.displayName);
  const [myPhoneInput, setMyPhoneInput] = useState(currentMember.phone ?? '');

  useEffect(() => {
    setMyNameInput(currentMember.displayName);
    setMyPhoneInput(currentMember.phone ?? '');
  }, [currentMember.id, currentMember.displayName, currentMember.phone]);

  // Inline member name editing
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editingNameValue, setEditingNameValue] = useState('');
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  // Add member form
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberPhone, setNewMemberPhone] = useState('');

  // Group controls state
  const [groupNameInput, setGroupNameInput] = useState(group.name);
  const [budgetInput, setBudgetInput] = useState(() =>
    group.weeklyBudgetFils !== null
      ? String(Math.floor(group.weeklyBudgetFils / 100))
      : '',
  );
  const [confirmRegenInvite, setConfirmRegenInvite] = useState(false);

  useEffect(() => {
    setGroupNameInput(group.name);
  }, [group.name]);

  useEffect(() => {
    setBudgetInput(
      group.weeklyBudgetFils !== null
        ? String(Math.floor(group.weeklyBudgetFils / 100))
        : '',
    );
  }, [group.weeklyBudgetFils]);

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?invite=${group.inviteCode}`
      : `https://hisaab.app/?invite=${group.inviteCode}`;

  const whatsAppInviteHref = `https://wa.me/?text=${encodeURIComponent(
    `Join our Hisaab group "${group.name}" to track shared UAE expenses in AED: ${inviteUrl}`,
  )}`;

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

  const handleSaveMyProfile = () => {
    const res = updateMemberProfile(currentMember.id, {
      displayName: myNameInput,
      phone: myPhoneInput,
    });
    if (!res.ok) {
      onNotify(res.reason ?? 'Could not save profile');
      return;
    }
    onNotify('Profile updated');
  };

  const handleStartInlineEdit = (memberId: string, currentName: string) => {
    setEditingMemberId(memberId);
    setEditingNameValue(currentName);
  };

  const handleSaveInlineEdit = (memberId: string) => {
    const res = updateMemberProfile(memberId, {
      displayName: editingNameValue,
    });
    if (!res.ok) {
      onNotify(res.reason ?? 'Could not rename member');
      return;
    }
    setEditingMemberId(null);
    onNotify('Name updated');
  };

  const handleToggleCoAdmin = (memberId: string, displayName: string) => {
    const res = toggleCoAdmin(memberId);
    if (!res.ok) {
      onNotify(res.reason ?? 'Could not update admin role');
      return;
    }
    onNotify(
      res.promoted
        ? `${displayName} is now a Co-Admin`
        : `${displayName} removed from Co-Admins`,
    );
  };

  const handleRemoveMember = (memberId: string, displayName: string) => {
    const res = removeMember(memberId);
    if (!res.ok) {
      onNotify(res.reason ?? 'Cannot remove member');
      setConfirmRemoveId(null);
      return;
    }
    setConfirmRemoveId(null);
    onNotify(`Removed ${displayName} from ${group.name}`);
  };

  const handleAddMember = () => {
    if (!newMemberName.trim()) return;
    addMember(newMemberName, newMemberPhone);
    onNotify(`Added ${newMemberName.trim()} to ${group.name}`);
    setNewMemberName('');
    setNewMemberPhone('');
  };

  const handleSaveGroupName = () => {
    const trimmed = groupNameInput.trim();
    if (!trimmed) {
      onNotify('Group name cannot be empty');
      return;
    }
    updateGroupSettings({ name: trimmed });
    onNotify(`Group renamed to "${trimmed}"`);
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

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      onNotify('Invite link copied');
    } catch {
      onNotify(`Invite code: ${group.inviteCode}`);
    }
  };

  const handleRegenerateInvite = () => {
    const nextCode = regenerateInviteCode();
    setConfirmRegenInvite(false);
    onNotify(`New invite code generated: ${nextCode}`);
  };

  const handleExportCsv = () => {
    const allExpenses = activeEntries.filter(
      (e): e is ExpenseEntry => e.type === 'expense',
    );
    const csv = generateExpensesCsv(allExpenses, getMemberName);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${group.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-hisaab-backup.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Exported ${allExpenses.length} expenses as CSV`);
  };

  const myBalance =
    ledger.memberBalances.find((b) => b.memberId === currentMember.id)
      ?.balanceFils ?? 0;
  const myLeaveCheck = canMemberLeave(currentMember.id, ledger, group);

  const handleLeaveGroup = () => {
    const res = leaveGroup(currentMember.id);
    if (!res.ok) {
      onNotify(res.reason ?? 'Cannot leave group');
      return;
    }
    onNotify(`${currentMember.displayName} left ${group.name}`);
  };

  const budgetPercent =
    group.weeklyBudgetFils && group.weeklyBudgetFils > 0
      ? Math.round((weeklySpend.totalSpendFils * 100) / group.weeklyBudgetFils)
      : null;

  const removedMembers = members.filter((m) => m.leftAt !== null);

  const showSection = (target: Exclude<SettingsSection, 'all'>) =>
    section === 'all' || section === target;

  const SECTION_PILLS: Array<{ id: SettingsSection; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'profile', label: 'Profile' },
    { id: 'members', label: 'Members' },
    { id: 'group', label: 'Group' },
    { id: 'app', label: 'Preferences' },
  ];

  const myRoleLabel = isPrimaryAdmin(currentMember.id, group)
    ? 'Primary Admin'
    : coAdmins.includes(currentMember.id)
      ? 'Co-Admin'
      : 'Member';

  return (
    <div className="flex flex-col gap-5">
      {/* Quick Section Filter Pills */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5"
      >
        {SECTION_PILLS.map((pill) => {
          const active = section === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSection(pill.id)}
              className={`min-h-[40px] shrink-0 rounded-full px-4 text-[13px] font-semibold transition-all ${
                active
                  ? 'bg-[var(--color-teal-primary)] text-white shadow-sm'
                  : 'border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-ink-secondary)] hover:text-[var(--color-ink)]'
              }`}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {/* 1. MY PROFILE & ACCOUNT */}
      {showSection('profile') && (
        <section
          aria-label="My Profile and Account"
          className="stitch-card rounded-2xl p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-bold text-[var(--color-ink)]">
                My Profile & Account
              </h2>
              <p className="text-[13px] text-[var(--color-ink-secondary)]">
                Everyone can edit their own display name, photo & WhatsApp
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--color-teal-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-teal-primary)]">
              {isPrimaryAdmin(currentMember.id, group) ? (
                <Crown className="h-3 w-3" />
              ) : isAdmin ? (
                <ShieldCheck className="h-3 w-3" />
              ) : null}
              {myRoleLabel}
            </span>
          </div>

          {/* Avatar Upload Row */}
          <div className="mt-4 flex items-center gap-3.5 rounded-xl bg-[var(--color-surface-muted)] p-3">
            <MemberAvatar
              member={currentMember}
              size="lg"
              variant="primary"
              className="ring-2 ring-[var(--color-surface)]"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-bold text-[var(--color-ink)]">
                {currentMember.displayName}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarChange}
                  className="hidden"
                  aria-label="Upload profile picture"
                />
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--color-teal-primary)] px-3 text-[13px] font-semibold text-white transition-colors hover:bg-[var(--color-teal-hover)]"
                >
                  <Camera className="h-3.5 w-3.5" />
                  {currentMember.avatarUrl ? 'Change photo' : 'Upload photo'}
                </button>
                {currentMember.avatarUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      updateMemberAvatar(currentMember.id, undefined);
                      onNotify('Profile picture removed');
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3 text-[13px] font-semibold text-[var(--color-ink-secondary)] hover:text-[var(--color-owe)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Own Name + UAE WhatsApp Form */}
          <div className="mt-3.5 flex flex-col gap-2.5">
            <div>
              <label
                htmlFor="settings-my-name"
                className="mb-1 block text-[12px] font-semibold text-[var(--color-ink-secondary)]"
              >
                Display Name
              </label>
              <input
                id="settings-my-name"
                type="text"
                value={myNameInput}
                onChange={(e) => setMyNameInput(e.target.value)}
                maxLength={60}
                placeholder="Your name"
                className="min-h-[44px] w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-3.5 text-[15px] font-medium text-[var(--color-ink)] outline-none focus:border-[var(--color-teal-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="settings-my-phone"
                className="mb-1 block text-[12px] font-semibold text-[var(--color-ink-secondary)]"
              >
                UAE WhatsApp Number
              </label>
              <input
                id="settings-my-phone"
                type="tel"
                value={myPhoneInput}
                onChange={(e) => setMyPhoneInput(e.target.value)}
                placeholder="+971 50 123 4567"
                className="min-h-[44px] w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-3.5 text-[15px] text-[var(--color-ink)] outline-none focus:border-[var(--color-teal-primary)]"
              />
            </div>

            <button
              id="settings-save-profile"
              type="button"
              onClick={handleSaveMyProfile}
              className="mt-1 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-teal-primary)] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[var(--color-teal-hover)]"
            >
              <Check className="h-4 w-4" />
              Save Profile
            </button>
          </div>

          {/* Demo User Switcher OR Live Sign Out */}
          {!isSupabaseMode ? (
            <div className="mt-4 border-t border-[var(--color-border-subtle)] pt-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-[var(--color-ink-secondary)]">
                  Preview as Member (Demo)
                </span>
                <span className="text-[12px] text-[var(--color-ink-secondary)]">
                  Test admin vs member roles
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {activeMembers.map((m) => {
                  const selected = m.id === currentMember.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setCurrentMemberId(m.id);
                        onNotify(`Switched view to ${m.displayName}`);
                      }}
                      className={`inline-flex min-h-[38px] items-center gap-2 rounded-full px-3 py-1 text-[13px] font-semibold transition-all ${
                        selected
                          ? 'bg-[var(--color-teal-primary)] text-white shadow-sm'
                          : 'border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] text-[var(--color-ink)]'
                      }`}
                    >
                      <MemberAvatar
                        member={m}
                        size="sm"
                        variant={selected ? 'primary' : 'soft'}
                      />
                      {m.displayName}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="mt-4 border-t border-[var(--color-border-subtle)] pt-3.5">
              <button
                type="button"
                onClick={() => {
                  void signOut();
                }}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-4 text-[14px] font-semibold text-[var(--color-owe)] hover:bg-[var(--color-owe-soft)]"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          )}
        </section>
      )}

      {/* 2. MEMBERS & ADMINS */}
      {showSection('members') && (
        <section
          aria-label="Members and Admins"
          className="stitch-card rounded-2xl p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-[16px] font-bold text-[var(--color-ink)]">
                <Users className="h-4 w-4 text-[var(--color-teal-primary)]" />
                Members & Admins
              </h2>
              <p className="text-[13px] text-[var(--color-ink-secondary)]">
                {activeMembers.length} active · Up to {MAX_CO_ADMINS} co-admins
              </p>
            </div>
            <span
              id="settings-coadmin-counter"
              className="rounded-full bg-[var(--color-teal-soft)] px-3 py-1 text-[12px] font-semibold text-[var(--color-teal-primary)] tabular-nums-strict"
            >
              {coAdmins.length} / {MAX_CO_ADMINS} co-admins
            </span>
          </div>

          <div className="mt-3.5 flex flex-col gap-2.5">
            {activeMembers.map((m) => {
              const bal =
                ledger.memberBalances.find((b) => b.memberId === m.id)
                  ?.balanceFils ?? 0;
              const isPrim = isPrimaryAdmin(m.id, group);
              const isCo = coAdmins.includes(m.id);
              const isHolder = m.id === group.poolHolderMemberId;
              const canEdit = canEditMemberName(currentMember.id, m.id, group);
              const coAdminCheck = canToggleCoAdmin(
                currentMember.id,
                m.id,
                group,
              );
              const removeCheck = canRemoveMember(
                currentMember.id,
                m.id,
                group,
                ledger,
              );
              const isEditingThis = editingMemberId === m.id;
              const isConfirmingRemove = confirmRemoveId === m.id;

              return (
                <div
                  key={m.id}
                  className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)]/60 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <MemberAvatar
                        member={m}
                        size="md"
                        variant={isPrim || isCo ? 'primary' : 'soft'}
                      />
                      <div className="min-w-0">
                        {isEditingThis ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editingNameValue}
                              onChange={(e) =>
                                setEditingNameValue(e.target.value)
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  handleSaveInlineEdit(m.id);
                                } else if (e.key === 'Escape') {
                                  setEditingMemberId(null);
                                }
                              }}
                              autoFocus
                              maxLength={60}
                              aria-label={`Edit name for ${m.displayName}`}
                              className="min-h-[36px] w-36 rounded-lg border border-[var(--color-teal-primary)] bg-[var(--color-surface)] px-2.5 text-[14px] font-semibold text-[var(--color-ink)] outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveInlineEdit(m.id)}
                              aria-label="Save member name"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--color-teal-primary)] text-white"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingMemberId(null)}
                              aria-label="Cancel name edit"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-ink-secondary)]"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-[15px] font-semibold text-[var(--color-ink)]">
                              {m.displayName}
                              {m.id === currentMember.id ? ' (You)' : ''}
                            </span>
                            {isPrim && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--color-teal-primary)] px-2 py-0.5 text-[10px] font-bold text-white">
                                <Crown className="h-2.5 w-2.5" />
                                Primary
                              </span>
                            )}
                            {isCo && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--color-teal-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--color-teal-primary)]">
                                <ShieldCheck className="h-2.5 w-2.5" />
                                Co-Admin
                              </span>
                            )}
                            {isHolder && (
                              <span className="rounded-full bg-[var(--color-receive-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--color-receive)]">
                                Pool
                              </span>
                            )}
                          </div>
                        )}
                        <p className="mt-0.5 text-[12px] text-[var(--color-ink-secondary)] tabular-nums-strict">
                          Balance:{' '}
                          <span
                            className={`font-semibold ${
                              bal > 0
                                ? 'text-[var(--color-receive)]'
                                : bal < 0
                                  ? 'text-[var(--color-owe)]'
                                  : 'text-[var(--color-ink-secondary)]'
                            }`}
                          >
                            {bal === 0
                              ? 'AED 0 (Settled)'
                              : `${bal > 0 ? '+' : '-'}${formatAed(Math.abs(bal))}`}
                          </span>
                        </p>
                      </div>
                    </div>

                    {/* Inline Edit Name Pencil */}
                    {canEdit && !isEditingThis && (
                      <button
                        type="button"
                        onClick={() =>
                          handleStartInlineEdit(m.id, m.displayName)
                        }
                        aria-label={`Edit ${m.displayName}'s name`}
                        title="Edit name"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-ink-secondary)] hover:text-[var(--color-teal-primary)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Admin Action Row: Co-Admin Toggle + Remove Member */}
                  {isAdmin && !isPrim && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-[var(--color-border-subtle)]/70 pt-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleCoAdmin(m.id, m.displayName)
                        }
                        disabled={!coAdminCheck.allowed}
                        title={coAdminCheck.reason}
                        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold transition-colors ${
                          isCo
                            ? 'border border-[var(--color-teal-primary)]/40 bg-[var(--color-teal-soft)] text-[var(--color-teal-primary)]'
                            : coAdminCheck.allowed
                              ? 'border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-teal-primary)]'
                              : 'cursor-not-allowed border border-[var(--color-border-subtle)] bg-[var(--color-surface)]/50 text-[var(--color-ink-secondary)] opacity-60'
                        }`}
                      >
                        <Shield className="h-3.5 w-3.5" />
                        {isCo ? 'Remove Co-Admin' : 'Make Co-Admin'}
                      </button>

                      {m.id !== currentMember.id && (
                        <>
                          {isConfirmingRemove ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemoveMember(m.id, m.displayName)
                                }
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[var(--color-owe)] px-2.5 text-[12px] font-semibold text-white"
                              >
                                Confirm Remove
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveId(null)}
                                className="inline-flex min-h-[36px] items-center rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-2.5 text-[12px] font-semibold text-[var(--color-ink-secondary)]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                if (!removeCheck.allowed) {
                                  onNotify(
                                    removeCheck.reason ??
                                      'Cannot remove this member yet',
                                  );
                                  return;
                                }
                                setConfirmRemoveId(m.id);
                              }}
                              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                                removeCheck.allowed
                                  ? 'border-[var(--color-owe)]/35 bg-[var(--color-owe-soft)] text-[var(--color-owe)]'
                                  : 'border-[var(--color-border-subtle)] bg-[var(--color-surface)]/50 text-[var(--color-ink-secondary)] opacity-70'
                              }`}
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                              Remove
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add Member Form (Admin only) */}
          {isAdmin && (
            <div className="mt-4 border-t border-[var(--color-border-subtle)] pt-3.5">
              <p className="text-[13px] font-semibold text-[var(--color-ink)]">
                Add a Friend Directly
              </p>
              <div className="mt-2 flex flex-col gap-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    placeholder="Friend's name"
                    className="min-h-[44px] w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-3 text-[14px] text-[var(--color-ink)] outline-none focus:border-[var(--color-teal-primary)]"
                  />
                  <input
                    type="tel"
                    value={newMemberPhone}
                    onChange={(e) => setNewMemberPhone(e.target.value)}
                    placeholder="+971 50..."
                    className="min-h-[44px] w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-3 text-[14px] text-[var(--color-ink)] outline-none focus:border-[var(--color-teal-primary)]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddMember}
                  disabled={!newMemberName.trim()}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--color-teal-primary)] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[var(--color-teal-hover)] disabled:opacity-50"
                >
                  <UserPlus className="h-4 w-4" />
                  Add Member
                </button>
              </div>
            </div>
          )}

          {removedMembers.length > 0 && (
            <p className="mt-3 text-[12px] text-[var(--color-ink-secondary)]">
              Past members ({removedMembers.map((m) => m.displayName).join(', ')})
              are preserved in History so totals stay accurate.
            </p>
          )}
        </section>
      )}

      {/* 3. GROUP CONTROLS */}
      {showSection('group') && (
        <section
          aria-label="Group Controls"
          className="stitch-card rounded-2xl p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-bold text-[var(--color-ink)]">
                Group Controls
              </h2>
              <p className="text-[13px] text-[var(--color-ink-secondary)]">
                Name, pool holder, budget alerts & invite link
              </p>
            </div>
            {!isAdmin && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-surface-muted)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink-secondary)]">
                <Lock className="h-3 w-3" />
                Admin only
              </span>
            )}
          </div>

          {/* Rename Group */}
          <div className="mt-4">
            <label
              htmlFor="settings-group-name"
              className="mb-1 block text-[12px] font-semibold text-[var(--color-ink-secondary)]"
            >
              Group Name
            </label>
            <div className="flex gap-2">
              <input
                id="settings-group-name"
                type="text"
                value={groupNameInput}
                onChange={(e) => setGroupNameInput(e.target.value)}
                disabled={!isAdmin}
                maxLength={80}
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-3.5 text-[15px] font-medium text-[var(--color-ink)] outline-none focus:border-[var(--color-teal-primary)] disabled:opacity-60"
              />
              {isAdmin && (
                <button
                  type="button"
                  onClick={handleSaveGroupName}
                  className="min-h-[44px] shrink-0 rounded-xl bg-[var(--color-teal-primary)] px-4 text-[14px] font-semibold text-white hover:bg-[var(--color-teal-hover)]"
                >
                  Save
                </button>
              )}
            </div>
          </div>

          {/* Pool Holder */}
          <div className="mt-4 border-t border-[var(--color-border-subtle)] pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--color-ink)]">
                <Wallet className="h-4 w-4 text-[var(--color-teal-primary)]" />
                Shared Pool Holder
              </span>
              <span className="text-[12px] font-semibold text-[var(--color-receive)] tabular-nums-strict">
                {formatAed(ledger.poolCashFils)} in pool
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {activeMembers.map((m) => {
                const isHolder = m.id === group.poolHolderMemberId;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!isAdmin || isHolder}
                    onClick={() => {
                      updateGroupSettings({ poolHolderMemberId: m.id });
                      onNotify(`${m.displayName} is now the pool holder`);
                    }}
                    className={`min-h-[40px] rounded-xl px-3.5 text-[13px] font-semibold transition-all ${
                      isHolder
                        ? 'bg-[var(--color-teal-primary)] text-white shadow-sm'
                        : 'border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] text-[var(--color-ink)] hover:border-[var(--color-teal-primary)] disabled:opacity-60'
                    }`}
                  >
                    {m.displayName}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Weekly Budget & Alert Threshold */}
          <div className="mt-4 border-t border-[var(--color-border-subtle)] pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--color-ink)]">
                <Bell className="h-4 w-4 text-[var(--color-teal-primary)]" />
                Weekly Budget & Alert
              </span>
              {budgetPercent !== null && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold tabular-nums-strict ${
                    budgetPercent >= 100
                      ? 'bg-[var(--color-owe-soft)] text-[var(--color-owe)]'
                      : budgetPercent >= group.budgetAlertPercent
                        ? 'bg-[var(--color-warn-soft)] text-[var(--color-warn)]'
                        : 'bg-[var(--color-receive-soft)] text-[var(--color-receive)]'
                  }`}
                >
                  {budgetPercent}% used
                </span>
              )}
            </div>

            <div className="mt-2 flex gap-2">
              <div className="relative min-w-0 flex-1">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[13px] font-bold text-[var(--color-ink-secondary)]">
                  AED
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  value={budgetInput}
                  onChange={(e) => setBudgetInput(e.target.value)}
                  disabled={!isAdmin}
                  placeholder="e.g. 600"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] pr-3 pl-12 text-[15px] font-semibold text-[var(--color-ink)] tabular-nums-strict outline-none focus:border-[var(--color-teal-primary)] disabled:opacity-60"
                />
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={handleSaveBudget}
                  className="min-h-[44px] shrink-0 rounded-xl bg-[var(--color-teal-primary)] px-4 text-[14px] font-semibold text-white hover:bg-[var(--color-teal-hover)]"
                >
                  Save
                </button>
              )}
            </div>

            <div className="mt-2.5">
              <p className="text-[12px] font-medium text-[var(--color-ink-secondary)]">
                Alert threshold (warn when spend reaches):
              </p>
              <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                {ALERT_THRESHOLDS.map((pct) => {
                  const selected = group.budgetAlertPercent === pct;
                  return (
                    <button
                      key={pct}
                      type="button"
                      disabled={!isAdmin}
                      onClick={() => {
                        updateGroupSettings({ budgetAlertPercent: pct });
                        onNotify(`Budget alert threshold set to ${pct}%`);
                      }}
                      className={`min-h-[38px] rounded-xl text-[13px] font-semibold tabular-nums-strict transition-all ${
                        selected
                          ? 'bg-[var(--color-teal-primary)] text-white'
                          : 'border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] text-[var(--color-ink)] disabled:opacity-60'
                      }`}
                    >
                      {pct}%
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Invite Link & Regenerate Code */}
          <div className="mt-4 border-t border-[var(--color-border-subtle)] pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[var(--color-ink)]">
                Invite Code
              </span>
              <code className="rounded-lg bg-[var(--color-surface-muted)] px-2.5 py-1 text-[13px] font-bold tracking-wider text-[var(--color-teal-primary)]">
                {group.inviteCode}
              </code>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <a
                href={whatsAppInviteHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--color-receive)] px-3 text-[13px] font-semibold text-white"
              >
                <MessageCircle className="h-4 w-4" />
                WhatsApp
              </a>
              <button
                type="button"
                onClick={handleCopyInvite}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-3 text-[13px] font-semibold text-[var(--color-ink)]"
              >
                <Copy className="h-4 w-4" />
                Copy Link
              </button>
            </div>

            {isAdmin && (
              <div className="mt-2.5">
                {confirmRegenInvite ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--color-warn-soft)] p-2.5 text-[12px] text-[var(--color-warn)]">
                    <span className="font-medium">
                      Old invite links will stop working. Continue?
                    </span>
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        type="button"
                        onClick={handleRegenerateInvite}
                        className="rounded-lg bg-[var(--color-warn)] px-2.5 py-1.5 font-semibold text-white"
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRegenInvite(false)}
                        className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-2.5 py-1.5 font-semibold text-[var(--color-ink)]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRegenInvite(true)}
                    className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3 text-[13px] font-semibold text-[var(--color-ink-secondary)] hover:text-[var(--color-ink)]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Regenerate Invite Code
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 4. PREFERENCES & DATA SAFETY */}
      {showSection('app') && (
        <>
          <section
            aria-label="App Preferences"
            className="stitch-card rounded-2xl p-4"
          >
            <h2 className="text-[16px] font-bold text-[var(--color-ink)]">
              Preferences
            </h2>
            <p className="text-[13px] text-[var(--color-ink-secondary)]">
              Saved on this device for faster daily entry
            </p>

            {/* Appearance: Light / Dark / System */}
            <div className="mt-4">
              <p className="text-[12px] font-semibold text-[var(--color-ink-secondary)]">
                Appearance
              </p>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'light', label: 'Light', icon: Sun },
                    { id: 'dark', label: 'Dark', icon: Moon },
                    { id: 'system', label: 'System', icon: Monitor },
                  ] as Array<{ id: ThemeMode; label: string; icon: typeof Sun }>
                ).map(({ id, label, icon: Icon }) => {
                  const active = preferences.themeMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        updatePreferences({ themeMode: id });
                        onNotify(`Appearance set to ${label}`);
                      }}
                      className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold transition-all ${
                        active
                          ? 'bg-[var(--color-teal-primary)] text-white shadow-sm'
                          : 'border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] text-[var(--color-ink)]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Default Expense Split */}
            <div className="mt-4 border-t border-[var(--color-border-subtle)] pt-3.5">
              <p className="text-[12px] font-semibold text-[var(--color-ink-secondary)]">
                Default Split When Adding an Expense
              </p>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    updatePreferences({ defaultSplitPref: 'all' });
                    onNotify('New expenses will default to all members');
                  }}
                  className={`min-h-[44px] rounded-xl px-3 text-[13px] font-semibold transition-all ${
                    preferences.defaultSplitPref === 'all'
                      ? 'bg-[var(--color-teal-primary)] text-white shadow-sm'
                      : 'border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] text-[var(--color-ink)]'
                  }`}
                >
                  All Members
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updatePreferences({ defaultSplitPref: 'last' });
                    onNotify('New expenses will remember your last split');
                  }}
                  className={`min-h-[44px] rounded-xl px-3 text-[13px] font-semibold transition-all ${
                    preferences.defaultSplitPref === 'last'
                      ? 'bg-[var(--color-teal-primary)] text-white shadow-sm'
                      : 'border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] text-[var(--color-ink)]'
                  }`}
                >
                  Remember Last Split
                </button>
              </div>
            </div>

            {/* WhatsApp Reminder Style */}
            <div className="mt-4 border-t border-[var(--color-border-subtle)] pt-3.5">
              <p className="text-[12px] font-semibold text-[var(--color-ink-secondary)]">
                WhatsApp Reminder Style
              </p>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    updatePreferences({ whatsAppStyle: 'polite' });
                    onNotify('WhatsApp reminders set to Polite');
                  }}
                  className={`min-h-[44px] rounded-xl px-3 text-[13px] font-semibold transition-all ${
                    preferences.whatsAppStyle === 'polite'
                      ? 'bg-[var(--color-teal-primary)] text-white shadow-sm'
                      : 'border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] text-[var(--color-ink)]'
                  }`}
                >
                  Polite
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updatePreferences({ whatsAppStyle: 'short' });
                    onNotify('WhatsApp reminders set to Short');
                  }}
                  className={`min-h-[44px] rounded-xl px-3 text-[13px] font-semibold transition-all ${
                    preferences.whatsAppStyle === 'short'
                      ? 'bg-[var(--color-teal-primary)] text-white shadow-sm'
                      : 'border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] text-[var(--color-ink)]'
                  }`}
                >
                  Short
                </button>
              </div>
              <p className="mt-2 rounded-xl bg-[var(--color-surface-muted)] p-2.5 text-[12px] text-[var(--color-ink-secondary)] italic">
                {preferences.whatsAppStyle === 'short'
                  ? `"Hisaab (${group.name}): AED 40 to ${currentMember.displayName}."`
                  : `"Hi Bilal, friendly Hisaab reminder for ${group.name}: AED 40 to ${currentMember.displayName} to settle up. Thanks!"`}
              </p>
            </div>
          </section>

          {/* Data & Safety */}
          <section
            aria-label="Data and Safety"
            className="stitch-card rounded-2xl p-4"
          >
            <h2 className="text-[16px] font-bold text-[var(--color-ink)]">
              Data & Safety
            </h2>

            <div className="mt-3 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-4 text-[14px] font-semibold text-[var(--color-ink)] hover:border-[var(--color-teal-primary)]"
              >
                <Download className="h-4 w-4 text-[var(--color-teal-primary)]" />
                Export Full Group Backup (CSV)
              </button>

              {/* Leave Group */}
              <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)]/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[14px] font-semibold text-[var(--color-ink)]">
                      Leave {group.name}
                    </p>
                    <p className="text-[12px] text-[var(--color-ink-secondary)]">
                      {myLeaveCheck.allowed
                        ? 'Your balance is AED 0.00 — you may leave anytime.'
                        : myLeaveCheck.reason}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={
                      myLeaveCheck.allowed
                        ? handleLeaveGroup
                        : () => onNavigateBalances?.()
                    }
                    className={`min-h-[40px] shrink-0 rounded-xl px-3.5 text-[13px] font-semibold ${
                      myLeaveCheck.allowed
                        ? 'bg-[var(--color-owe)] text-white'
                        : 'border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-teal-primary)]'
                    }`}
                  >
                    {myLeaveCheck.allowed
                      ? 'Leave'
                      : myBalance !== 0
                        ? 'Settle Up'
                        : 'Blocked'}
                  </button>
                </div>
              </div>

              {!isSupabaseMode && (
                <button
                  type="button"
                  onClick={() => {
                    resetDemoData();
                    onNotify('Demo data reset');
                  }}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-4 text-[13px] font-semibold text-[var(--color-ink-secondary)] hover:text-[var(--color-ink)]"
                >
                  <RotateCcw className="h-4 w-4" />
                  Reset Demo Data
                </button>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
