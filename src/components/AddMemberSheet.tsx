import { useEffect, useState, type FormEvent } from 'react';
import { UserPlus, X } from 'lucide-react';
import { useHisaab } from '../store/HisaabContext';

interface AddMemberSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onAdded?: (message: string) => void;
}

export function AddMemberSheet({
  isOpen,
  onClose,
  onAdded,
}: AddMemberSheetProps) {
  const { group, activeMembers, addMember } = useHisaab();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setPhone('');
    setError(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter the new member’s name.');
      return;
    }
    if (
      activeMembers.some(
        (m) => m.displayName.trim().toLowerCase() === trimmed.toLowerCase(),
      )
    ) {
      setError(`${trimmed} is already in ${group.name}.`);
      return;
    }

    addMember(trimmed, phone);
    onAdded?.(`Added ${trimmed} to ${group.name}`);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-member-sheet-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-[28px] border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 pb-8 shadow-2xl sm:rounded-[28px] sm:pb-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag Handle */}
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-[var(--color-border-subtle)] sm:hidden" />

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--color-teal-soft)] text-[var(--color-teal-primary)]">
              <UserPlus className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="add-member-sheet-title"
                className="text-[18px] font-bold text-[var(--color-ink)]"
              >
                Add New Member
              </h2>
              <p className="text-[13px] text-[var(--color-ink-secondary)]">
                Anyone in {group.name} can add a friend
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close add member dialog"
            className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] text-[var(--color-ink-secondary)] hover:text-[var(--color-ink)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3.5">
          <div>
            <label
              htmlFor="add-member-name"
              className="mb-1.5 block text-[13px] font-semibold text-[var(--color-ink-secondary)]"
            >
              Member Name
            </label>
            <input
              id="add-member-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Rashid"
              maxLength={60}
              autoFocus
              className="min-h-[48px] w-full rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-4 text-[16px] font-medium text-[var(--color-ink)] outline-none focus:border-[var(--color-teal-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="add-member-phone"
              className="mb-1.5 block text-[13px] font-semibold text-[var(--color-ink-secondary)]"
            >
              UAE WhatsApp Number{' '}
              <span className="font-normal opacity-75">(optional)</span>
            </label>
            <input
              id="add-member-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+971 50 123 4567"
              className="min-h-[48px] w-full rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-4 text-[16px] text-[var(--color-ink)] outline-none focus:border-[var(--color-teal-primary)]"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-[var(--color-owe-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--color-owe)]"
            >
              {error}
            </p>
          )}

          <button
            id="confirm-add-member"
            type="submit"
            disabled={!name.trim()}
            className="glow-pill-primary mt-1 inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full px-5 text-[15px] font-bold text-white transition-transform active:scale-[0.99] disabled:opacity-50"
          >
            <UserPlus className="h-5 w-5" />
            Add Member
          </button>
        </form>
      </div>
    </div>
  );
}
