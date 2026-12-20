import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { formatReadableError } from '../supabase';
import {
  AdminAuditLogItem,
  AnnouncementSeverity,
  AppRoute,
  BLUEPRINT_LIMITS,
  CHAT_ROOMS,
  CLAIM_STATUS_LABELS,
  CampusAnnouncementItem,
  ChatMessageItem,
  ClaimItem,
  ClaimStatus,
  ManagedProfileItem,
  REPORT_STATUS_LABELS,
  REPORT_TYPE_LABELS,
  ReportCommentItem,
  ReportItem,
  ReportPrivateDetails,
  ReportStatus,
  UserProfile,
  getCategoryLabel,
} from '../types';
import {
  deleteChatMessage,
  deleteReportComment,
  fetchAllChatMessagesAdmin,
  fetchAllCommentsAdmin,
  isChatSchemaMissingError,
} from '../services/chatService';
import {
  autoCloseStaleReportsAdmin,
  createAnnouncementAdmin,
  deleteAnnouncementAdmin,
  fetchAllAnnouncementsAdmin,
  fetchManagedProfilesAdmin,
  isMigration0009MissingError,
  restrictUserAdmin,
  toggleAnnouncementAdmin,
  unrestrictUserAdmin,
} from '../services/supabaseService';
import { ClaimStatusTag, ReportStatusTag, ReportTypeTag } from '../components/StatusPill';

interface AdministratorDashboardProps {
  user: UserProfile;
  reports: ReportItem[];
  claims: ClaimItem[];
  auditLogs: AdminAuditLogItem[];
  loadPrivateDetails: (reportId: string) => Promise<ReportPrivateDetails | null>;
  onNavigate: (route: AppRoute) => void;
  onUpdateReportStatus: (
    reportId: string,
    status: ReportStatus,
    adminNote?: string,
    handoverDate?: string
  ) => Promise<void>;
  onModerateClaim: (
    claimId: string,
    reportId: string,
    nextStatus: ClaimStatus,
    adminNote?: string,
    handoverDate?: string,
    pickupCodeVerified?: boolean
  ) => Promise<void>;
  onDeleteReport: (reportId: string) => Promise<void>;
  onDeleteClaim: (claimId: string) => Promise<void>;
  onAutoCloseStaleReports?: (daysThreshold: number) => Promise<number>;
  onAnnouncementsChanged?: () => void;
}

interface PendingDeleteTarget {
  kind: 'report' | 'claim' | 'chat' | 'comment' | 'announcement';
  id: string;
  label: string;
  detail?: string;
}

const SEVERITY_META: Record<AnnouncementSeverity, { label: string; badgeClass: string }> = {
  info: {
    label: 'Informasi',
    badgeClass: 'bg-sky-tint/40 text-light-primary border-light-primary/25',
  },
  warning: {
    label: 'Peringatan',
    badgeClass: 'bg-amber-100/80 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border-amber-300/70 dark:border-amber-700/60',
  },
  urgent: {
    label: 'Mendesak',
    badgeClass: 'bg-light-error-container/70 text-light-error border-light-error/30',
  },
};

function formatDateMs(ms: number): string {
  return new Date(ms).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTimeMs(ms: number): string {
  return new Date(ms).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatAuditStatus(targetType: 'report' | 'claim', status: string): string {
  if (status === 'Deleted') return 'Dihapus';
  if (targetType === 'claim') {
    return CLAIM_STATUS_LABELS[status as ClaimStatus] || status;
  }
  return REPORT_STATUS_LABELS[status as ReportStatus] || status;
}

export const AdministratorDashboard: React.FC<AdministratorDashboardProps> = ({
  user,
  reports,
  claims,
  auditLogs,
  loadPrivateDetails,
  onNavigate,
  onUpdateReportStatus,
  onModerateClaim,
  onDeleteReport,
  onDeleteClaim,
  onAutoCloseStaleReports,
  onAnnouncementsChanged,
}) => {
  const [activeTab, setActiveTab] = useState<
    'reports' | 'claims' | 'community' | 'announcements' | 'users' | 'audit'
  >('reports');

  const [claimStatusFilter, setClaimStatusFilter] = useState('');
  const [activeClaim, setActiveClaim] = useState<ClaimItem | null>(null);
  const [claimPrivateNotes, setClaimPrivateNotes] = useState('');
  const [claimAdminNote, setClaimAdminNote] = useState('');
  const [claimPickupCodeInput, setClaimPickupCodeInput] = useState('');
  const [handoverDate, setHandoverDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [reportStatusFilter, setReportStatusFilter] = useState('');
  const [reportTypeFilter, setReportTypeFilter] = useState('');
  const [activeReport, setActiveReport] = useState<ReportItem | null>(null);
  const [reportPrivate, setReportPrivate] = useState<ReportPrivateDetails | null>(null);
  const [loadingPrivate, setLoadingPrivate] = useState(false);
  const [reportAdminNote, setReportAdminNote] = useState('');
  const [reportHandoverDate, setReportHandoverDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [staleDays, setStaleDays] = useState<30 | 60 | 90>(60);
  const [showAutoCloseConfirm, setShowAutoCloseConfirm] = useState(false);

  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [reportComments, setReportComments] = useState<ReportCommentItem[]>([]);
  const [loadingCommunity, setLoadingCommunity] = useState(false);
  const [communityLoaded, setCommunityLoaded] = useState(false);
  const [communitySchemaMissing, setCommunitySchemaMissing] = useState(false);
  const [communityError, setCommunityError] = useState<string | null>(null);

  const [announcements, setAnnouncements] = useState<CampusAnnouncementItem[]>([]);
  const [loadingAnnouncements, setLoadingAnnouncements] = useState(false);
  const [announcementsLoaded, setAnnouncementsLoaded] = useState(false);
  const [announcementsSchemaMissing, setAnnouncementsSchemaMissing] = useState(false);
  const [announcementsError, setAnnouncementsError] = useState<string | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSeverity, setAnnSeverity] = useState<AnnouncementSeverity>('info');
  const [annExpiresAt, setAnnExpiresAt] = useState('');

  const [managedProfiles, setManagedProfiles] = useState<ManagedProfileItem[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [restrictTarget, setRestrictTarget] = useState<ManagedProfileItem | null>(null);
  const [restrictDays, setRestrictDays] = useState<1 | 3 | 7 | 30>(7);
  const [restrictReason, setRestrictReason] = useState('');

  const [pendingDelete, setPendingDelete] = useState<PendingDeleteTarget | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadCommunityData = useCallback(async () => {
    setLoadingCommunity(true);
    setCommunityError(null);
    setCommunitySchemaMissing(false);
    try {
      const [msgs, cmts] = await Promise.all([
        fetchAllChatMessagesAdmin(80),
        fetchAllCommentsAdmin(80),
      ]);
      setChatMessages(msgs);
      setReportComments(cmts);
      setCommunityLoaded(true);
    } catch (err) {
      if (isChatSchemaMissingError(err)) {
        setCommunitySchemaMissing(true);
      } else {
        setCommunityError(formatReadableError(err));
      }
    } finally {
      setLoadingCommunity(false);
    }
  }, []);

  const loadAnnouncementsData = useCallback(async () => {
    setLoadingAnnouncements(true);
    setAnnouncementsError(null);
    setAnnouncementsSchemaMissing(false);
    try {
      const list = await fetchAllAnnouncementsAdmin();
      setAnnouncements(list);
      setAnnouncementsLoaded(true);
    } catch (err) {
      if (isMigration0009MissingError(err)) {
        setAnnouncementsSchemaMissing(true);
      } else {
        setAnnouncementsError(formatReadableError(err));
      }
    } finally {
      setLoadingAnnouncements(false);
    }
  }, []);

  const loadUsersData = useCallback(async () => {
    setLoadingUsers(true);
    setUsersError(null);
    try {
      const list = await fetchManagedProfilesAdmin();
      setManagedProfiles(list);
      setUsersLoaded(true);
    } catch (err) {
      setUsersError(formatReadableError(err));
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  useEffect(() => {
    if (user.role !== 'admin') return;
    if (activeTab === 'community' && !communityLoaded && !loadingCommunity) {
      void loadCommunityData();
    } else if (
      activeTab === 'announcements' &&
      !announcementsLoaded &&
      !loadingAnnouncements
    ) {
      void loadAnnouncementsData();
    } else if (activeTab === 'users' && !usersLoaded && !loadingUsers) {
      void loadUsersData();
    }
  }, [
    activeTab,
    announcementsLoaded,
    communityLoaded,
    loadAnnouncementsData,
    loadCommunityData,
    loadUsersData,
    loadingAnnouncements,
    loadingCommunity,
    loadingUsers,
    user.role,
    usersLoaded,
  ]);

  const pendingReportsCount = useMemo(
    () =>
      reports.filter(
        (r) => r.status === 'Pending Review' || r.status === 'More Information Needed'
      ).length,
    [reports]
  );

  const activeReportsCount = useMemo(
    () =>
      reports.filter((r) => r.status === 'Active' || r.status === 'Claim Submitted').length,
    [reports]
  );

  const pendingClaimsCount = useMemo(
    () =>
      claims.filter(
        (c) => c.status === 'Pending Review' || c.status === 'More Information Needed'
      ).length,
    [claims]
  );

  const completedHandoversCount = useMemo(
    () => claims.filter((c) => c.status === 'Completed').length,
    [claims]
  );

  const staleReportsCount = useMemo(() => {
    const cutoffMs = Date.now() - staleDays * 86_400_000;
    return reports.filter(
      (r) =>
        (r.status === 'Pending Review' ||
          r.status === 'More Information Needed' ||
          r.status === 'Active') &&
        r.updatedAtMs < cutoffMs
    ).length;
  }, [reports, staleDays]);

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      const okS = !reportStatusFilter || r.status === reportStatusFilter;
      const okT = !reportTypeFilter || r.type === reportTypeFilter;
      return okS && okT;
    });
  }, [reports, reportStatusFilter, reportTypeFilter]);

  const filteredClaims = useMemo(() => {
    return claims.filter((c) => !claimStatusFilter || c.status === claimStatusFilter);
  }, [claims, claimStatusFilter]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return managedProfiles;
    return managedProfiles.filter(
      (p) => p.displayName.toLowerCase().includes(q) || p.email.toLowerCase().includes(q)
    );
  }, [managedProfiles, userSearch]);

  if (user.role !== 'admin') {
    return (
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-10 flex items-center justify-center">
        <article className="w-full rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 sm:p-8 shadow-sm flex flex-col gap-5">
          <div className="w-12 h-12 rounded-full bg-light-error-container/60 text-light-error flex items-center justify-center">
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
              admin_panel_settings
            </span>
          </div>
          <div className="flex flex-col gap-2">
            <h1 className="font-headline text-headline-lg text-light-on-surface">
              Panel Administrator tidak tersedia
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
              Akun Anda (<span className="font-mono text-mono-sm text-light-on-surface">{user.email}</span>) saat ini belum memiliki izin administrator. Moderasi laporan dan pencatatan serah terima dibatasi hanya untuk akun yang diotorisasi melalui kebijakan Row Level Security Supabase.
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="px-5 py-2.5 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container transition-colors"
            >
              Kembali ke Beranda
            </button>
          </div>
        </article>
      </main>
    );
  }

  const openReportReview = async (rep: ReportItem) => {
    setActiveReport(rep);
    setReportAdminNote(rep.adminNote || '');
    setReportHandoverDate(rep.handoverDate || new Date().toISOString().slice(0, 10));
    setReportPrivate(null);
    setLoadingPrivate(true);
    setActionError(null);
    try {
      const details = await loadPrivateDetails(rep.id);
      setReportPrivate(details);
    } catch {
      setReportPrivate(null);
    } finally {
      setLoadingPrivate(false);
    }
  };

  const handleReportDecision = async (
    nextStatus: ReportStatus,
    defaultNote: string,
    includeHandover?: boolean
  ) => {
    if (!activeReport) return;
    setBusyAction(true);
    setActionError(null);
    try {
      await onUpdateReportStatus(
        activeReport.id,
        nextStatus,
        reportAdminNote.trim() || defaultNote,
        includeHandover ? reportHandoverDate : undefined
      );
      setFeedback(
        `Status laporan #${activeReport.caseCode} diperbarui menjadi "${REPORT_STATUS_LABELS[nextStatus]}".`
      );
      setActiveReport(null);
    } catch (err) {
      setActionError(formatReadableError(err));
    } finally {
      setBusyAction(false);
    }
  };

  const openClaimReview = async (claim: ClaimItem) => {
    setActiveClaim(claim);
    setClaimAdminNote(claim.adminNote || '');
    setClaimPickupCodeInput('');
    setHandoverDate(claim.handoverDate || new Date().toISOString().slice(0, 10));
    setClaimPrivateNotes('Memuat catatan verifikasi privat...');
    setActionError(null);
    try {
      const details = await loadPrivateDetails(claim.reportId);
      setClaimPrivateNotes(
        details?.privateNotes || 'Tidak ada catatan verifikasi privat pada laporan ini.'
      );
    } catch {
      setClaimPrivateNotes('Tidak dapat memuat catatan privat untuk laporan ini.');
    }
  };

  const handleClaimDecision = async (
    nextStatus: ClaimStatus,
    defaultNote: string,
    includeHandover?: boolean
  ) => {
    if (!activeClaim) return;
    if (includeHandover && !handoverDate) {
      setActionError('Pilih tanggal serah terima terlebih dahulu sebelum menandai Selesai.');
      return;
    }

    let pickupCodeVerified = false;
    if (includeHandover && activeClaim.pickupCode && !activeClaim.pickupCodeVerifiedAtMs) {
      const expected = activeClaim.pickupCode.trim().toUpperCase();
      const entered = claimPickupCodeInput.trim().toUpperCase();
      if (!entered || entered !== expected) {
        setActionError(
          'Kode ambil yang dimasukkan tidak cocok. Minta pengklaim menunjukkan kode ambil atau QR di halaman Klaim Saya.'
        );
        return;
      }
      pickupCodeVerified = true;
    }

    setBusyAction(true);
    setActionError(null);
    try {
      await onModerateClaim(
        activeClaim.id,
        activeClaim.reportId,
        nextStatus,
        claimAdminNote.trim() || defaultNote,
        includeHandover ? handoverDate : undefined,
        pickupCodeVerified || Boolean(activeClaim.pickupCodeVerifiedAtMs)
      );
      setFeedback(
        `Status klaim #${activeClaim.claimCode} diperbarui menjadi "${CLAIM_STATUS_LABELS[nextStatus]}".`
      );
      setActiveClaim(null);
    } catch (err) {
      setActionError(formatReadableError(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleQuickApproveReport = async (rep: ReportItem) => {
    setBusyAction(true);
    setActionError(null);
    try {
      await onUpdateReportStatus(
        rep.id,
        'Active',
        rep.adminNote?.trim() || 'Telah ditinjau dan disetujui oleh administrator.'
      );
      setFeedback(`Laporan #${rep.caseCode} berhasil di-ACC dan dipublikasikan.`);
    } catch (err) {
      setFeedback(null);
      setActionError(formatReadableError(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleQuickApproveClaim = async (claim: ClaimItem) => {
    setBusyAction(true);
    setActionError(null);
    try {
      await onModerateClaim(
        claim.id,
        claim.reportId,
        'Approved',
        claim.adminNote?.trim() ||
          'Bukti kepemilikan telah diverifikasi dan disetujui administrator.'
      );
      setFeedback(`Klaim #${claim.claimCode} berhasil di-ACC.`);
    } catch (err) {
      setFeedback(null);
      setActionError(formatReadableError(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmAutoClose = async () => {
    setBusyAction(true);
    setActionError(null);
    try {
      const closedCount = onAutoCloseStaleReports
        ? await onAutoCloseStaleReports(staleDays)
        : await autoCloseStaleReportsAdmin(staleDays);
      setShowAutoCloseConfirm(false);
      setFeedback(
        closedCount > 0
          ? `${closedCount} laporan lama (lebih dari ${staleDays} hari) berhasil ditutup otomatis.`
          : `Tidak ada laporan lama (lebih dari ${staleDays} hari) yang perlu ditutup.`
      );
    } catch (err) {
      if (isMigration0009MissingError(err)) {
        setActionError(
          'Fungsi penutupan otomatis belum tersedia. Jalankan migrasi 0009_improvements_pack.sql di SQL Editor Supabase terlebih dahulu.'
        );
      } else {
        setActionError(formatReadableError(err));
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    setActionError(null);
    setAnnouncementsError(null);
    try {
      const created = await createAnnouncementAdmin(
        {
          title: annTitle,
          body: annBody,
          severity: annSeverity,
          expiresAt: annExpiresAt || undefined,
        },
        user
      );
      setAnnouncements((prev) => [created, ...prev]);
      setAnnTitle('');
      setAnnBody('');
      setAnnSeverity('info');
      setAnnExpiresAt('');
      setFeedback(`Pengumuman "${created.title}" berhasil dipublikasikan.`);
      onAnnouncementsChanged?.();
    } catch (err) {
      if (isMigration0009MissingError(err)) {
        setAnnouncementsSchemaMissing(true);
      } else {
        setAnnouncementsError(formatReadableError(err));
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleAnnouncement = async (item: CampusAnnouncementItem) => {
    setBusyAction(true);
    setAnnouncementsError(null);
    try {
      const nextActive = !item.isActive;
      await toggleAnnouncementAdmin(item.id, nextActive);
      setAnnouncements((prev) =>
        prev.map((a) => (a.id === item.id ? { ...a, isActive: nextActive } : a))
      );
      setFeedback(
        `Pengumuman "${item.title}" ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}.`
      );
      onAnnouncementsChanged?.();
    } catch (err) {
      setAnnouncementsError(formatReadableError(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleSubmitRestriction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restrictTarget) return;
    setBusyAction(true);
    setActionError(null);
    try {
      const created = await restrictUserAdmin(
        restrictTarget.id,
        restrictDays,
        restrictReason,
        user
      );
      setManagedProfiles((prev) =>
        prev.map((p) => (p.id === restrictTarget.id ? { ...p, restriction: created } : p))
      );
      setFeedback(
        `Akun ${restrictTarget.displayName} dibatasi sementara selama ${restrictDays} hari.`
      );
      setRestrictTarget(null);
      setRestrictReason('');
    } catch (err) {
      if (isMigration0009MissingError(err)) {
        setActionError(
          'Tabel pembatasan pengguna belum tersedia. Jalankan migrasi 0009_improvements_pack.sql di SQL Editor Supabase terlebih dahulu.'
        );
      } else {
        setActionError(formatReadableError(err));
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleLiftRestriction = async (profile: ManagedProfileItem) => {
    setBusyAction(true);
    setUsersError(null);
    try {
      await unrestrictUserAdmin(profile.id);
      setManagedProfiles((prev) =>
        prev.map((p) => (p.id === profile.id ? { ...p, restriction: undefined } : p))
      );
      setFeedback(`Blokir sementara untuk ${profile.displayName} telah dicabut.`);
    } catch (err) {
      setUsersError(formatReadableError(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setBusyAction(true);
    setActionError(null);
    try {
      if (pendingDelete.kind === 'report') {
        await onDeleteReport(pendingDelete.id);
        if (activeReport?.id === pendingDelete.id) setActiveReport(null);
        setFeedback(`Laporan "${pendingDelete.label}" telah dihapus.`);
      } else if (pendingDelete.kind === 'claim') {
        await onDeleteClaim(pendingDelete.id);
        if (activeClaim?.id === pendingDelete.id) setActiveClaim(null);
        setFeedback(`Klaim "${pendingDelete.label}" telah dihapus.`);
      } else if (pendingDelete.kind === 'chat') {
        await deleteChatMessage(pendingDelete.id);
        setChatMessages((prev) => prev.filter((m) => m.id !== pendingDelete.id));
        setFeedback('Pesan room chat berhasil dihapus.');
      } else if (pendingDelete.kind === 'comment') {
        await deleteReportComment(pendingDelete.id);
        setReportComments((prev) => prev.filter((c) => c.id !== pendingDelete.id));
        setFeedback('Komentar laporan berhasil dihapus.');
      } else if (pendingDelete.kind === 'announcement') {
        await deleteAnnouncementAdmin(pendingDelete.id);
        setAnnouncements((prev) => prev.filter((a) => a.id !== pendingDelete.id));
        setFeedback(`Pengumuman "${pendingDelete.label}" berhasil dihapus.`);
        onAnnouncementsChanged?.();
      }
      setPendingDelete(null);
    } catch (err) {
      setActionError(formatReadableError(err));
    } finally {
      setBusyAction(false);
    }
  };

  const roomLabelMap = new Map(CHAT_ROOMS.map((room) => [room.id, room.label]));
  const reportTitleMap = new Map(
    reports.map((rep) => [rep.id, `${rep.title} (#${rep.caseCode})`])
  );

  return (
    <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-body text-label-sm text-light-primary">
            Konsol Staf Berwenang
          </span>
          <h1 className="font-headline text-display-lg-mobile lg:text-headline-lg text-light-on-surface">
            Panel Administrator
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Moderasi laporan masuk, verifikasi bukti klaim privat, dan catat serah terima barang lengkap dengan jejak tindakan.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="font-body text-label-md text-light-primary hover:underline whitespace-nowrap"
        >
          Kembali ke Aplikasi Publik
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-lg bg-sky-tint/40 border border-light-primary/30 px-4 py-3 flex items-center justify-between gap-3"
        >
          <span className="font-body text-body-sm text-light-on-surface">{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-body text-label-sm text-light-primary hover:underline"
          >
            Tutup
          </button>
        </div>
      )}

      {actionError &&
        !activeReport &&
        !activeClaim &&
        !pendingDelete &&
        !showAutoCloseConfirm &&
        !restrictTarget && (
        <div
          role="alert"
          className="rounded-lg bg-light-error-container/50 border border-light-error/30 px-4 py-3 flex items-center justify-between gap-3"
        >
          <span className="font-body text-body-sm text-light-error">{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="font-body text-label-sm text-light-error hover:underline"
          >
            Tutup
          </button>
        </div>
      )}

      <section
        aria-label="Ringkasan administrator"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 flex flex-col gap-1">
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Laporan menunggu tinjauan
          </span>
          <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
            {pendingReportsCount}
          </span>
        </article>

        <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 flex flex-col gap-1">
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Laporan aktif
          </span>
          <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
            {activeReportsCount}
          </span>
        </article>

        <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 flex flex-col gap-1">
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Klaim tertunda
          </span>
          <span className="font-headline text-headline-lg text-light-primary tabular-nums">
            {pendingClaimsCount}
          </span>
        </article>

        <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 flex flex-col gap-1">
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Serah terima selesai
          </span>
          <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
            {completedHandoversCount}
          </span>
        </article>
      </section>

      <div
        role="tablist"
        aria-label="Antrean administrasi"
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-light-surface-container border border-light-outline-variant/60 self-start"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'reports'}
          onClick={() => setActiveTab('reports')}
          className={`px-4 py-2 rounded-md font-body text-label-md transition-colors whitespace-nowrap ${
            activeTab === 'reports'
              ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          Tinjauan Laporan ({reports.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'claims'}
          onClick={() => setActiveTab('claims')}
          className={`px-4 py-2 rounded-md font-body text-label-md transition-colors whitespace-nowrap ${
            activeTab === 'claims'
              ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          Klaim &amp; Serah Terima ({claims.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'community'}
          onClick={() => setActiveTab('community')}
          className={`px-4 py-2 rounded-md font-body text-label-md transition-colors whitespace-nowrap ${
            activeTab === 'community'
              ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          Chat &amp; Komentar
          {communityLoaded ? ` (${chatMessages.length + reportComments.length})` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'announcements'}
          onClick={() => setActiveTab('announcements')}
          className={`px-4 py-2 rounded-md font-body text-label-md transition-colors whitespace-nowrap ${
            activeTab === 'announcements'
              ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          Pengumuman
          {announcementsLoaded ? ` (${announcements.length})` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'users'}
          onClick={() => setActiveTab('users')}
          className={`px-4 py-2 rounded-md font-body text-label-md transition-colors whitespace-nowrap ${
            activeTab === 'users'
              ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          Pengguna
          {usersLoaded ? ` (${managedProfiles.length})` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'audit'}
          onClick={() => setActiveTab('audit')}
          className={`px-4 py-2 rounded-md font-body text-label-md transition-colors whitespace-nowrap ${
            activeTab === 'audit'
              ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          Log Audit ({auditLogs.length})
        </button>
      </div>

      {activeTab === 'reports' ? (
        <section className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 overflow-hidden">
          <div className="p-4 sm:p-6 border-b border-light-outline-variant/50 flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Antrean Moderasi Laporan
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={reportStatusFilter}
                onChange={(e) => setReportStatusFilter(e.target.value)}
                aria-label="Filter laporan berdasarkan status"
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm py-2 px-3"
              >
                <option value="">Semua status</option>
                <option value="Pending Review">{REPORT_STATUS_LABELS['Pending Review']}</option>
                <option value="More Information Needed">
                  {REPORT_STATUS_LABELS['More Information Needed']}
                </option>
                <option value="Active">{REPORT_STATUS_LABELS.Active}</option>
                <option value="Claim Submitted">{REPORT_STATUS_LABELS['Claim Submitted']}</option>
                <option value="Resolved">{REPORT_STATUS_LABELS.Resolved}</option>
                <option value="Rejected">{REPORT_STATUS_LABELS.Rejected}</option>
              </select>
              <select
                value={reportTypeFilter}
                onChange={(e) => setReportTypeFilter(e.target.value)}
                aria-label="Filter laporan berdasarkan jenis"
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm py-2 px-3"
              >
                <option value="">Semua jenis</option>
                <option value="Found">{REPORT_TYPE_LABELS.Found}</option>
                <option value="Lost">{REPORT_TYPE_LABELS.Lost}</option>
              </select>
            </div>
          </div>

          <div className="px-4 sm:px-6 py-3.5 border-b border-light-outline-variant/50 bg-light-surface-container-low/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="material-symbols-outlined text-[20px] text-light-primary shrink-0"
                aria-hidden="true"
              >
                auto_delete
              </span>
              <p className="font-body text-body-sm text-light-on-surface">
                Tutup otomatis laporan yang belum selesai lebih dari{' '}
                <strong className="font-semibold">{staleDays} hari</strong>:{' '}
                <span className="font-mono text-mono-sm text-light-primary font-semibold">
                  {staleReportsCount} laporan
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={staleDays}
                onChange={(e) => setStaleDays(Number(e.target.value) as 30 | 60 | 90)}
                aria-label="Batas umur laporan lama"
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm py-1.5 px-2.5"
              >
                <option value={30}>&gt; 30 hari</option>
                <option value={60}>&gt; 60 hari</option>
                <option value={90}>&gt; 90 hari</option>
              </select>
              <button
                type="button"
                disabled={busyAction || staleReportsCount === 0}
                onClick={() => {
                  setActionError(null);
                  setShowAutoCloseConfirm(true);
                }}
                className="px-3.5 py-1.5 min-h-[38px] rounded-md border border-light-primary/40 bg-light-surface-container-lowest text-light-primary font-body text-label-sm hover:bg-sky-tint/30 disabled:opacity-50 whitespace-nowrap"
              >
                Tutup Kasus Lama
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant/50 bg-light-surface-container-low text-light-on-surface-variant font-body text-label-sm">
                  <th className="py-3 px-4">Kasus / Barang</th>
                  <th className="py-3 px-4">Jenis</th>
                  <th className="py-3 px-4">Lokasi &amp; Tanggal</th>
                  <th className="py-3 px-4">Status &amp; Peninjau Terakhir</th>
                  <th className="py-3 px-4 text-right">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/40 font-body text-body-sm">
                {filteredReports.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 px-4 text-center text-light-on-surface-variant"
                    >
                      Tidak ada laporan yang cocok dengan filter yang dipilih.
                    </td>
                  </tr>
                ) : (
                  filteredReports.map((rep) => (
                    <tr key={rep.id} className="hover:bg-light-surface-container-low/50">
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-light-on-surface">{rep.title}</div>
                        <div className="font-mono text-mono-sm text-light-on-surface-variant">
                          #{rep.caseCode} · {getCategoryLabel(rep.category)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <ReportTypeTag type={rep.type} />
                      </td>
                      <td className="py-3.5 px-4 tabular-nums">
                        <div>{rep.location}</div>
                        <div className="text-light-on-surface-variant">{rep.incidentDate}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <ReportStatusTag status={rep.status} />
                        {rep.reviewedByEmail && (
                          <div className="font-mono text-mono-sm text-light-on-surface-variant mt-1">
                            Oleh {rep.reviewedByEmail}
                            {rep.reviewedAtMs ? ` · ${formatDateTimeMs(rep.reviewedAtMs)}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          {(rep.status === 'Pending Review' ||
                            rep.status === 'More Information Needed') && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleQuickApproveReport(rep)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] rounded-md bg-light-primary text-light-on-primary font-body text-label-sm whitespace-nowrap hover:bg-light-primary-container disabled:opacity-60"
                            >
                              <span
                                className="material-symbols-outlined text-[16px]"
                                aria-hidden="true"
                              >
                                check_circle
                              </span>
                              ACC
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openReportReview(rep)}
                            className="px-3 py-1.5 min-h-[38px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-sm whitespace-nowrap hover:bg-light-surface-container-low"
                          >
                            Tinjau
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => {
                              setActionError(null);
                              setPendingDelete({
                                kind: 'report',
                                id: rep.id,
                                label: `${rep.title} (#${rep.caseCode})`,
                                detail:
                                  'Menghapus laporan juga akan menghapus detail privat, komentar, dan klaim yang terkait secara permanen.',
                              });
                            }}
                            aria-label={`Hapus laporan ${rep.title}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] rounded-md border border-light-error/40 text-light-error font-body text-label-sm whitespace-nowrap hover:bg-light-error-container/30 disabled:opacity-60"
                          >
                            <span
                              className="material-symbols-outlined text-[16px]"
                              aria-hidden="true"
                            >
                              delete
                            </span>
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : activeTab === 'claims' ? (
        <section className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 overflow-hidden">
          <div className="p-4 sm:p-6 border-b border-light-outline-variant/50 flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Antrean Klaim &amp; Serah Terima
            </h2>
            <select
              value={claimStatusFilter}
              onChange={(e) => setClaimStatusFilter(e.target.value)}
              aria-label="Filter klaim berdasarkan status"
              className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm py-2 px-3"
            >
              <option value="">Semua status</option>
              <option value="Pending Review">{CLAIM_STATUS_LABELS['Pending Review']}</option>
              <option value="More Information Needed">
                {CLAIM_STATUS_LABELS['More Information Needed']}
              </option>
              <option value="Approved">{CLAIM_STATUS_LABELS.Approved}</option>
              <option value="Rejected">{CLAIM_STATUS_LABELS.Rejected}</option>
              <option value="Completed">{CLAIM_STATUS_LABELS.Completed}</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant/50 bg-light-surface-container-low text-light-on-surface-variant font-body text-label-sm">
                  <th className="py-3 px-4">Kasus / Barang</th>
                  <th className="py-3 px-4">Diajukan</th>
                  <th className="py-3 px-4">Tanggal Serah Terima</th>
                  <th className="py-3 px-4">Status &amp; Ditinjau Oleh</th>
                  <th className="py-3 px-4 text-right">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/40 font-body text-body-sm">
                {filteredClaims.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 px-4 text-center text-light-on-surface-variant"
                    >
                      Tidak ada klaim yang cocok dengan filter yang dipilih.
                    </td>
                  </tr>
                ) : (
                  filteredClaims.map((claim) => (
                    <tr key={claim.id} className="hover:bg-light-surface-container-low/50">
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-light-on-surface">
                          {claim.reportTitle}
                        </div>
                        <div className="font-mono text-mono-sm text-light-on-surface-variant">
                          Klaim #{claim.claimCode} · {claim.claimantName}
                        </div>
                        {claim.pickupCode && (
                          <div className="mt-1 inline-flex items-center gap-1 rounded border border-light-primary/25 bg-sky-tint/30 px-2 py-0.5 font-mono text-[11px] font-semibold text-light-primary">
                            <span
                              className="material-symbols-outlined text-[13px]"
                              aria-hidden="true"
                            >
                              qr_code_2
                            </span>
                            {claim.pickupCode}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 tabular-nums">
                        {formatDateMs(claim.createdAtMs)}
                      </td>
                      <td className="py-3.5 px-4 tabular-nums">
                        <div>{claim.handoverDate || '—'}</div>
                        {claim.handoverRecordedByEmail && (
                          <div className="font-mono text-mono-sm text-light-on-surface-variant">
                            {claim.handoverRecordedByEmail}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <ClaimStatusTag status={claim.status} />
                        {claim.reviewedByEmail && (
                          <div className="font-mono text-mono-sm text-light-on-surface-variant mt-1">
                            Oleh {claim.reviewedByEmail}
                            {claim.reviewedAtMs ? ` · ${formatDateTimeMs(claim.reviewedAtMs)}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          {(claim.status === 'Pending Review' ||
                            claim.status === 'More Information Needed') && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleQuickApproveClaim(claim)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] rounded-md bg-light-primary text-light-on-primary font-body text-label-sm whitespace-nowrap hover:bg-light-primary-container disabled:opacity-60"
                            >
                              <span
                                className="material-symbols-outlined text-[16px]"
                                aria-hidden="true"
                              >
                                check_circle
                              </span>
                              ACC
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openClaimReview(claim)}
                            className="px-3 py-1.5 min-h-[38px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-sm whitespace-nowrap hover:bg-light-surface-container-low"
                          >
                            Tinjau
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => {
                              setActionError(null);
                              setPendingDelete({
                                kind: 'claim',
                                id: claim.id,
                                label: `${claim.reportTitle} (#${claim.claimCode})`,
                                detail:
                                  'Klaim kepemilikan ini akan dihapus permanen dari daftar moderasi.',
                              });
                            }}
                            aria-label={`Hapus klaim ${claim.claimCode}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] rounded-md border border-light-error/40 text-light-error font-body text-label-sm whitespace-nowrap hover:bg-light-error-container/30 disabled:opacity-60"
                          >
                            <span
                              className="material-symbols-outlined text-[16px]"
                              aria-hidden="true"
                            >
                              delete
                            </span>
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : activeTab === 'community' ? (
        <section className="flex flex-col gap-6">
          <div className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Moderasi Room Chat &amp; Komentar
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Hapus pesan room chat atau komentar laporan yang melanggar aturan komunitas kampus.
              </p>
            </div>
            <button
              type="button"
              disabled={loadingCommunity}
              onClick={() => void loadCommunityData()}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-sm hover:bg-light-surface-container-low disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                refresh
              </span>
              {loadingCommunity ? 'Memuat...' : 'Muat Ulang'}
            </button>
          </div>

          {communitySchemaMissing ? (
            <div className="rounded-xl bg-sky-tint/30 border border-light-primary/30 p-5 font-body text-body-sm text-light-on-surface">
              Tabel chat dan komentar belum tersedia di basis data Supabase Anda. Jalankan migrasi{' '}
              <span className="font-mono text-mono-sm">0006_chat_and_comments.sql</span> di SQL
              Editor Supabase terlebih dahulu untuk mengaktifkan moderasi chat.
            </div>
          ) : communityError ? (
            <div
              role="alert"
              className="rounded-xl bg-light-error-container/50 border border-light-error/30 p-5 font-body text-body-sm text-light-error"
            >
              {communityError}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-light-outline-variant/50 flex items-center justify-between gap-2">
                  <h3 className="font-headline text-headline-sm text-light-on-surface">
                    Pesan Room Chat ({chatMessages.length})
                  </h3>
                </div>
                <div className="divide-y divide-light-outline-variant/40 max-h-[460px] overflow-y-auto">
                  {loadingCommunity && chatMessages.length === 0 ? (
                    <div className="p-6 text-center font-body text-body-sm text-light-on-surface-variant">
                      Memuat pesan chat...
                    </div>
                  ) : chatMessages.length === 0 ? (
                    <div className="p-6 text-center font-body text-body-sm text-light-on-surface-variant">
                      Belum ada pesan di room chat.
                    </div>
                  ) : (
                    chatMessages.map((msg) => (
                      <article
                        key={msg.id}
                        className="p-4 flex items-start justify-between gap-3 hover:bg-light-surface-container-low/50"
                      >
                        <div className="min-w-0 flex-1 flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-body text-label-sm text-light-on-surface">
                              {msg.senderName}
                            </span>
                            <span className="font-mono text-mono-sm text-light-primary">
                              {roomLabelMap.get(msg.roomId) || msg.roomId}
                            </span>
                            <span className="font-mono text-mono-sm text-light-on-surface-variant">
                              {formatDateTimeMs(msg.createdAtMs)}
                            </span>
                          </div>
                          <p className="font-body text-body-sm text-light-on-surface break-words">
                            {msg.body}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => {
                            setActionError(null);
                            setPendingDelete({
                              kind: 'chat',
                              id: msg.id,
                              label: `Pesan dari ${msg.senderName}`,
                              detail: msg.body.slice(0, 120),
                            });
                          }}
                          aria-label={`Hapus pesan dari ${msg.senderName}`}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-light-error/40 text-light-error font-body text-label-sm hover:bg-light-error-container/30 disabled:opacity-60"
                        >
                          <span
                            className="material-symbols-outlined text-[16px]"
                            aria-hidden="true"
                          >
                            delete
                          </span>
                          Hapus
                        </button>
                      </article>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-light-outline-variant/50 flex items-center justify-between gap-2">
                  <h3 className="font-headline text-headline-sm text-light-on-surface">
                    Komentar Laporan ({reportComments.length})
                  </h3>
                </div>
                <div className="divide-y divide-light-outline-variant/40 max-h-[460px] overflow-y-auto">
                  {loadingCommunity && reportComments.length === 0 ? (
                    <div className="p-6 text-center font-body text-body-sm text-light-on-surface-variant">
                      Memuat komentar...
                    </div>
                  ) : reportComments.length === 0 ? (
                    <div className="p-6 text-center font-body text-body-sm text-light-on-surface-variant">
                      Belum ada komentar pada laporan.
                    </div>
                  ) : (
                    reportComments.map((cmt) => (
                      <article
                        key={cmt.id}
                        className="p-4 flex items-start justify-between gap-3 hover:bg-light-surface-container-low/50"
                      >
                        <div className="min-w-0 flex-1 flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-body text-label-sm text-light-on-surface">
                              {cmt.authorName}
                            </span>
                            <span className="font-mono text-mono-sm text-light-primary">
                              {reportTitleMap.get(cmt.reportId) || cmt.reportId}
                            </span>
                            <span className="font-mono text-mono-sm text-light-on-surface-variant">
                              {formatDateTimeMs(cmt.createdAtMs)}
                            </span>
                          </div>
                          <p className="font-body text-body-sm text-light-on-surface break-words">
                            {cmt.body}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => {
                            setActionError(null);
                            setPendingDelete({
                              kind: 'comment',
                              id: cmt.id,
                              label: `Komentar dari ${cmt.authorName}`,
                              detail: cmt.body.slice(0, 120),
                            });
                          }}
                          aria-label={`Hapus komentar dari ${cmt.authorName}`}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-light-error/40 text-light-error font-body text-label-sm hover:bg-light-error-container/30 disabled:opacity-60"
                        >
                          <span
                            className="material-symbols-outlined text-[16px]"
                            aria-hidden="true"
                          >
                            delete
                          </span>
                          Hapus
                        </button>
                      </article>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      ) : activeTab === 'announcements' ? (
        <section className="flex flex-col gap-6">
          <div className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-4 sm:p-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Pengumuman Resmi Kampus
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Tampilkan informasi penting atau jadwal posko di halaman Beranda bagi seluruh sivitas UNG.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingAnnouncements}
                onClick={() => void loadAnnouncementsData()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-light-outline-variant text-light-primary font-body text-label-sm hover:bg-light-surface-container-low disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  refresh
                </span>
                {loadingAnnouncements ? 'Memuat...' : 'Muat Ulang'}
              </button>
            </div>

            {announcementsSchemaMissing ? (
              <div className="rounded-lg bg-sky-tint/30 border border-light-primary/30 p-4 font-body text-body-sm text-light-on-surface">
                Tabel pengumuman belum tersedia di basis data Supabase Anda. Jalankan migrasi{' '}
                <span className="font-mono text-mono-sm">0009_improvements_pack.sql</span> di SQL
                Editor Supabase untuk mengaktifkan fitur ini.
              </div>
            ) : (
              <>
                {announcementsError && (
                  <div
                    role="alert"
                    className="rounded-lg bg-light-error-container/50 border border-light-error/30 p-3.5 font-body text-body-sm text-light-error"
                  >
                    {announcementsError}
                  </div>
                )}

                <form
                  onSubmit={(e) => void handleCreateAnnouncement(e)}
                  className="rounded-lg bg-light-surface-container-low border border-light-outline-variant/60 p-4 flex flex-col gap-3"
                >
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="md:col-span-2 flex flex-col gap-1">
                      <label
                        htmlFor="ann-title-input"
                        className="font-body text-label-sm text-light-on-surface"
                      >
                        Judul Pengumuman
                      </label>
                      <input
                        id="ann-title-input"
                        type="text"
                        required
                        maxLength={120}
                        value={annTitle}
                        onChange={(e) => setAnnTitle(e.target.value)}
                        placeholder="Contoh: Jadwal Pengambilan Barang di Posko Rektorat"
                        className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="ann-severity-select"
                        className="font-body text-label-sm text-light-on-surface"
                      >
                        Tingkat Prioritas
                      </label>
                      <select
                        id="ann-severity-select"
                        value={annSeverity}
                        onChange={(e) => setAnnSeverity(e.target.value as AnnouncementSeverity)}
                        className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2"
                      >
                        <option value="info">Informasi</option>
                        <option value="warning">Peringatan</option>
                        <option value="urgent">Mendesak</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="ann-body-input"
                      className="font-body text-label-sm text-light-on-surface"
                    >
                      Isi Pengumuman
                    </label>
                    <textarea
                      id="ann-body-input"
                      required
                      rows={2}
                      maxLength={600}
                      value={annBody}
                      onChange={(e) => setAnnBody(e.target.value)}
                      placeholder="Tuliskan pesan singkat yang jelas untuk mahasiswa dan sivitas kampus..."
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2"
                    />
                  </div>

                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="ann-expires-input"
                        className="font-body text-label-sm text-light-on-surface"
                      >
                        Berlaku Hingga (opsional)
                      </label>
                      <input
                        id="ann-expires-input"
                        type="date"
                        value={annExpiresAt}
                        onChange={(e) => setAnnExpiresAt(e.target.value)}
                        className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busyAction || !annTitle.trim() || !annBody.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container disabled:opacity-60"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        campaign
                      </span>
                      Terbitkan Pengumuman
                    </button>
                  </div>
                </form>

                <div className="flex flex-col gap-3">
                  {loadingAnnouncements && announcements.length === 0 ? (
                    <div className="py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                      Memuat daftar pengumuman...
                    </div>
                  ) : announcements.length === 0 ? (
                    <div className="py-8 text-center font-body text-body-sm text-light-on-surface-variant border border-dashed border-light-outline-variant rounded-lg">
                      Belum ada pengumuman kampus yang dibuat.
                    </div>
                  ) : (
                    announcements.map((ann) => {
                      const sev = SEVERITY_META[ann.severity];
                      return (
                        <article
                          key={ann.id}
                          className="rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                        >
                          <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center rounded border px-2 py-0.5 font-body text-[11px] font-semibold ${sev.badgeClass}`}
                              >
                                {sev.label}
                              </span>
                              <span
                                className={`inline-flex items-center rounded px-2 py-0.5 font-body text-[11px] font-semibold ${
                                  ann.isActive
                                    ? 'bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200'
                                    : 'bg-light-surface-container text-light-on-surface-variant'
                                }`}
                              >
                                {ann.isActive ? 'Aktif' : 'Nonaktif'}
                              </span>
                              {ann.expiresAtMs && (
                                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                                  s/d {formatDateMs(ann.expiresAtMs)}
                                </span>
                              )}
                            </div>
                            <h3 className="font-headline text-headline-sm text-light-on-surface">
                              {ann.title}
                            </h3>
                            <p className="font-body text-body-sm text-light-on-surface-variant break-words">
                              {ann.body}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleToggleAnnouncement(ann)}
                              className="px-3 py-1.5 min-h-[38px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-sm hover:bg-light-surface-container-low disabled:opacity-60 whitespace-nowrap"
                            >
                              {ann.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => {
                                setActionError(null);
                                setPendingDelete({
                                  kind: 'announcement',
                                  id: ann.id,
                                  label: ann.title,
                                  detail:
                                    'Pengumuman ini akan dihapus permanen dan tidak lagi tampil di Beranda.',
                                });
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] rounded-md border border-light-error/40 text-light-error font-body text-label-sm hover:bg-light-error-container/30 disabled:opacity-60 whitespace-nowrap"
                            >
                              <span
                                className="material-symbols-outlined text-[16px]"
                                aria-hidden="true"
                              >
                                delete
                              </span>
                              Hapus
                            </button>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </section>
      ) : activeTab === 'users' ? (
        <section className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 overflow-hidden">
          <div className="p-4 sm:p-6 border-b border-light-outline-variant/50 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Kelola Akun &amp; Pembatasan Sementara
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Pengguna yang diblokir sementara tidak dapat membuat laporan, klaim, komentar, atau mengirim pesan chat.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Cari nama atau email..."
                aria-label="Cari pengguna"
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2 min-w-[210px]"
              />
              <button
                type="button"
                disabled={loadingUsers}
                onClick={() => void loadUsersData()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-light-outline-variant text-light-primary font-body text-label-sm hover:bg-light-surface-container-low disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  refresh
                </span>
                {loadingUsers ? 'Memuat...' : 'Muat Ulang'}
              </button>
            </div>
          </div>

          {usersError && (
            <div
              role="alert"
              className="m-4 rounded-lg bg-light-error-container/50 border border-light-error/30 p-3.5 font-body text-body-sm text-light-error"
            >
              {usersError}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant/50 bg-light-surface-container-low text-light-on-surface-variant font-body text-label-sm">
                  <th className="py-3 px-4">Pengguna</th>
                  <th className="py-3 px-4">Peran</th>
                  <th className="py-3 px-4">Status Akun</th>
                  <th className="py-3 px-4 text-right">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/40 font-body text-body-sm">
                {loadingUsers && managedProfiles.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-8 px-4 text-center text-light-on-surface-variant"
                    >
                      Memuat daftar pengguna...
                    </td>
                  </tr>
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-8 px-4 text-center text-light-on-surface-variant"
                    >
                      Tidak ada akun pengguna yang cocok dengan pencarian.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((prof) => {
                    const isRestricted = Boolean(prof.restriction);
                    return (
                      <tr key={prof.id} className="hover:bg-light-surface-container-low/50">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-light-on-surface">
                            {prof.displayName}
                          </div>
                          <div className="font-mono text-mono-sm text-light-on-surface-variant">
                            {prof.email}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {prof.role === 'admin' ? (
                            <span className="inline-flex items-center rounded bg-sky-tint/40 border border-light-primary/25 px-2 py-0.5 font-body text-[11px] font-semibold text-light-primary">
                              Administrator
                            </span>
                          ) : (
                            <span className="text-light-on-surface-variant">Pengguna</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          {isRestricted && prof.restriction ? (
                            <div className="flex flex-col gap-0.5">
                              <span className="inline-flex items-center self-start rounded bg-light-error-container/70 border border-light-error/30 px-2 py-0.5 font-body text-[11px] font-semibold text-light-error">
                                Dibatasi hingga {formatDateMs(prof.restriction.blockedUntilMs)}
                              </span>
                              <span className="text-light-on-surface-variant text-body-sm">
                                {prof.restriction.reason}
                              </span>
                            </div>
                          ) : (
                            <span className="inline-flex items-center rounded bg-emerald-100/80 dark:bg-emerald-950/70 px-2 py-0.5 font-body text-[11px] font-semibold text-emerald-900 dark:text-emerald-200">
                              Aktif
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {prof.role === 'admin' ? (
                            <span className="font-mono text-mono-sm text-light-on-surface-variant">
                              —
                            </span>
                          ) : isRestricted ? (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleLiftRestriction(prof)}
                              className="px-3 py-1.5 min-h-[38px] rounded-md border border-light-primary/40 text-light-primary font-body text-label-sm hover:bg-sky-tint/30 disabled:opacity-60 whitespace-nowrap"
                            >
                              Cabut Blokir
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => {
                                setActionError(null);
                                setRestrictDays(7);
                                setRestrictReason('');
                                setRestrictTarget(prof);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] rounded-md border border-light-error/40 text-light-error font-body text-label-sm hover:bg-light-error-container/30 disabled:opacity-60 whitespace-nowrap"
                            >
                              <span
                                className="material-symbols-outlined text-[16px]"
                                aria-hidden="true"
                              >
                                block
                              </span>
                              Blokir Sementara
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 overflow-hidden">
          <div className="p-4 sm:p-6 border-b border-light-outline-variant/50 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Log Audit Tindakan Administrator
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Catatan dari basis data mengenai moderasi, penghapusan, penutupan otomatis, dan serah terima laporan maupun klaim.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant/50 bg-light-surface-container-low text-light-on-surface-variant font-body text-label-sm">
                  <th className="py-3 px-4">Waktu</th>
                  <th className="py-3 px-4">Administrator</th>
                  <th className="py-3 px-4">Tindakan</th>
                  <th className="py-3 px-4">Target</th>
                  <th className="py-3 px-4">Perubahan &amp; Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/40 font-body text-body-sm">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 px-4 text-center text-light-on-surface-variant"
                    >
                      Belum ada tindakan administratif yang tercatat.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-light-surface-container-low/50">
                      <td className="py-3.5 px-4 tabular-nums whitespace-nowrap">
                        {formatDateTimeMs(log.createdAtMs)}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-mono-sm">
                        {log.actorEmail || 'Admin Berwenang'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {log.actionType === 'HANDOVER_RECORDED'
                          ? 'Serah Terima Dicatat'
                          : log.actionType === 'CLAIM_MODERATED'
                          ? 'Klaim Ditinjau'
                          : log.actionType === 'REPORT_DELETED'
                          ? 'Laporan Dihapus'
                          : log.actionType === 'CLAIM_DELETED'
                          ? 'Klaim Dihapus'
                          : log.actionType === 'AUTO_CLOSE_STALE_REPORTS'
                          ? 'Penutupan Otomatis'
                          : 'Laporan Ditinjau'}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-mono-sm">
                        {log.targetType === 'claim' ? 'klaim' : 'laporan'}:{log.targetId}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-light-on-surface">
                          {log.previousStatus
                            ? `${formatAuditStatus(log.targetType, log.previousStatus)} → `
                            : ''}
                          {formatAuditStatus(log.targetType, log.newStatus)}
                          {log.handoverDate ? ` (${log.handoverDate})` : ''}
                        </div>
                        {log.note && (
                          <div className="text-light-on-surface-variant text-body-sm mt-0.5">
                            {log.note}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeReport && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-report-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveReport(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-light-on-surface/40"
        >
          <div className="w-full max-w-xl rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-6 shadow-xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="font-body text-label-sm text-light-primary">
                  Moderasi Laporan
                </span>
                <h2
                  id="admin-report-modal-title"
                  className="font-headline text-headline-md text-light-on-surface"
                >
                  {activeReport.title} · #{activeReport.caseCode}
                </h2>
                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                  {REPORT_TYPE_LABELS[activeReport.type]} · {activeReport.location} ({activeReport.incidentDate})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveReport(null)}
                aria-label="Tutup tinjauan laporan"
                className="w-9 h-9 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {actionError && (
              <div role="alert" className="p-3 rounded-md bg-light-error-container/50 text-light-error font-body text-body-sm">
                {actionError}
              </div>
            )}

            <div className="rounded-lg bg-light-surface-container-low border border-light-outline-variant/60 p-4 flex flex-col gap-2">
              <span className="font-body text-label-sm text-light-primary">Deskripsi publik</span>
              <p className="font-body text-body-sm text-light-on-surface">
                {activeReport.description}
              </p>
            </div>

            <div className="rounded-lg bg-light-surface-container-low border border-light-primary/30 p-4 flex flex-col gap-1.5">
              <span className="font-body text-label-sm text-light-primary inline-flex items-center gap-1">
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  lock
                </span>
                Catatan privat &amp; info pelapor
              </span>
              {loadingPrivate ? (
                <p className="font-body text-body-sm text-light-on-surface-variant">Memuat...</p>
              ) : reportPrivate ? (
                <>
                  <p className="font-body text-body-sm text-light-on-surface">
                    {reportPrivate.privateNotes || 'Tidak ada catatan privat yang tercatat.'}
                  </p>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant">
                    Dikirim oleh: {reportPrivate.reporterName} ({reportPrivate.reporterEmail})
                  </span>
                </>
              ) : (
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Tidak ada catatan verifikasi privat terlampir.
                </p>
              )}
            </div>

            {activeReport.reviewedByEmail && (
              <div className="font-mono text-mono-sm text-light-on-surface-variant">
                Terakhir ditinjau oleh {activeReport.reviewedByEmail}
                {activeReport.reviewedAtMs ? ` pada ${formatDateTimeMs(activeReport.reviewedAtMs)}` : ''}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="admin-report-note-input"
                className="font-body text-label-sm text-light-on-surface"
              >
                Catatan moderasi staf (ditampilkan kepada pelapor)
              </label>
              <input
                id="admin-report-note-input"
                type="text"
                maxLength={BLUEPRINT_LIMITS.MAX_ADMIN_NOTE_LENGTH}
                value={reportAdminNote}
                onChange={(e) => setReportAdminNote(e.target.value)}
                placeholder="Alasan persetujuan, penolakan, atau informasi tambahan yang diminta..."
                className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-light-outline-variant/40">
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  handleReportDecision(
                    'Active',
                    'Telah ditinjau dan dipublikasikan ke katalog kampus.'
                  )
                }
                className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container disabled:opacity-60"
              >
                Setujui &amp; Publikasikan
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  handleReportDecision(
                    'More Information Needed',
                    'Mohon perjelas ciri-ciri barang atau lokasi pasti di kampus agar laporan dapat dipublikasikan.'
                  )
                }
                className="px-4 py-2 rounded-md border border-light-outline-variant text-light-primary font-body text-label-md hover:bg-light-surface-container-low disabled:opacity-60"
              >
                Minta Info Tambahan
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  handleReportDecision(
                    'Rejected',
                    'Laporan ditolak oleh administrator kampus.'
                  )
                }
                className="px-4 py-2 rounded-md border border-light-error/40 text-light-error font-body text-label-md hover:bg-light-error-container/30 disabled:opacity-60"
              >
                Tolak Laporan
              </button>
            </div>

            <div className="rounded-lg bg-light-surface-container-low border border-light-primary/30 p-4 flex flex-col gap-2">
              <h3 className="font-headline text-headline-sm text-light-on-surface">
                Tandai Selesai / Catat Serah Terima
              </h3>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="date"
                  value={reportHandoverDate}
                  onChange={(e) => setReportHandoverDate(e.target.value)}
                  aria-label="Tanggal serah terima laporan"
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2"
                />
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() =>
                    handleReportDecision(
                      'Resolved',
                      'Kasus selesai dan tanggal serah terima telah dicatat oleh staf.',
                      true
                    )
                  }
                  className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container disabled:opacity-60"
                >
                  Tandai Selesai &amp; Catat Tanggal
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-light-outline-variant/40 flex justify-end">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => {
                  setActionError(null);
                  setPendingDelete({
                    kind: 'report',
                    id: activeReport.id,
                    label: `${activeReport.title} (#${activeReport.caseCode})`,
                    detail:
                      'Menghapus laporan juga akan menghapus detail privat, komentar, dan klaim yang terkait secara permanen.',
                  });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-light-error/50 text-light-error font-body text-label-md hover:bg-light-error-container/30 disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  delete
                </span>
                Hapus Laporan Permanen
              </button>
            </div>
          </div>
        </div>
      )}

      {activeClaim && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveClaim(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-light-on-surface/40"
        >
          <div className="w-full max-w-xl rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-6 shadow-xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="font-body text-label-sm text-light-primary">
                  Verifikasi Klaim Terbatas
                </span>
                <h2
                  id="admin-modal-title"
                  className="font-headline text-headline-md text-light-on-surface"
                >
                  {activeClaim.reportTitle} · Klaim #{activeClaim.claimCode}
                </h2>
                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                  Pengklaim: {activeClaim.claimantName} ({activeClaim.claimantEmail})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveClaim(null)}
                aria-label="Tutup tinjauan"
                className="w-9 h-9 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {actionError && (
              <div role="alert" className="p-3 rounded-md bg-light-error-container/50 text-light-error font-body text-body-sm">
                {actionError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-lg bg-light-surface-container-low border border-light-outline-variant/60 p-4 flex flex-col gap-1">
                <span className="font-body text-label-sm text-light-primary inline-flex items-center gap-1">
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    lock
                  </span>
                  Catatan privat barang ditemukan
                </span>
                <p className="font-body text-body-sm text-light-on-surface">
                  {claimPrivateNotes}
                </p>
              </div>
              <div className="rounded-lg bg-light-surface-container-low border border-light-outline-variant/60 p-4 flex flex-col gap-1">
                <span className="font-body text-label-sm text-light-primary inline-flex items-center gap-1">
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    fact_check
                  </span>
                  Bukti privat pengklaim
                </span>
                <p className="font-body text-body-sm text-light-on-surface">
                  “{activeClaim.evidence}”
                </p>
                {activeClaim.lastSeenContext && (
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                    Terakhir terlihat: {activeClaim.lastSeenContext}
                  </p>
                )}
              </div>
            </div>

            {activeClaim.reviewedByEmail && (
              <div className="font-mono text-mono-sm text-light-on-surface-variant">
                Terakhir ditinjau oleh {activeClaim.reviewedByEmail}
                {activeClaim.reviewedAtMs ? ` pada ${formatDateTimeMs(activeClaim.reviewedAtMs)}` : ''}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="admin-note-input"
                className="font-body text-label-sm text-light-on-surface"
              >
                Catatan keputusan staf (ditampilkan kepada pengklaim)
              </label>
              <input
                id="admin-note-input"
                type="text"
                maxLength={BLUEPRINT_LIMITS.MAX_ADMIN_NOTE_LENGTH}
                value={claimAdminNote}
                onChange={(e) => setClaimAdminNote(e.target.value)}
                placeholder="Catatan opsional atau detail verifikasi tambahan..."
                className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-light-outline-variant/40">
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  handleClaimDecision(
                    'Approved',
                    'Bukti kepemilikan telah diverifikasi. Bawa KTM/identitas UNG Anda untuk menjadwalkan serah terima.'
                  )
                }
                className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container disabled:opacity-60"
              >
                Setujui Klaim
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  handleClaimDecision(
                    'More Information Needed',
                    'Staf meminta detail ciri khusus tambahan sebelum menyetujui serah terima.'
                  )
                }
                className="px-4 py-2 rounded-md border border-light-outline-variant text-light-primary font-body text-label-md hover:bg-light-surface-container-low disabled:opacity-60"
              >
                Minta Info Tambahan
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  handleClaimDecision(
                    'Rejected',
                    'Detail yang dikirimkan tidak cocok dengan catatan privat barang.'
                  )
                }
                className="px-4 py-2 rounded-md border border-light-error/40 text-light-error font-body text-label-md hover:bg-light-error-container/30 disabled:opacity-60"
              >
                Tolak Klaim
              </button>
            </div>

            <div className="rounded-lg bg-light-surface-container-low border border-light-primary/30 p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-headline text-headline-sm text-light-on-surface">
                  Catat Serah Terima
                </h3>
                {activeClaim.pickupCode && (
                  <span className="inline-flex items-center gap-1.5 rounded border border-light-primary/30 bg-sky-tint/40 px-2.5 py-1 font-mono text-mono-sm font-semibold text-light-primary">
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      qr_code_2
                    </span>
                    {activeClaim.pickupCode}
                  </span>
                )}
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Konfirmasikan tanggal serah terima setelah memverifikasi kartu identitas UNG dan kode ambil pengklaim secara langsung.
              </p>

              {activeClaim.pickupCode && !activeClaim.pickupCodeVerifiedAtMs && (
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="admin-pickup-code-input"
                    className="font-body text-label-sm text-light-on-surface"
                  >
                    Verifikasi Kode Ambil
                  </label>
                  <input
                    id="admin-pickup-code-input"
                    type="text"
                    value={claimPickupCodeInput}
                    onChange={(e) => setClaimPickupCodeInput(e.target.value.toUpperCase())}
                    placeholder="Masukkan kode ambil (contoh: UNG-XXXXXX)"
                    className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-mono text-mono-sm px-3 py-2 uppercase"
                  />
                </div>
              )}

              {activeClaim.pickupCodeVerifiedAtMs && (
                <div className="inline-flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300 font-body text-body-sm font-semibold">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    verified
                  </span>
                  Kode ambil telah diverifikasi pada {formatDateTimeMs(activeClaim.pickupCodeVerifiedAtMs)}
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="date"
                  value={handoverDate}
                  onChange={(e) => setHandoverDate(e.target.value)}
                  aria-label="Tanggal serah terima"
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2"
                />
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() =>
                    handleClaimDecision(
                      'Completed',
                      'Telah diverifikasi oleh staf dan diserahterimakan.',
                      true
                    )
                  }
                  className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container disabled:opacity-60"
                >
                  Konfirmasi Serah Terima &amp; Selesai
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-light-outline-variant/40 flex justify-end">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => {
                  setActionError(null);
                  setPendingDelete({
                    kind: 'claim',
                    id: activeClaim.id,
                    label: `${activeClaim.reportTitle} (#${activeClaim.claimCode})`,
                    detail: 'Klaim kepemilikan ini akan dihapus permanen dari daftar moderasi.',
                  });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-light-error/50 text-light-error font-body text-label-md hover:bg-light-error-container/30 disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  delete
                </span>
                Hapus Klaim Permanen
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-delete-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busyAction) setPendingDelete(null);
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-light-on-surface/50"
        >
          <div className="w-full max-w-md rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-6 shadow-2xl flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-light-error-container/70 text-light-error flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                  delete_forever
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <h2
                  id="admin-delete-modal-title"
                  className="font-headline text-headline-sm text-light-on-surface"
                >
                  Konfirmasi Hapus
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                  Anda yakin ingin menghapus{' '}
                  <span className="font-semibold text-light-on-surface">
                    {pendingDelete.label}
                  </span>
                  ?
                </p>
                {pendingDelete.detail && (
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-2 rounded-md bg-light-surface-container-low border border-light-outline-variant/50 p-3 break-words">
                    {pendingDelete.detail}
                  </p>
                )}
              </div>
            </div>

            {actionError && (
              <div
                role="alert"
                className="p-3 rounded-md bg-light-error-container/50 text-light-error font-body text-body-sm"
              >
                {actionError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-light-outline-variant/40">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => {
                  setActionError(null);
                  setPendingDelete(null);
                }}
                className="px-4 py-2 min-h-[40px] rounded-md border border-light-outline-variant text-light-on-surface font-body text-label-md hover:bg-light-surface-container-low disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-md bg-light-error text-light-on-error font-body text-label-md hover:opacity-90 disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  delete
                </span>
                {busyAction ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showAutoCloseConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-autoclose-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busyAction) setShowAutoCloseConfirm(false);
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-light-on-surface/50"
        >
          <div className="w-full max-w-md rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-6 shadow-2xl flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-sky-tint/50 text-light-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                  auto_delete
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <h2
                  id="admin-autoclose-modal-title"
                  className="font-headline text-headline-sm text-light-on-surface"
                >
                  Konfirmasi Penutupan Otomatis
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                  Tutup otomatis{' '}
                  <strong className="font-semibold text-light-on-surface">
                    {staleReportsCount} laporan
                  </strong>{' '}
                  yang tidak diperbarui selama lebih dari {staleDays} hari? Status akan diubah menjadi Selesai dan tercatat di Log Audit.
                </p>
              </div>
            </div>

            {actionError && (
              <div
                role="alert"
                className="p-3 rounded-md bg-light-error-container/50 text-light-error font-body text-body-sm"
              >
                {actionError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-light-outline-variant/40">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => {
                  setActionError(null);
                  setShowAutoCloseConfirm(false);
                }}
                className="px-4 py-2 min-h-[40px] rounded-md border border-light-outline-variant text-light-on-surface font-body text-label-md hover:bg-light-surface-container-low disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleConfirmAutoClose()}
                className="px-4 py-2 min-h-[40px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container disabled:opacity-60"
              >
                {busyAction ? 'Memproses...' : 'Ya, Tutup Laporan Lama'}
              </button>
            </div>
          </div>
        </div>
      )}

      {restrictTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-restrict-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busyAction) setRestrictTarget(null);
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-light-on-surface/50"
        >
          <form
            onSubmit={(e) => void handleSubmitRestriction(e)}
            className="w-full max-w-md rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-6 shadow-2xl flex flex-col gap-4"
          >
            <div>
              <h2
                id="admin-restrict-modal-title"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Blokir Sementara Akun
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                {restrictTarget.displayName} ({restrictTarget.email})
              </p>
            </div>

            {actionError && (
              <div
                role="alert"
                className="p-3 rounded-md bg-light-error-container/50 text-light-error font-body text-body-sm"
              >
                {actionError}
              </div>
            )}

            <div className="flex flex-col gap-1">
              <label
                htmlFor="restrict-days-select"
                className="font-body text-label-sm text-light-on-surface"
              >
                Durasi Pembatasan
              </label>
              <select
                id="restrict-days-select"
                value={restrictDays}
                onChange={(e) => setRestrictDays(Number(e.target.value) as 1 | 3 | 7 | 30)}
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2"
              >
                <option value={1}>1 hari</option>
                <option value={3}>3 hari</option>
                <option value={7}>7 hari</option>
                <option value={30}>30 hari</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="restrict-reason-input"
                className="font-body text-label-sm text-light-on-surface"
              >
                Alasan Pembatasan
              </label>
              <textarea
                id="restrict-reason-input"
                required
                rows={3}
                maxLength={400}
                value={restrictReason}
                onChange={(e) => setRestrictReason(e.target.value)}
                placeholder="Contoh: Spam berulang di room chat atau laporan palsu."
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-light-outline-variant/40">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => {
                  setActionError(null);
                  setRestrictTarget(null);
                }}
                className="px-4 py-2 min-h-[40px] rounded-md border border-light-outline-variant text-light-on-surface font-body text-label-md hover:bg-light-surface-container-low disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyAction || restrictReason.trim().length < 3}
                className="px-4 py-2 min-h-[40px] rounded-md bg-light-error text-light-on-error font-body text-label-md hover:opacity-90 disabled:opacity-60"
              >
                {busyAction ? 'Menyimpan...' : 'Terapkan Blokir'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
};
