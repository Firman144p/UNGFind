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
  | 'chat-room'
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
  MAX_CHAT_MESSAGE_LENGTH: 600,
  MAX_DIRECT_MESSAGE_LENGTH: 800,
  MAX_COMMENT_LENGTH: 600,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  CODE_PATTERN: /^[A-Z0-9-]+$/,
  MAX_SOURCE_PHOTO_BYTES: 5 * 1024 * 1024,
  MAX_STORED_PHOTO_BYTES: 1 * 1024 * 1024,
} as const;

export const ALLOWED_CAMPUS_DOMAIN = 'mahasiswa.ung.ac.id';
export const DESIGNATED_ADMIN_EMAIL = 'firmanpratama144p@gmail.com';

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

  return domain === ALLOWED_CAMPUS_DOMAIN;
}

export function isDesignatedAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === DESIGNATED_ADMIN_EMAIL;
}

export function isAllowedLoginEmail(email: string | null | undefined): boolean {
  return isUngCampusEmail(email) || isDesignatedAdminEmail(email);
}

export const AFFILIATION_OPTIONS: { value: UserAffiliation; label: string }[] = [
  { value: 'student', label: 'Mahasiswa' },
  { value: 'lecturer', label: 'Dosen' },
  { value: 'staff', label: 'Staf' },
];

export const CAMPUS_AREAS = [
  'Kampus 1',
  'Kampus 2',
  'Kampus 3',
  'Kampus 4',
  'Lainnya',
] as const;

export type CampusArea = (typeof CAMPUS_AREAS)[number];

export const CAMPUS_AREA_META: Record<
  CampusArea,
  { label: string; address: string; places: string[] }
> = {
  'Kampus 1': {
    label: 'Kampus 1 — Pusat / Jl. Jend. Sudirman',
    address: 'Jl. Jend. Sudirman No. 6, Kota Tengah, Kota Gorontalo',
    places: [
      'Rektorat / Plaza Rektorat',
      'Perpustakaan Pusat',
      'Auditorium UNG',
      'Student Center',
      'Masjid Kampus',
      'FEB (Ekonomi & Bisnis)',
      'FH (Hukum)',
      'FIP (Ilmu Pendidikan)',
      'FIS (Ilmu Sosial)',
      'FK (Kedokteran)',
      'FOK (Olahraga & Kesehatan)',
      'FKTP (Kelautan & Perikanan)',
      'Pascasarjana',
      'Program Vokasi',
      'Kantin / Parkiran Kampus 1',
    ],
  },
  'Kampus 2': {
    label: 'Kampus 2 — Jl. Achmad Nadjamuddin',
    address: 'Jl. Drs. Achmad Nadjamuddin, Limba U Dua, Kota Selatan',
    places: [
      'Gedung Kuliah Kampus 2',
      'Ruang Kelas / Laboratorium',
      'Kantin Kampus 2',
      'Area Parkir Kampus 2',
    ],
  },
  'Kampus 3': {
    label: 'Kampus 3 — Jl. Andalas (Tanggikiki)',
    address: 'Jl. Prof. Dr. Ir. Jhon Ario Katili (Andalas), Sipatana',
    places: [
      'Gedung Kuliah Kampus 3',
      'Ruang Kelas / Laboratorium',
      'Kantin Kampus 3',
      'Area Parkir Kampus 3',
    ],
  },
  'Kampus 4': {
    label: 'Kampus 4 — Bone Bolango',
    address: 'Jl. Prof. Dr. Ing. B.J. Habibie, Moutong, Tilongkabila',
    places: [
      'FT (Fakultas Teknik)',
      'FMIPA (Matematika & IPA)',
      'FAPERTA (Fakultas Pertanian)',
      'FSB (Sastra & Budaya)',
      'Gedung Dekanat / Aula Kampus 4',
      'Laboratorium Kampus 4',
      'Perpustakaan Kampus 4',
      'Masjid / Musala Kampus 4',
      'Kantin / Parkiran Kampus 4',
    ],
  },
  Lainnya: {
    label: 'Lainnya — Sekitar / Luar Kampus',
    address: 'Area sekitar kampus, jalan akses, halte, kafe, atau kos mahasiswa',
    places: [
      'Area Parkir Luar',
      'Jalan Akses Kampus',
      'Halte / Transportasi',
      'Kafe / Sekitar Kampus',
    ],
  },
};

export function getCampusAreaLabel(area: string): string {
  const meta = CAMPUS_AREA_META[area as CampusArea];
  return meta ? meta.label : area;
}

export const ITEM_CATEGORIES: { value: ItemCategory; label: string }[] = [
  { value: 'Bags', label: 'Tas & Ransel' },
  { value: 'Electronics', label: 'Elektronik' },
  { value: 'Drinkware', label: 'Botol & Tumbler' },
  { value: 'ID & Cards', label: 'Kartu Identitas' },
  { value: 'Keys', label: 'Kunci' },
  { value: 'Other', label: 'Lainnya' },
];

export const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  Lost: 'Hilang',
  Found: 'Ditemukan',
};

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  'Pending Review': 'Menunggu Tinjauan',
  'More Information Needed': 'Perlu Info Tambahan',
  Active: 'Aktif',
  'Claim Submitted': 'Klaim Diajukan',
  Resolved: 'Selesai',
  Rejected: 'Ditolak',
};

export const CLAIM_STATUS_LABELS: Record<ClaimStatus, string> = {
  'Pending Review': 'Menunggu Tinjauan',
  'More Information Needed': 'Perlu Info Tambahan',
  Approved: 'Disetujui',
  Rejected: 'Ditolak',
  Completed: 'Selesai',
};

export function getCategoryLabel(category: ItemCategory | string): string {
  return ITEM_CATEGORIES.find((c) => c.value === category)?.label || category;
}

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
  pickupCode?: string;
  pickupCodeVerifiedAtMs?: number;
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
  actionType:
    | 'REPORT_MODERATED'
    | 'CLAIM_MODERATED'
    | 'HANDOVER_RECORDED'
    | 'REPORT_DELETED'
    | 'CLAIM_DELETED'
    | 'AUTO_CLOSE_STALE_REPORTS';
  targetType: 'report' | 'claim';
  targetId: string;
  previousStatus?: string;
  newStatus: string;
  note?: string;
  handoverDate?: string;
  createdAtMs: number;
}

export type ChatRoomId = 'umum' | 'barang-hilang' | 'barang-temuan';

export const CHAT_ROOMS: {
  id: ChatRoomId;
  label: string;
  description: string;
  icon: string;
}[] = [
  {
    id: 'umum',
    label: 'Umum Kampus',
    description: 'Diskusi cepat seputar informasi dan koordinasi barang hilang & ditemukan di UNG.',
    icon: 'forum',
  },
  {
    id: 'barang-hilang',
    label: 'Barang Hilang',
    description: 'Bantu sebarkan informasi ciri barang hilang dan lokasi terakhir terlihat.',
    icon: 'search_off',
  },
  {
    id: 'barang-temuan',
    label: 'Barang Ditemukan',
    description: 'Koordinasi singkat bagi penemu yang ingin mengumumkan lokasi penitipan barang.',
    icon: 'inventory_2',
  },
];

export interface ChatMessageItem {
  id: string;
  roomId: ChatRoomId;
  senderId: string;
  senderName: string;
  senderAffiliation: UserAffiliation;
  body: string;
  imagePath?: string;
  imageUrl?: string;
  replyToId?: string;
  replyToSender?: string;
  replyToPreview?: string;
  createdAtMs: number;
  isDemo?: boolean;
}

export interface ReportCommentItem {
  id: string;
  reportId: string;
  authorId: string;
  authorName: string;
  isReporter: boolean;
  isPinned?: boolean;
  body: string;
  createdAtMs: number;
  isDemo?: boolean;
}

export interface DirectThreadItem {
  id: string;
  reportId: string;
  reportTitle: string;
  caseCode: string;
  reporterId: string;
  participantId: string;
  participantName: string;
  lastMessagePreview: string;
  lastMessageAtMs: number;
  createdAtMs: number;
  isDemo?: boolean;
}

export interface DirectMessageItem {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  body: string;
  imagePath?: string;
  imageUrl?: string;
  replyToId?: string;
  replyToSender?: string;
  replyToPreview?: string;
  readAtMs?: number;
  createdAtMs: number;
  isDemo?: boolean;
}

export type NotificationKind = 'chat_room' | 'direct_message' | 'new_lost_item';

export interface AppNotificationItem {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  createdAtMs: number;
  read: boolean;
  roomId?: ChatRoomId;
  threadId?: string;
  reportId?: string;
}

export type AnnouncementSeverity = 'info' | 'warning' | 'urgent';

export interface CampusAnnouncementItem {
  id: string;
  title: string;
  body: string;
  severity: AnnouncementSeverity;
  isActive: boolean;
  expiresAtMs?: number;
  createdByEmail?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface UserRestrictionItem {
  userId: string;
  reason: string;
  blockedUntilMs: number;
  blockedByEmail?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ManagedProfileItem {
  id: string;
  email: string;
  displayName: string;
  affiliation: UserAffiliation;
  role: 'member' | 'admin';
  createdAtMs: number;
  restriction?: UserRestrictionItem;
}

export interface ReportMatchItem {
  report: ReportItem;
  score: number;
  reasons: string[];
}


