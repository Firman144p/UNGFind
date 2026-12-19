import React, { useMemo, useState } from 'react';
import { formatReadableError } from '../supabase';
import {
  AdminAuditLogItem,
  AppRoute,
  BLUEPRINT_LIMITS,
  CLAIM_STATUS_LABELS,
  ClaimItem,
  ClaimStatus,
  REPORT_STATUS_LABELS,
  REPORT_TYPE_LABELS,
  ReportItem,
  ReportPrivateDetails,
  ReportStatus,
  UserProfile,
  getCategoryLabel,
} from '../types';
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
    handoverDate?: string
  ) => Promise<void>;
}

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
}) => {
  const [activeTab, setActiveTab] = useState<'reports' | 'claims' | 'audit'>('reports');

  const [claimStatusFilter, setClaimStatusFilter] = useState('');
  const [activeClaim, setActiveClaim] = useState<ClaimItem | null>(null);
  const [claimPrivateNotes, setClaimPrivateNotes] = useState('');
  const [claimAdminNote, setClaimAdminNote] = useState('');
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

  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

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
    setBusyAction(true);
    setActionError(null);
    try {
      await onModerateClaim(
        activeClaim.id,
        activeClaim.reportId,
        nextStatus,
        claimAdminNote.trim() || defaultNote,
        includeHandover ? handoverDate : undefined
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
                        <button
                          type="button"
                          onClick={() => openReportReview(rep)}
                          className={`px-3.5 py-1.5 min-h-[38px] rounded-md font-body text-label-sm whitespace-nowrap transition-colors ${
                            rep.status === 'Pending Review'
                              ? 'bg-light-primary text-light-on-primary hover:bg-light-primary-container'
                              : 'border border-light-outline-variant text-light-primary hover:bg-light-surface-container-low'
                          }`}
                        >
                          Tinjau Laporan
                        </button>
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
                        <button
                          type="button"
                          onClick={() => openClaimReview(claim)}
                          className={`px-3.5 py-1.5 min-h-[38px] rounded-md font-body text-label-sm whitespace-nowrap transition-colors ${
                            claim.status === 'Pending Review'
                              ? 'bg-light-primary text-light-on-primary hover:bg-light-primary-container'
                              : 'border border-light-outline-variant text-light-primary hover:bg-light-surface-container-low'
                          }`}
                        >
                          Tinjau Bukti
                        </button>
                      </td>
                    </tr>
                  ))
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
                Catatan dari basis data mengenai siapa yang memoderasi setiap laporan atau klaim serta waktu serah terima dicatat.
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

            <div className="rounded-lg bg-light-surface-container-low border border-light-primary/30 p-4 flex flex-col gap-2">
              <h3 className="font-headline text-headline-sm text-light-on-surface">
                Catat Serah Terima
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Konfirmasikan tanggal serah terima setelah memverifikasi kartu identitas UNG pengklaim secara langsung.
              </p>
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
          </div>
        </div>
      )}
    </main>
  );
};
