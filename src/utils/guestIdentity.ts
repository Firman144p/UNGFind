import { UserProfile } from '../types';

const GUEST_STORAGE_KEY = 'ungfind_guest_profile_v1';

export interface GuestIdentity {
  uid: string;
  ownerToken: string;
  displayName: string;
  email: string;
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

export function getOrCreateGuestIdentity(): GuestIdentity {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(GUEST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GuestIdentity>;
        if (isValidUuid(parsed.uid) && isValidUuid(parsed.ownerToken)) {
          return {
            uid: parsed.uid,
            ownerToken: parsed.ownerToken,
            displayName:
              typeof parsed.displayName === 'string' && parsed.displayName.trim()
                ? parsed.displayName.trim().slice(0, 60)
                : 'Warga UNG',
            email:
              typeof parsed.email === 'string' ? parsed.email.trim().slice(0, 120) : '',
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
  const clean = displayName.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, 60);
  const next: GuestIdentity = {
    ...current,
    displayName: clean || 'Warga UNG',
  };
  saveGuestIdentity(next);
  return next;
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
