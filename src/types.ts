export type ReportType = 'Lost' | 'Found';
export type ReportStatus =
  | 'Pending Review'
  | 'More Information Needed'
  | 'Active'
  | 'Claim Submitted'
  | 'Resolved'
  | 'Rejected';
export type ItemCategory = 'Bags' | 'Electronics' | 'Drinkware' | 'ID & Cards' | 'Keys' | 'Other';
export type ClaimStatus =
  | 'Pending Review'
  | 'More Information Needed'
  | 'Approved'
  | 'Rejected'
  | 'Completed';
export type UserAffiliation = 'student' | 'lecturer' | 'staff';

export type AppRoute =
  | 'sign-in'
  | 'sign-up'
  | 'unsupported-account'
  | 'home'
  | 'browse'
  | 'report-details'
  | 'report-lost'
  | 'report-found'
  | 'submit-claim'
  | 'my-reports'
  | 'my-claims'
  | 'admin';

export const APP_VERSION = '0.1.0-alpha';

export const BLUEPRINT_LIMITS = {
  MAX_DISPLAY_NAME_LENGTH: 120,
  MAX_EMAIL_LENGTH: 200,
  MAX_TITLE_LENGTH: 120,
  MAX_DESCRIPTION_LENGTH: 1000,
  MAX_LOCATION_LENGTH: 160,
  MAX_CAMPUS_AREA_LENGTH: 80,
  MAX_INCIDENT_DATE_LENGTH: 32,
  MAX_INCIDENT_TIME_LENGTH: 16,
  MAX_IMAGE_URL_LENGTH: 1024,
  MAX_PRIVATE_NOTES_LENGTH: 1500,
  MAX_EVIDENCE_LENGTH: 2000,
  MAX_LAST_SEEN_LENGTH: 500,
  MAX_ADMIN_NOTE_LENGTH: 1000,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  CODE_PATTERN: /^[A-Z0-9-]+$/,
  MAX_PHOTO_BYTES: 1 * 1024 * 1024,
} as const;

export const ALLOWED_CAMPUS_DOMAIN = 'ung.ac.id';

export function isUngCampusEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const trimmed = email.trim();
  const parts = trimmed.split('@');
  if (parts.length !== 2) return false;

  const [localPart, rawDomain] = parts;
  if (!localPart || /\s/.test(localPart)) return false;
  if (!rawDomain || /\s/.test(rawDomain)) return false;

  const domain = rawDomain.toLowerCase();
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain)) {
    return false;
  }

  return domain === 'ung.ac.id' || domain.endsWith('.ung.ac.id');
}

export const AFFILIATION_OPTIONS: { value: UserAffiliation; label: string }[] = [
  { value: 'student', label: 'Student' },
  { value: 'lecturer', label: 'Lecturer' },
  { value: 'staff', label: 'Staff' },
];

export const CAMPUS_AREAS = [
  'Central Library',
  'Faculty of Engineering',
  'Student Center',
  'Rectorate Plaza',
  'Faculty of Mathematics & Science',
  'Campus Mosque',
] as const;

export const ITEM_CATEGORIES: { value: ItemCategory; label: string }[] = [
  { value: 'Bags', label: 'Bags & Backpacks' },
  { value: 'Electronics', label: 'Electronics' },
  { value: 'Drinkware', label: 'Drinkware' },
  { value: 'ID & Cards', label: 'ID & Cards' },
  { value: 'Keys', label: 'Keys' },
  { value: 'Other', label: 'Other' },
];

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  affiliation: UserAffiliation;
  role: 'member' | 'admin';
}

export interface ReportItem {
  id: string;
  caseCode: string;
  type: ReportType;
  status: ReportStatus;
  title: string;
  category: ItemCategory;
  description: string;
  location: string;
  campusArea: string;
  incidentDate: string;
  incidentTime?: string;
  imagePath?: string;
  imageUrl?: string;
  adminNote?: string;
  handoverDate?: string;
  reviewedByEmail?: string;
  reviewedAtMs?: number;
  resolvedByEmail?: string;
  resolvedAtMs?: number;
  reporterId: string;
  createdAtMs: number;
  updatedAtMs: number;
  isDemo?: boolean;
}

export interface ReportPrivateDetails {
  reportId: string;
  reporterId: string;
  reporterName: string;
  reporterEmail: string;
  privateNotes: string;
}

export interface ClaimItem {
  id: string;
  claimCode: string;
  reportId: string;
  reportTitle: string;
  reportType: 'Found';
  caseCode: string;
  claimantId: string;
  claimantName: string;
  claimantEmail: string;
  evidence: string;
  lastSeenContext?: string;
  status: ClaimStatus;
  adminNote?: string;
  handoverDate?: string;
  reviewedByEmail?: string;
  reviewedAtMs?: number;
  handoverRecordedByEmail?: string;
  handoverRecordedAtMs?: number;
  createdAtMs: number;
  updatedAtMs: number;
  isDemo?: boolean;
}

export interface AdminAuditLogItem {
  id: number;
  actorEmail: string;
  actionType: 'REPORT_MODERATED' | 'CLAIM_MODERATED' | 'HANDOVER_RECORDED';
  targetType: 'report' | 'claim';
  targetId: string;
  previousStatus?: string;
  newStatus: string;
  note?: string;
  handoverDate?: string;
  createdAtMs: number;
}

