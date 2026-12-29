import type { GroupMember } from '../types/hisaab';

export function getMemberInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || 'ME';
}

interface MemberAvatarProps {
  member?: Pick<GroupMember, 'displayName' | 'avatarUrl'>;
  name?: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'primary' | 'soft' | 'outlined';
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'h-[40px] w-[40px] text-[13px]',
  md: 'h-[44px] w-[44px] text-[14px]',
  lg: 'h-[48px] w-[48px] text-[15px]',
};

const VARIANT_CLASSES: Record<'primary' | 'soft' | 'outlined', string> = {
  primary: 'bg-[var(--color-teal-primary)] text-white',
  soft: 'bg-[var(--color-teal-soft)] text-[var(--color-on-teal-soft)]',
  outlined:
    'border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-teal-primary)]',
};

/**
 * Renders a circular profile picture when avatarUrl is set,
 * falling back cleanly to 2-letter initials.
 */
export function MemberAvatar({
  member,
  name,
  avatarUrl,
  size = 'md',
  variant = 'soft',
  className = '',
}: MemberAvatarProps) {
  const resolvedName = member?.displayName ?? name ?? 'Member';
  const resolvedUrl = member?.avatarUrl ?? avatarUrl;

  if (resolvedUrl) {
    return (
      <img
        src={resolvedUrl}
        alt={resolvedName}
        className={`shrink-0 rounded-full object-cover border border-[var(--color-border-subtle)] ${SIZE_CLASSES[size]} ${className}`}
      />
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${SIZE_CLASSES[size]} ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {getMemberInitials(resolvedName)}
    </span>
  );
}

/**
 * Reads an uploaded image file and center-crops/resizes it to a compact 160x160 JPEG
 * data URL so avatars load instantly and stay small in localStorage / Supabase.
 */
export function processAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
