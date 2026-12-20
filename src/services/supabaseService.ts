import { User } from '@supabase/supabase-js';
import {
  SUPABASE_STORAGE_BUCKET,
  isStorageConfigured,
  requireSupabaseClient,
  resolveStorageUrls,
  supabase,
} from '../supabase';
import { isSafeImageUrl } from '../components/SafeImage';
import {
  AdminAuditLogItem,
  AnnouncementSeverity,
  BLUEPRINT_LIMITS,
  CampusAnnouncementItem,
  ClaimItem,
  ClaimStatus,
  ItemCategory,
  ManagedProfileItem,
  ReportItem,
  ReportPrivateDetails,
  ReportStatus,
  ReportType,
  UserAffiliation,
  UserProfile,
  UserRestrictionItem,
  isDesignatedAdminEmail,
} from '../types';

export function isMigration0009MissingError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const code = String(e.code || '');
  const msg = String(e.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === '42883' ||
    code === 'PGRST202' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the function') ||
    (msg.includes('column') && msg.includes('does not exist')) ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
}

export function isPublicAccessBlockedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const code = String(e.code || '');
  const msg = String(e.message || '').toLowerCase();
  return (
    code === '42501' ||
    msg.includes('row-level security') ||
    msg.includes('permission denied')
  );
}

function clampString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function toMs(val: unknown): number {
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}

function toOptionalMs(val: unknown): number | undefined {
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return undefined;
}

function mapReportRow(
  row: Record<string, unknown>,
  signedUrlMap: Record<string, string> = {}
): ReportItem {
  const imagePath =
    typeof row.image_path === 'string' && row.image_path ? row.image_path : undefined;

  let imageUrl: string | undefined;
  if (imagePath) {
    if (
      (imagePath.startsWith('https://') || imagePath.startsWith('/src/assets/')) &&
      isSafeImageUrl(imagePath)
    ) {
      imageUrl = imagePath;
    } else if (signedUrlMap[imagePath] && isSafeImageUrl(signedUrlMap[imagePath])) {
      imageUrl = signedUrlMap[imagePath];
    }
  }

  return {
    id: String(row.id ?? ''),
    caseCode: String(row.case_code ?? ''),
    type: (row.type as ReportType) ?? 'Found',
    status: (row.status as ReportStatus) ?? 'Pending Review',
    title: String(row.title ?? ''),
    category: (row.category as ItemCategory) ?? 'Other',
    description: String(row.description ?? ''),
    location: String(row.location ?? ''),
    campusArea: String(row.campus_area ?? ''),
    incidentDate: String(row.incident_date ?? ''),
    incidentTime:
      typeof row.incident_time === 'string' && row.incident_time
        ? row.incident_time
        : undefined,
    imagePath,
    imageUrl,
    adminNote:
      typeof row.admin_note === 'string' && row.admin_note ? row.admin_note : undefined,
    handoverDate:
      typeof row.handover_date === 'string' && row.handover_date
        ? row.handover_date
        : undefined,
    reviewedByEmail:
      typeof row.reviewed_by_email === 'string' && row.reviewed_by_email
        ? row.reviewed_by_email
        : undefined,
    reviewedAtMs: toOptionalMs(row.reviewed_at),
    resolvedByEmail:
      typeof row.resolved_by_email === 'string' && row.resolved_by_email
        ? row.resolved_by_email
        : undefined,
    resolvedAtMs: toOptionalMs(row.resolved_at),
    reporterId: String(row.reporter_id ?? ''),
    createdAtMs: toMs(row.created_at),
    updatedAtMs: toMs(row.updated_at),
  };
}

function mapClaimRow(row: Record<string, unknown>): ClaimItem {
  return {
    id: String(row.id ?? ''),
    claimCode: String(row.claim_code ?? ''),
    reportId: String(row.report_id ?? ''),
    reportTitle: String(row.report_title ?? ''),
    reportType: 'Found',
    caseCode: String(row.case_code ?? ''),
    claimantId: String(row.claimant_id ?? ''),
    claimantName: String(row.claimant_name ?? ''),
    claimantEmail: String(row.claimant_email ?? ''),
    evidence: String(row.evidence ?? ''),
    lastSeenContext:
      typeof row.last_seen_context === 'string' && row.last_seen_context
        ? row.last_seen_context
        : undefined,
    status: (row.status as ClaimStatus) ?? 'Pending Review',
    pickupCode:
      typeof row.pickup_code === 'string' && row.pickup_code
        ? row.pickup_code
        : undefined,
    pickupCodeVerifiedAtMs: toOptionalMs(row.pickup_code_verified_at),
    adminNote:
      typeof row.admin_note === 'string' && row.admin_note ? row.admin_note : undefined,
    handoverDate:
      typeof row.handover_date === 'string' && row.handover_date
        ? row.handover_date
        : undefined,
    reviewedByEmail:
      typeof row.reviewed_by_email === 'string' && row.reviewed_by_email
        ? row.reviewed_by_email
        : undefined,
    reviewedAtMs: toOptionalMs(row.reviewed_at),
    handoverRecordedByEmail:
      typeof row.handover_recorded_by_email === 'string' && row.handover_recorded_by_email
        ? row.handover_recorded_by_email
        : undefined,
    handoverRecordedAtMs: toOptionalMs(row.handover_recorded_at),
    createdAtMs: toMs(row.created_at),
    updatedAtMs: toMs(row.updated_at),
  };
}

async function hydrateReportsWithSignedUrls(
  rows: Record<string, unknown>[]
): Promise<ReportItem[]> {
  const imagePaths = rows
    .map((r) => (typeof r.image_path === 'string' ? r.image_path : ''))
    .filter(Boolean);
  const signedMap = await resolveStorageUrls(imagePaths);
  return rows.map((row) => mapReportRow(row, signedMap));
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}-${ts}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function generateCaseCode(): string {
  const num = Math.floor(100 + Math.random() * 899);
  const suffix = Math.random().toString(36).slice(2, 4).toUpperCase();
  return `UNG-2026-${num}${suffix}`;
}

export function generateClaimCode(): string {
  const num = Math.floor(200 + Math.random() * 799);
  return `CLM-${num}`;
}

export async function checkIsAdmin(user: User): Promise<boolean> {
  const client = requireSupabaseClient();
  const emailVerified = Boolean(user.email_confirmed_at || user.user_metadata?.email_verified);
  if (
    (emailVerified && isDesignatedAdminEmail(user.email)) ||
    user.app_metadata?.role === 'admin' ||
    user.app_metadata?.admin === true
  ) {
    return true;
  }

  try {
    const { data, error } = await client
      .from('admin_accounts')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) return false;
    return Boolean(data);
  } catch {
    return false;
  }
}

export async function ensureUserProfile(
  user: User,
  defaultAffiliation: UserAffiliation = 'student',
  preferredDisplayName?: string
): Promise<UserProfile> {
  const client = requireSupabaseClient();
  const isAdmin = await checkIsAdmin(user);

  const metaName =
    typeof user.user_metadata?.full_name === 'string'
      ? user.user_metadata.full_name
      : typeof user.user_metadata?.name === 'string'
      ? user.user_metadata.name
      : '';

  const displayName = clampString(
    (preferredDisplayName && preferredDisplayName.trim()) ||
      metaName ||
      user.email?.split('@')[0] ||
      'Anggota UNG',
    BLUEPRINT_LIMITS.MAX_DISPLAY_NAME_LENGTH
  );
  const email = clampString(user.email || '', BLUEPRINT_LIMITS.MAX_EMAIL_LENGTH);

  const { data: existing, error: fetchError } = await client
    .from('profiles')
    .select('id, display_name, email, affiliation, role')
    .eq('id', user.id)
    .maybeSingle();

  if (fetchError) {
    throw fetchError;
  }

  const initialAffiliation: UserAffiliation = isAdmin ? defaultAffiliation : 'student';

  if (!existing) {
    const { error: insertError } = await client.from('profiles').insert({
      id: user.id,
      display_name: displayName,
      email,
      affiliation: initialAffiliation,
      role: 'member',
    });

    if (insertError) {
      throw insertError;
    }

    return {
      uid: user.id,
      displayName,
      email,
      affiliation: initialAffiliation,
      role: isAdmin ? 'admin' : 'member',
    };
  }

  const affiliationRaw = existing.affiliation;
  const affiliation: UserAffiliation =
    !isAdmin && email.toLowerCase().endsWith('@mahasiswa.ung.ac.id')
      ? 'student'
      : affiliationRaw === 'lecturer' || affiliationRaw === 'staff'
      ? affiliationRaw
      : 'student';

  return {
    uid: user.id,
    displayName: String(existing.display_name || displayName),
    email: String(existing.email || email),
    affiliation,
    role: isAdmin ? 'admin' : 'member',
  };
}

export async function updateMyDisplayName(
  uid: string,
  nextDisplayName: string
): Promise<string> {
  const client = requireSupabaseClient();
  const clean = clampString(
    nextDisplayName.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' '),
    60
  );
  if (clean.length < 2) {
    throw new Error('Nama tampilan minimal terdiri dari 2 karakter.');
  }

  const rpcRes = await client.rpc('update_my_display_name', {
    p_display_name: clean,
  });

  if (!rpcRes.error) {
    return typeof rpcRes.data === 'string' && rpcRes.data ? rpcRes.data : clean;
  }

  if (!isMigration0009MissingError(rpcRes.error)) {
    throw rpcRes.error;
  }

  const { error: directErr } = await client
    .from('profiles')
    .update({
      display_name: clean,
      updated_at: new Date().toISOString(),
    })
    .eq('id', uid);

  if (directErr) throw directErr;
  return clean;
}

const PUBLIC_REPORT_COLUMNS =
  'id, case_code, type, status, title, category, description, location, campus_area, incident_date, incident_time, image_path, handover_date, reporter_id, created_at, updated_at';

const FULL_REPORT_COLUMNS =
  'id, case_code, type, status, title, category, description, location, campus_area, incident_date, incident_time, image_path, admin_note, handover_date, reviewed_by_email, reviewed_at, resolved_by_email, resolved_at, reporter_id, created_at, updated_at';

export async function fetchPublicReports(): Promise<ReportItem[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('reports')
    .select(PUBLIC_REPORT_COLUMNS)
    .in('status', ['Pending Review', 'Active', 'Claim Submitted', 'Resolved'])
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) throw error;
  return hydrateReportsWithSignedUrls((data || []) as Record<string, unknown>[]);
}

export async function fetchMyReports(
  uid: string,
  guestOwnerToken?: string
): Promise<ReportItem[]> {
  const client = requireSupabaseClient();
  if (guestOwnerToken) {
    const { data, error } = await client.rpc('fetch_guest_my_reports', {
      p_reporter_id: uid,
      p_owner_token: guestOwnerToken,
    });
    if (error) {
      if (isMigration0009MissingError(error) || isPublicAccessBlockedError(error)) {
        return [];
      }
      throw error;
    }
    return hydrateReportsWithSignedUrls((data || []) as Record<string, unknown>[]);
  }

  const { data, error } = await client
    .from('reports')
    .select(FULL_REPORT_COLUMNS)
    .eq('reporter_id', uid)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) throw error;
  return hydrateReportsWithSignedUrls((data || []) as Record<string, unknown>[]);
}

export async function fetchAllReportsAdmin(): Promise<ReportItem[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('reports')
    .select(FULL_REPORT_COLUMNS)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) throw error;
  return hydrateReportsWithSignedUrls((data || []) as Record<string, unknown>[]);
}

export async function fetchReportPrivateDetails(
  reportId: string
): Promise<ReportPrivateDetails | null> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('report_private_details')
    .select('report_id, reporter_id, reporter_name, reporter_email, private_notes')
    .eq('report_id', reportId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    reportId: String(data.report_id ?? reportId),
    reporterId: String(data.reporter_id ?? ''),
    reporterName: String(data.reporter_name ?? ''),
    reporterEmail: String(data.reporter_email ?? ''),
    privateNotes: String(data.private_notes ?? ''),
  };
}

export interface CreateReportInput {
  reportId?: string;
  type: ReportType;
  title: string;
  category: ItemCategory;
  description: string;
  privateNotes: string;
  location: string;
  campusArea: string;
  incidentDate: string;
  incidentTime?: string;
  imagePath?: string;
  imageUrl?: string;
}

export async function createReport(
  input: CreateReportInput,
  profile: UserProfile,
  guestOwnerToken?: string
): Promise<ReportItem> {
  const client = requireSupabaseClient();
  const reportId =
    input.reportId && BLUEPRINT_LIMITS.ID_PATTERN.test(input.reportId)
      ? input.reportId
      : generateSafeId('rep');
  const caseCode = generateCaseCode();

  const title = clampString(input.title, BLUEPRINT_LIMITS.MAX_TITLE_LENGTH);
  const description = clampString(input.description, BLUEPRINT_LIMITS.MAX_DESCRIPTION_LENGTH);
  const location = clampString(input.location, BLUEPRINT_LIMITS.MAX_LOCATION_LENGTH);
  const campusArea = clampString(input.campusArea, BLUEPRINT_LIMITS.MAX_CAMPUS_AREA_LENGTH);
  const incidentDate = clampString(
    input.incidentDate,
    BLUEPRINT_LIMITS.MAX_INCIDENT_DATE_LENGTH
  );
  const incidentTime =
    input.incidentTime && input.incidentTime.trim()
      ? clampString(input.incidentTime, BLUEPRINT_LIMITS.MAX_INCIDENT_TIME_LENGTH)
      : null;
  const imagePath =
    input.imagePath && input.imagePath.trim()
      ? clampString(input.imagePath, BLUEPRINT_LIMITS.MAX_IMAGE_URL_LENGTH)
      : null;
  const privateNotes = clampString(
    input.privateNotes || '',
    BLUEPRINT_LIMITS.MAX_PRIVATE_NOTES_LENGTH
  );

  const reportPayload: Record<string, unknown> = {
    id: reportId,
    case_code: caseCode,
    type: input.type,
    status: 'Pending Review',
    title,
    category: input.category,
    description,
    location,
    campus_area: campusArea,
    incident_date: incidentDate,
    incident_time: incidentTime,
    image_path: imagePath,
    reporter_id: profile.uid,
  };
  if (guestOwnerToken) {
    reportPayload.owner_token = guestOwnerToken;
  }

  const { data: insertedReport, error: reportError } = await client
    .from('reports')
    .insert(reportPayload)
    .select(PUBLIC_REPORT_COLUMNS)
    .single();

  if (reportError || !insertedReport) {
    throw reportError || new Error('Gagal membuat laporan.');
  }

  const { error: privateError } = await client.from('report_private_details').insert({
    report_id: reportId,
    reporter_id: profile.uid,
    reporter_name: clampString(
      profile.displayName || 'Warga UNG',
      BLUEPRINT_LIMITS.MAX_DISPLAY_NAME_LENGTH
    ),
    reporter_email: clampString(profile.email || '', BLUEPRINT_LIMITS.MAX_EMAIL_LENGTH),
    private_notes: privateNotes,
  });

  if (privateError) {
    throw privateError;
  }

  const mapped = mapReportRow(insertedReport as Record<string, unknown>);
  if (input.imageUrl) {
    mapped.imageUrl = input.imageUrl;
  }
  return mapped;
}

export interface UpdateMyReportInput {
  title: string;
  category: ItemCategory;
  description: string;
  location: string;
  campusArea: string;
  incidentDate: string;
  incidentTime?: string;
  privateNotes?: string;
  currentStatus: ReportStatus;
}

export async function updateMyReport(
  reportId: string,
  input: UpdateMyReportInput,
  guestOwnerToken?: string
): Promise<ReportStatus> {
  const client = requireSupabaseClient();
  const nextStatus: ReportStatus =
    input.currentStatus === 'More Information Needed'
      ? 'Pending Review'
      : input.currentStatus;

  if (guestOwnerToken) {
    const { data, error } = await client.rpc('update_own_guest_report', {
      p_report_id: reportId,
      p_owner_token: guestOwnerToken,
      p_title: clampString(input.title, BLUEPRINT_LIMITS.MAX_TITLE_LENGTH),
      p_category: input.category,
      p_description: clampString(input.description, BLUEPRINT_LIMITS.MAX_DESCRIPTION_LENGTH),
      p_location: clampString(input.location, BLUEPRINT_LIMITS.MAX_LOCATION_LENGTH),
      p_campus_area: clampString(input.campusArea, BLUEPRINT_LIMITS.MAX_CAMPUS_AREA_LENGTH),
      p_incident_date: clampString(
        input.incidentDate,
        BLUEPRINT_LIMITS.MAX_INCIDENT_DATE_LENGTH
      ),
      p_incident_time:
        input.incidentTime !== undefined
          ? clampString(input.incidentTime, BLUEPRINT_LIMITS.MAX_INCIDENT_TIME_LENGTH)
          : null,
    });
    if (error) throw error;
    return (typeof data === 'string' && data ? data : nextStatus) as ReportStatus;
  }

  const updates: Record<string, unknown> = {
    title: clampString(input.title, BLUEPRINT_LIMITS.MAX_TITLE_LENGTH),
    category: input.category,
    description: clampString(input.description, BLUEPRINT_LIMITS.MAX_DESCRIPTION_LENGTH),
    location: clampString(input.location, BLUEPRINT_LIMITS.MAX_LOCATION_LENGTH),
    campus_area: clampString(input.campusArea, BLUEPRINT_LIMITS.MAX_CAMPUS_AREA_LENGTH),
    incident_date: clampString(
      input.incidentDate,
      BLUEPRINT_LIMITS.MAX_INCIDENT_DATE_LENGTH
    ),
    status: nextStatus,
  };

  if (input.incidentTime !== undefined) {
    updates.incident_time = clampString(
      input.incidentTime,
      BLUEPRINT_LIMITS.MAX_INCIDENT_TIME_LENGTH
    );
  }

  const { error } = await client.from('reports').update(updates).eq('id', reportId);
  if (error) throw error;

  if (
    input.privateNotes !== undefined &&
    (input.currentStatus === 'Pending Review' ||
      input.currentStatus === 'More Information Needed')
  ) {
    const { error: privError } = await client
      .from('report_private_details')
      .update({
        private_notes: clampString(
          input.privateNotes,
          BLUEPRINT_LIMITS.MAX_PRIVATE_NOTES_LENGTH
        ),
      })
      .eq('report_id', reportId);
    if (privError) throw privError;
  }

  return nextStatus;
}

export async function resolveMyReport(
  reportId: string,
  handoverDate?: string,
  guestOwnerToken?: string
): Promise<string> {
  const client = requireSupabaseClient();
  const cleanDate =
    handoverDate && /^\d{4}-\d{2}-\d{2}$/.test(handoverDate.trim())
      ? handoverDate.trim()
      : null;

  const { data, error } = await client.rpc('resolve_own_report', {
    p_report_id: reportId,
    p_owner_token: guestOwnerToken ?? null,
    p_handover_date: cleanDate,
  });

  if (error) {
    if (isMigration0009MissingError(error)) {
      throw new Error(
        'Fitur selesaikan kasus oleh pelapor belum diaktifkan di database. Jalankan migrasi supabase/migrations/0016_resolve_own_report_and_profile_name.sql di SQL Editor Supabase.'
      );
    }
    throw error;
  }

  return typeof data === 'string' && data
    ? data
    : cleanDate || new Date().toISOString().slice(0, 10);
}

export async function moderateReportAdmin(
  reportId: string,
  status: ReportStatus,
  adminNote?: string,
  handoverDate?: string,
  adminProfile?: UserProfile
): Promise<void> {
  const client = requireSupabaseClient();
  const nowIso = new Date().toISOString();
  const updates: Record<string, unknown> = {
    status,
    reviewed_by: adminProfile?.uid ?? null,
    reviewed_by_email: adminProfile?.email ?? null,
    reviewed_at: nowIso,
  };

  if (adminNote !== undefined) {
    updates.admin_note = clampString(adminNote, BLUEPRINT_LIMITS.MAX_ADMIN_NOTE_LENGTH);
  }
  if (handoverDate !== undefined && handoverDate.trim()) {
    updates.handover_date = clampString(
      handoverDate,
      BLUEPRINT_LIMITS.MAX_INCIDENT_DATE_LENGTH
    );
  }
  if (status === 'Resolved') {
    updates.resolved_by = adminProfile?.uid ?? null;
    updates.resolved_by_email = adminProfile?.email ?? null;
    updates.resolved_at = nowIso;
  }

  const { error } = await client.from('reports').update(updates).eq('id', reportId);
  if (error) throw error;
}

async function removeReportPhotoIfPresent(imagePath?: string): Promise<void> {
  if (!imagePath || !supabase || !isStorageConfigured) return;
  if (
    imagePath.startsWith('http://') ||
    imagePath.startsWith('https://') ||
    imagePath.startsWith('/src/assets/') ||
    imagePath.startsWith('/') ||
    imagePath.includes('..')
  ) {
    return;
  }
  try {
    await supabase.storage.from(SUPABASE_STORAGE_BUCKET).remove([imagePath]);
  } catch {
    // Non-fatal: database record is already deleted.
  }
}

export async function deleteMyReport(
  reportId: string,
  imagePath?: string,
  guestOwnerToken?: string
): Promise<void> {
  const client = requireSupabaseClient();
  if (guestOwnerToken) {
    const { data, error } = await client.rpc('delete_own_guest_report', {
      p_report_id: reportId,
      p_owner_token: guestOwnerToken,
    });
    if (error) throw error;
    if (!data) {
      throw new Error(
        'Laporan tidak dapat dihapus. Pastikan laporan dibuat dari perangkat ini dan belum selesai diproses.'
      );
    }
    await removeReportPhotoIfPresent(imagePath);
    return;
  }

  const { data, error } = await client
    .from('reports')
    .delete()
    .eq('id', reportId)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error(
      'Laporan tidak dapat dihapus. Pastikan laporan masih berstatus belum selesai/tanpa klaim aktif, dan migrasi 0010_reporter_delete_reports.sql sudah dijalankan di SQL Editor Supabase.'
    );
  }
  await removeReportPhotoIfPresent(imagePath);
}

export async function deleteReportAdmin(reportId: string, imagePath?: string): Promise<void> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('reports')
    .delete()
    .eq('id', reportId)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error(
      'Laporan tidak dapat dihapus oleh akun ini. Pastikan migrasi 0010_reporter_delete_reports.sql sudah dijalankan di SQL Editor Supabase.'
    );
  }
  await removeReportPhotoIfPresent(imagePath);
}

const CLAIM_COLUMNS_BASE =
  'id, claim_code, report_id, report_title, report_type, case_code, claimant_id, claimant_name, claimant_email, evidence, last_seen_context, status, admin_note, handover_date, reviewed_by_email, reviewed_at, handover_recorded_by_email, handover_recorded_at, created_at, updated_at';

const CLAIM_COLUMNS = `${CLAIM_COLUMNS_BASE}, pickup_code, pickup_code_verified_at`;

export async function fetchMyClaims(
  uid: string,
  guestOwnerToken?: string
): Promise<ClaimItem[]> {
  const client = requireSupabaseClient();
  if (guestOwnerToken) {
    const { data, error } = await client.rpc('fetch_guest_claims', {
      p_claimant_id: uid,
      p_owner_token: guestOwnerToken,
    });
    if (error) {
      if (isMigration0009MissingError(error) || isPublicAccessBlockedError(error)) {
        return [];
      }
      throw error;
    }
    return ((data || []) as Record<string, unknown>[]).map(mapClaimRow);
  }

  const primary = await client
    .from('claims')
    .select(CLAIM_COLUMNS)
    .eq('claimant_id', uid)
    .order('created_at', { ascending: false })
    .limit(100);

  let rowsData: Record<string, unknown>[] | null = primary.data as Record<string, unknown>[] | null;
  let error = primary.error;

  if (error && isMigration0009MissingError(error)) {
    const fallback = await client
      .from('claims')
      .select(CLAIM_COLUMNS_BASE)
      .eq('claimant_id', uid)
      .order('created_at', { ascending: false })
      .limit(100);
    rowsData = fallback.data as Record<string, unknown>[] | null;
    error = fallback.error;
  }

  if (error) throw error;
  return (rowsData || []).map(mapClaimRow);
}

export async function fetchAllClaimsAdmin(): Promise<ClaimItem[]> {
  const client = requireSupabaseClient();
  const primary = await client
    .from('claims')
    .select(CLAIM_COLUMNS)
    .order('created_at', { ascending: false })
    .limit(100);

  let rowsData: Record<string, unknown>[] | null = primary.data as Record<string, unknown>[] | null;
  let error = primary.error;

  if (error && isMigration0009MissingError(error)) {
    const fallback = await client
      .from('claims')
      .select(CLAIM_COLUMNS_BASE)
      .order('created_at', { ascending: false })
      .limit(100);
    rowsData = fallback.data as Record<string, unknown>[] | null;
    error = fallback.error;
  }

  if (error) throw error;
  return (rowsData || []).map(mapClaimRow);
}

export async function fetchAdminAuditLogsAdmin(): Promise<AdminAuditLogItem[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('admin_audit_logs')
    .select(
      'id, actor_email, action_type, target_type, target_id, previous_status, new_status, note, handover_date, created_at'
    )
    .order('created_at', { ascending: false })
    .limit(40);

  if (error) throw error;
  return ((data || []) as Record<string, unknown>[]).map((row) => ({
    id: Number(row.id ?? 0),
    actorEmail: String(row.actor_email ?? ''),
    actionType:
      (row.action_type as AdminAuditLogItem['actionType']) ?? 'REPORT_MODERATED',
    targetType: (row.target_type as 'report' | 'claim') ?? 'report',
    targetId: String(row.target_id ?? ''),
    previousStatus:
      typeof row.previous_status === 'string' && row.previous_status
        ? row.previous_status
        : undefined,
    newStatus: String(row.new_status ?? ''),
    note: typeof row.note === 'string' && row.note ? row.note : undefined,
    handoverDate:
      typeof row.handover_date === 'string' && row.handover_date
        ? row.handover_date
        : undefined,
    createdAtMs: toMs(row.created_at),
  }));
}

export async function submitClaim(
  report: ReportItem,
  evidence: string,
  lastSeenContext: string,
  profile: UserProfile,
  guestOwnerToken?: string
): Promise<ClaimItem> {
  if (report.type !== 'Found') {
    throw new Error('Hanya laporan barang ditemukan yang dapat diajukan klaim kepemilikan.');
  }

  const client = requireSupabaseClient();
  const claimId = generateSafeId('clm');
  const claimCode = generateClaimCode();
  const cleanEvidence = clampString(evidence, BLUEPRINT_LIMITS.MAX_EVIDENCE_LENGTH);
  const cleanContext = clampString(lastSeenContext, BLUEPRINT_LIMITS.MAX_LAST_SEEN_LENGTH);

  if (guestOwnerToken) {
    const { data, error } = await client.rpc('submit_guest_claim', {
      p_id: claimId,
      p_claim_code: claimCode,
      p_report_id: report.id,
      p_claimant_id: profile.uid,
      p_owner_token: guestOwnerToken,
      p_claimant_name: clampString(
        profile.displayName || 'Warga UNG',
        BLUEPRINT_LIMITS.MAX_DISPLAY_NAME_LENGTH
      ),
      p_claimant_email: clampString(profile.email || '', BLUEPRINT_LIMITS.MAX_EMAIL_LENGTH),
      p_evidence: cleanEvidence,
      p_last_seen_context: cleanContext || null,
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error('Gagal mengirim klaim.');
    return mapClaimRow(row as Record<string, unknown>);
  }

  const { data, error } = await client
    .from('claims')
    .insert({
      id: claimId,
      claim_code: claimCode,
      report_id: report.id,
      report_title: clampString(report.title, BLUEPRINT_LIMITS.MAX_TITLE_LENGTH),
      report_type: 'Found',
      case_code: report.caseCode,
      claimant_id: profile.uid,
      claimant_name: clampString(
        profile.displayName,
        BLUEPRINT_LIMITS.MAX_DISPLAY_NAME_LENGTH
      ),
      claimant_email: clampString(profile.email, BLUEPRINT_LIMITS.MAX_EMAIL_LENGTH),
      evidence: cleanEvidence,
      last_seen_context: cleanContext || null,
      status: 'Pending Review',
    })
    .select(CLAIM_COLUMNS_BASE)
    .single();

  if (error || !data) {
    throw error || new Error('Gagal mengirim klaim.');
  }

  return mapClaimRow(data as Record<string, unknown>);
}

export async function resubmitClaimEvidence(
  claimId: string,
  evidence: string,
  lastSeenContext: string,
  guestOwnerToken?: string
): Promise<void> {
  const client = requireSupabaseClient();
  const cleanEvidence = clampString(evidence, BLUEPRINT_LIMITS.MAX_EVIDENCE_LENGTH);
  const cleanContext = clampString(lastSeenContext, BLUEPRINT_LIMITS.MAX_LAST_SEEN_LENGTH);

  if (guestOwnerToken) {
    const { data, error } = await client.rpc('resubmit_guest_claim', {
      p_claim_id: claimId,
      p_owner_token: guestOwnerToken,
      p_evidence: cleanEvidence,
      p_last_seen_context: cleanContext || null,
    });
    if (error) throw error;
    if (!data) {
      throw new Error('Klaim tidak dapat diperbarui dari perangkat ini.');
    }
    return;
  }

  const { error } = await client
    .from('claims')
    .update({
      evidence: cleanEvidence,
      last_seen_context: cleanContext || null,
      status: 'Pending Review',
    })
    .eq('id', claimId);

  if (error) throw error;
}

export async function moderateClaimAdmin(
  claimId: string,
  reportId: string,
  nextStatus: ClaimStatus,
  adminNote?: string,
  handoverDate?: string,
  adminProfile?: UserProfile,
  pickupCodeVerified?: boolean
): Promise<{ pickupCode?: string; pickupCodeVerifiedAtMs?: number }> {
  const client = requireSupabaseClient();
  const nowIso = new Date().toISOString();

  const claimUpdate: Record<string, unknown> = {
    status: nextStatus,
    reviewed_by: adminProfile?.uid ?? null,
    reviewed_by_email: adminProfile?.email ?? null,
    reviewed_at: nowIso,
  };

  if (adminNote !== undefined) {
    claimUpdate.admin_note = clampString(
      adminNote,
      BLUEPRINT_LIMITS.MAX_ADMIN_NOTE_LENGTH
    );
  }
  if (handoverDate !== undefined && handoverDate.trim()) {
    claimUpdate.handover_date = clampString(
      handoverDate,
      BLUEPRINT_LIMITS.MAX_INCIDENT_DATE_LENGTH
    );
  }
  if (nextStatus === 'Completed') {
    claimUpdate.handover_recorded_by = adminProfile?.uid ?? null;
    claimUpdate.handover_recorded_by_email = adminProfile?.email ?? null;
    claimUpdate.handover_recorded_at = nowIso;
    if (pickupCodeVerified) {
      claimUpdate.pickup_code_verified_at = nowIso;
    }
  }

  let returnedPickupCode: string | undefined;
  let returnedVerifiedAt: number | undefined;

  let { data: updatedClaim, error: claimError } = await client
    .from('claims')
    .update(claimUpdate)
    .eq('id', claimId)
    .select('pickup_code, pickup_code_verified_at')
    .maybeSingle();

  if (claimError && isMigration0009MissingError(claimError)) {
    delete claimUpdate.pickup_code_verified_at;
    ({ error: claimError } = await client
      .from('claims')
      .update(claimUpdate)
      .eq('id', claimId));
    updatedClaim = null;
  }

  if (claimError) throw claimError;
  if (updatedClaim) {
    const rec = updatedClaim as Record<string, unknown>;
    if (typeof rec.pickup_code === 'string' && rec.pickup_code) {
      returnedPickupCode = rec.pickup_code;
    }
    returnedVerifiedAt = toOptionalMs(rec.pickup_code_verified_at);
  }

  if (nextStatus === 'Completed') {
    const reportPatch: Record<string, unknown> = {
      status: 'Resolved',
      reviewed_by: adminProfile?.uid ?? null,
      reviewed_by_email: adminProfile?.email ?? null,
      reviewed_at: nowIso,
      resolved_by: adminProfile?.uid ?? null,
      resolved_by_email: adminProfile?.email ?? null,
      resolved_at: nowIso,
    };
    if (handoverDate && handoverDate.trim()) {
      reportPatch.handover_date = clampString(
        handoverDate,
        BLUEPRINT_LIMITS.MAX_INCIDENT_DATE_LENGTH
      );
    }
    const { error: reportError } = await client
      .from('reports')
      .update(reportPatch)
      .eq('id', reportId);
    if (reportError) throw reportError;
  } else if (nextStatus === 'Approved') {
    const { error: reportError } = await client
      .from('reports')
      .update({
        status: 'Claim Submitted',
        reviewed_by: adminProfile?.uid ?? null,
        reviewed_by_email: adminProfile?.email ?? null,
        reviewed_at: nowIso,
      })
      .eq('id', reportId);
    if (reportError) throw reportError;
  } else if (nextStatus === 'Rejected') {
    const { error: reportError } = await client
      .from('reports')
      .update({
        status: 'Active',
        reviewed_by: adminProfile?.uid ?? null,
        reviewed_by_email: adminProfile?.email ?? null,
        reviewed_at: nowIso,
      })
      .eq('id', reportId);
    if (reportError) throw reportError;
  }

  return {
    pickupCode: returnedPickupCode,
    pickupCodeVerifiedAtMs: returnedVerifiedAt,
  };
}

export async function deleteClaimAdmin(claimId: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.from('claims').delete().eq('id', claimId);
  if (error) throw error;
}

// ---------- Official Campus Announcements ----------

function mapAnnouncementRow(row: Record<string, unknown>): CampusAnnouncementItem {
  const sev = row.severity;
  const severity: AnnouncementSeverity =
    sev === 'warning' || sev === 'urgent' ? sev : 'info';
  return {
    id: String(row.id ?? ''),
    title: String(row.title ?? ''),
    body: String(row.body ?? ''),
    severity,
    isActive: Boolean(row.is_active),
    expiresAtMs: toOptionalMs(row.expires_at),
    createdByEmail:
      typeof row.created_by_email === 'string' && row.created_by_email
        ? row.created_by_email
        : undefined,
    createdAtMs: toMs(row.created_at),
    updatedAtMs: toMs(row.updated_at),
  };
}

export async function fetchActiveAnnouncements(): Promise<CampusAnnouncementItem[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('campus_announcements')
    .select('id, title, body, severity, is_active, expires_at, created_by_email, created_at, updated_at')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(10);

  if (error) {
    if (isMigration0009MissingError(error)) return [];
    throw error;
  }
  const now = Date.now();
  return ((data || []) as Record<string, unknown>[])
    .map(mapAnnouncementRow)
    .filter((item) => !item.expiresAtMs || item.expiresAtMs > now);
}

export async function fetchAllAnnouncementsAdmin(): Promise<CampusAnnouncementItem[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('campus_announcements')
    .select('id, title, body, severity, is_active, expires_at, created_by_email, created_at, updated_at')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) throw error;
  return ((data || []) as Record<string, unknown>[]).map(mapAnnouncementRow);
}

export async function createAnnouncementAdmin(
  input: {
    title: string;
    body: string;
    severity: AnnouncementSeverity;
    expiresAt?: string;
  },
  adminProfile: UserProfile
): Promise<CampusAnnouncementItem> {
  const client = requireSupabaseClient();
  const cleanTitle = clampString(input.title, 120);
  const cleanBody = clampString(input.body, 600);
  if (cleanTitle.length < 3 || cleanBody.length < 5) {
    throw new Error('Judul minimal 3 karakter dan isi pengumuman minimal 5 karakter.');
  }
  const expiresIso =
    input.expiresAt && input.expiresAt.trim()
      ? new Date(`${input.expiresAt}T23:59:59Z`).toISOString()
      : null;

  const { data, error } = await client
    .from('campus_announcements')
    .insert({
      id: generateSafeId('ann'),
      title: cleanTitle,
      body: cleanBody,
      severity: input.severity,
      is_active: true,
      expires_at: expiresIso,
      created_by: adminProfile.uid,
      created_by_email: adminProfile.email,
    })
    .select('id, title, body, severity, is_active, expires_at, created_by_email, created_at, updated_at')
    .single();

  if (error || !data) throw error || new Error('Gagal membuat pengumuman.');
  return mapAnnouncementRow(data as Record<string, unknown>);
}

export async function toggleAnnouncementAdmin(id: string, isActive: boolean): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client
    .from('campus_announcements')
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

export async function deleteAnnouncementAdmin(id: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.from('campus_announcements').delete().eq('id', id);
  if (error) throw error;
}

// ---------- User Restrictions & Moderation ----------

function mapRestrictionRow(row: Record<string, unknown>): UserRestrictionItem {
  return {
    userId: String(row.user_id ?? ''),
    reason: String(row.reason ?? ''),
    blockedUntilMs: toMs(row.blocked_until),
    blockedByEmail:
      typeof row.blocked_by_email === 'string' && row.blocked_by_email
        ? row.blocked_by_email
        : undefined,
    createdAtMs: toMs(row.created_at),
    updatedAtMs: toMs(row.updated_at),
  };
}

export async function fetchMyActiveRestriction(
  uid: string
): Promise<UserRestrictionItem | null> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('user_restrictions')
    .select('user_id, reason, blocked_until, blocked_by_email, created_at, updated_at')
    .eq('user_id', uid)
    .maybeSingle();

  if (error) {
    if (isMigration0009MissingError(error)) return null;
    return null;
  }
  if (!data) return null;
  const item = mapRestrictionRow(data as Record<string, unknown>);
  return item.blockedUntilMs > Date.now() ? item : null;
}

export async function fetchManagedProfilesAdmin(): Promise<ManagedProfileItem[]> {
  const client = requireSupabaseClient();
  const [profilesRes, restrictionsRes] = await Promise.all([
    client
      .from('profiles')
      .select('id, email, display_name, affiliation, role, created_at')
      .order('created_at', { ascending: false })
      .limit(200),
    client
      .from('user_restrictions')
      .select('user_id, reason, blocked_until, blocked_by_email, created_at, updated_at'),
  ]);

  if (profilesRes.error) throw profilesRes.error;
  if (restrictionsRes.error && !isMigration0009MissingError(restrictionsRes.error)) {
    throw restrictionsRes.error;
  }

  const restrictionMap = new Map<string, UserRestrictionItem>();
  const now = Date.now();
  for (const row of (restrictionsRes.data || []) as Record<string, unknown>[]) {
    const mapped = mapRestrictionRow(row);
    if (mapped.blockedUntilMs > now) {
      restrictionMap.set(mapped.userId, mapped);
    }
  }

  return ((profilesRes.data || []) as Record<string, unknown>[]).map((row) => {
    const aff = row.affiliation;
    const affiliation: UserAffiliation =
      aff === 'lecturer' || aff === 'staff' ? aff : 'student';
    const id = String(row.id ?? '');
    return {
      id,
      email: String(row.email ?? ''),
      displayName: String(row.display_name ?? 'Pengguna UNG'),
      affiliation,
      role: row.role === 'admin' ? 'admin' : 'member',
      createdAtMs: toMs(row.created_at),
      restriction: restrictionMap.get(id),
    };
  });
}

export async function restrictUserAdmin(
  userId: string,
  days: number,
  reason: string,
  adminProfile: UserProfile
): Promise<UserRestrictionItem> {
  const client = requireSupabaseClient();
  const cleanReason = clampString(reason, 400);
  if (cleanReason.length < 3) {
    throw new Error('Alasan pembatasan minimal 3 karakter.');
  }
  const safeDays = Math.max(1, Math.min(365, Math.round(days)));
  const blockedUntilIso = new Date(Date.now() + safeDays * 86_400_000).toISOString();

  const { data, error } = await client
    .from('user_restrictions')
    .upsert(
      {
        user_id: userId,
        reason: cleanReason,
        blocked_until: blockedUntilIso,
        blocked_by: adminProfile.uid,
        blocked_by_email: adminProfile.email,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    )
    .select('user_id, reason, blocked_until, blocked_by_email, created_at, updated_at')
    .single();

  if (error || !data) throw error || new Error('Gagal membatasi akun pengguna.');
  return mapRestrictionRow(data as Record<string, unknown>);
}

export async function unrestrictUserAdmin(userId: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.from('user_restrictions').delete().eq('user_id', userId);
  if (error) throw error;
}

// ---------- Auto-Close Stale Reports ----------

export async function autoCloseStaleReportsAdmin(daysThreshold: number): Promise<number> {
  const client = requireSupabaseClient();
  const safeDays = Math.max(7, Math.min(365, Math.round(daysThreshold)));
  const { data, error } = await client.rpc('auto_close_stale_reports', {
    days_threshold: safeDays,
  });
  if (error) throw error;
  return typeof data === 'number' ? data : Number(data || 0);
}

