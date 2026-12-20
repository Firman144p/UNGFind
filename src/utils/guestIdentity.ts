import { UserProfile } from '../types';

const GUEST_STORAGE_KEY = 'ungfind_guest_profile_v1';
const ACCOUNT_NAMES_KEY = 'ungfind_account_names_v1';

export interface GuestIdentity {
  uid: string;
  ownerToken: string;
  displayName: string;
  email: string;
  hasCustomName: boolean;
  namePromptDismissed: boolean;
}

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function isValidUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

export function sanitizeDisplayName(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
}

export function getOrCreateGuestIdentity(): GuestIdentity {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(GUEST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GuestIdentity>;
        if (isValidUuid(parsed.uid) && isValidUuid(parsed.ownerToken)) {
          const cleanName =
            typeof parsed.displayName === 'string' && sanitizeDisplayName(parsed.displayName)
              ? sanitizeDisplayName(parsed.displayName)
              : 'Warga UNG';
          const hasCustomName =
            typeof parsed.hasCustomName === 'boolean'
              ? parsed.hasCustomName
              : cleanName !== 'Warga UNG';
          return {
            uid: parsed.uid,
            ownerToken: parsed.ownerToken,
            displayName: cleanName,
            email:
              typeof parsed.email === 'string' ? parsed.email.trim().slice(0, 120) : '',
            hasCustomName,
            namePromptDismissed: Boolean(parsed.namePromptDismissed) || hasCustomName,
          };
        }
      }
    } catch {
      // Fallback to generating a fresh identity
    }
  }

  const created: GuestIdentity = {
    uid: createUuid(),
    ownerToken: createUuid(),
    displayName: 'Warga UNG',
    email: '',
    hasCustomName: false,
    namePromptDismissed: false,
  };

  saveGuestIdentity(created);
  return created;
}

export function saveGuestIdentity(identity: GuestIdentity): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(identity));
  } catch {
    // Ignore storage quota errors
  }
}

export function updateGuestDisplayName(displayName: string): GuestIdentity {
  const current = getOrCreateGuestIdentity();
  const clean = sanitizeDisplayName(displayName);
  const next: GuestIdentity = {
    ...current,
    displayName: clean || 'Warga UNG',
    hasCustomName: Boolean(clean),
    namePromptDismissed: true,
  };
  saveGuestIdentity(next);
  return next;
}

export function dismissGuestNamePrompt(): GuestIdentity {
  const current = getOrCreateGuestIdentity();
  const next: GuestIdentity = {
    ...current,
    namePromptDismissed: true,
  };
  saveGuestIdentity(next);
  return next;
}

export function getSavedAccountDisplayName(uid: string): string | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.localStorage.getItem(ACCOUNT_NAMES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, string>;
    const clean = typeof parsed?.[uid] === 'string' ? sanitizeDisplayName(parsed[uid]) : '';
    return clean || null;
  } catch {
    return null;
  }
}

export function saveAccountDisplayName(uid: string, displayName: string): void {
  if (typeof window === 'undefined' || !uid) return;
  const clean = sanitizeDisplayName(displayName);
  if (!clean) return;
  try {
    const raw = window.localStorage.getItem(ACCOUNT_NAMES_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    const next = { ...(parsed && typeof parsed === 'object' ? parsed : {}), [uid]: clean };
    window.localStorage.setItem(ACCOUNT_NAMES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function guestToUserProfile(guest: GuestIdentity): UserProfile {
  return {
    uid: guest.uid,
    displayName: guest.displayName || 'Warga UNG',
    email: guest.email || '',
    affiliation: 'student',
    role: 'member',
  };
}
