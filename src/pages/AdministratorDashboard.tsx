import React, { useMemo, useState } from 'react';
import { formatReadableError } from '../supabase';
import {
  AdminAuditLogItem,
  AppRoute,
  BLUEPRINT_LIMITS,
  ClaimItem,
  ClaimStatus,
  ReportItem,
  ReportPrivateDetails,
  ReportStatus,
  UserProfile,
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
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatDateTimeMs(ms: number): string {
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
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
              Administrator dashboard unavailable
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
              Your account (<span className="font-mono text-mono-sm text-light-on-surface">{user.email}</span>) does not currently hold administrator authorization. Administrative moderation and handover recording are restricted to explicitly authorized accounts enforced by Supabase Row Level Security policies.
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="px-5 py-2.5 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container transition-colors"
            >
              Return to Home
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
      setFeedback(`Updated report #${activeReport.caseCode} to "${nextStatus}".`);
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
    setClaimPrivateNotes('Loading private verification notes...');
    setActionError(null);
    try {
      const details = await loadPrivateDetails(claim.reportId);
      setClaimPrivateNotes(
        details?.privateNotes || 'No private verification notes recorded on this item.'
      );
    } catch {
      setClaimPrivateNotes('Unable to load private notes for this record.');
    }
  };

  const handleClaimDecision = async (
    nextStatus: ClaimStatus,
    defaultNote: string,
    includeHandover?: boolean
  ) => {
    if (!activeClaim) return;
    if (includeHandover && !handoverDate) {
      setActionError('Please select a handover date before marking Completed.');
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
      setFeedback(`Updated claim #${activeClaim.claimCode} to "${nextStatus}".`);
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
            Authorized Staff Console
          </span>
          <h1 className="font-headline text-display-lg-mobile lg:text-headline-lg text-light-on-surface">
            Administrator Dashboard
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Moderate submitted reports, verify private claim evidence, and record completed handovers with full action attribution.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="font-body text-label-md text-light-primary hover:underline whitespace-nowrap"
        >
          Exit to Public App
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
            Dismiss
          </button>
        </div>
      )}

      <section
        aria-label="Administrator overview"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 flex flex-col gap-1">
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Reports awaiting review
          </span>
          <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
            {pendingReportsCount}
          </span>
        </article>

        <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 flex flex-col gap-1">
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Active reports
          </span>
          <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
            {activeReportsCount}
          </span>
        </article>

        <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 flex flex-col gap-1">
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Pending claims
          </span>
          <span className="font-headline text-headline-lg text-light-primary tabular-nums">
            {pendingClaimsCount}
          </span>
        </article>

        <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 flex flex-col gap-1">
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Completed handovers
          </span>
          <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
            {completedHandoversCount}
          </span>
        </article>
      </section>

      <div
        role="tablist"
        aria-label="Administration queues"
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
          Reports Review ({reports.length})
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
          Claims &amp; Handovers ({claims.length})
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
          Audit Log ({auditLogs.length})
        </button>
      </div>

      {activeTab === 'reports' ? (
        <section className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 overflow-hidden">
          <div className="p-4 sm:p-6 border-b border-light-outline-variant/50 flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Reports Moderation Queue
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={reportStatusFilter}
                onChange={(e) => setReportStatusFilter(e.target.value)}
                aria-label="Filter reports by status"
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm py-2 px-3"
              >
                <option value="">All statuses</option>
                <option value="Pending Review">Pending Review</option>
                <option value="More Information Needed">More Information Needed</option>
                <option value="Active">Active</option>
                <option value="Claim Submitted">Claim Submitted</option>
                <option value="Resolved">Resolved</option>
                <option value="Rejected">Rejected</option>
              </select>
              <select
                value={reportTypeFilter}
                onChange={(e) => setReportTypeFilter(e.target.value)}
                aria-label="Filter reports by type"
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm py-2 px-3"
              >
                <option value="">All types</option>
                <option value="Found">Found</option>
                <option value="Lost">Lost</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant/50 bg-light-surface-container-low text-light-on-surface-variant font-body text-label-sm">
                  <th className="py-3 px-4">Case / Item</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Location &amp; Date</th>
                  <th className="py-3 px-4">Status &amp; Last Reviewer</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/40 font-body text-body-sm">
                {filteredReports.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 px-4 text-center text-light-on-surface-variant"
                    >
                      No reports match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredReports.map((rep) => (
                    <tr key={rep.id} className="hover:bg-light-surface-container-low/50">
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-light-on-surface">{rep.title}</div>
                        <div className="font-mono text-mono-sm text-light-on-surface-variant">
                          #{rep.caseCode} · {rep.category}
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
                            By {rep.reviewedByEmail}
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
                          Review Report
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
              Claims &amp; Handovers Queue
            </h2>
            <select
              value={claimStatusFilter}
              onChange={(e) => setClaimStatusFilter(e.target.value)}
              aria-label="Filter claims by status"
              className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm py-2 px-3"
            >
              <option value="">All statuses</option>
              <option value="Pending Review">Pending Review</option>
              <option value="More Information Needed">More Information Needed</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
              <option value="Completed">Completed</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant/50 bg-light-surface-container-low text-light-on-surface-variant font-body text-label-sm">
                  <th className="py-3 px-4">Case / Item</th>
                  <th className="py-3 px-4">Submitted</th>
                  <th className="py-3 px-4">Handover Date</th>
                  <th className="py-3 px-4">Status &amp; Reviewed By</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/40 font-body text-body-sm">
                {filteredClaims.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 px-4 text-center text-light-on-surface-variant"
                    >
                      No claims match the selected filters.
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
                          Claim #{claim.claimCode} · {claim.claimantName}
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
                            By {claim.reviewedByEmail}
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
                          Review Evidence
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
                Administrator Action Audit Log
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Database-enforced record of who moderated each report or claim and when handovers were recorded.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant/50 bg-light-surface-container-low text-light-on-surface-variant font-body text-label-sm">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Administrator</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Target</th>
                  <th className="py-3 px-4">Transition &amp; Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/40 font-body text-body-sm">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 px-4 text-center text-light-on-surface-variant"
                    >
                      No administrative actions recorded yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-light-surface-container-low/50">
                      <td className="py-3.5 px-4 tabular-nums whitespace-nowrap">
                        {formatDateTimeMs(log.createdAtMs)}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-mono-sm">
                        {log.actorEmail || 'Authorized Admin'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {log.actionType === 'HANDOVER_RECORDED'
                          ? 'Handover Recorded'
                          : log.actionType === 'CLAIM_MODERATED'
                          ? 'Claim Reviewed'
                          : 'Report Reviewed'}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-mono-sm">
                        {log.targetType}:{log.targetId}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-light-on-surface">
                          {log.previousStatus ? `${log.previousStatus} → ` : ''}
                          {log.newStatus}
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
                  Report Moderation
                </span>
                <h2
                  id="admin-report-modal-title"
                  className="font-headline text-headline-md text-light-on-surface"
                >
                  {activeReport.title} · #{activeReport.caseCode}
                </h2>
                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                  {activeReport.type} · {activeReport.location} ({activeReport.incidentDate})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveReport(null)}
                aria-label="Close report review"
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
              <span className="font-body text-label-sm text-light-primary">Public description</span>
              <p className="font-body text-body-sm text-light-on-surface">
                {activeReport.description}
              </p>
            </div>

            <div className="rounded-lg bg-light-surface-container-low border border-light-primary/30 p-4 flex flex-col gap-1.5">
              <span className="font-body text-label-sm text-light-primary inline-flex items-center gap-1">
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  lock
                </span>
                Private notes &amp; reporter info
              </span>
              {loadingPrivate ? (
                <p className="font-body text-body-sm text-light-on-surface-variant">Loading...</p>
              ) : reportPrivate ? (
                <>
                  <p className="font-body text-body-sm text-light-on-surface">
                    {reportPrivate.privateNotes || 'No private notes recorded.'}
                  </p>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant">
                    Submitted by: {reportPrivate.reporterName} ({reportPrivate.reporterEmail})
                  </span>
                </>
              ) : (
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  No private verification notes attached.
                </p>
              )}
            </div>

            {activeReport.reviewedByEmail && (
              <div className="font-mono text-mono-sm text-light-on-surface-variant">
                Last reviewed by {activeReport.reviewedByEmail}
                {activeReport.reviewedAtMs ? ` on ${formatDateTimeMs(activeReport.reviewedAtMs)}` : ''}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="admin-report-note-input"
                className="font-body text-label-sm text-light-on-surface"
              >
                Staff moderation note (visible to reporter)
              </label>
              <input
                id="admin-report-note-input"
                type="text"
                maxLength={BLUEPRINT_LIMITS.MAX_ADMIN_NOTE_LENGTH}
                value={reportAdminNote}
                onChange={(e) => setReportAdminNote(e.target.value)}
                placeholder="Reason for approval, rejection, or requested information..."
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
                    'Reviewed and published to the campus catalog.'
                  )
                }
                className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container disabled:opacity-60"
              >
                Approve &amp; Publish
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  handleReportDecision(
                    'More Information Needed',
                    'Please clarify item appearance or exact campus location so we can publish.'
                  )
                }
                className="px-4 py-2 rounded-md border border-light-outline-variant text-light-primary font-body text-label-md hover:bg-light-surface-container-low disabled:opacity-60"
              >
                Request More Info
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  handleReportDecision(
                    'Rejected',
                    'Report rejected by campus administration.'
                  )
                }
                className="px-4 py-2 rounded-md border border-light-error/40 text-light-error font-body text-label-md hover:bg-light-error-container/30 disabled:opacity-60"
              >
                Reject Report
              </button>
            </div>

            <div className="rounded-lg bg-light-surface-container-low border border-light-primary/30 p-4 flex flex-col gap-2">
              <h3 className="font-headline text-headline-sm text-light-on-surface">
                Mark Resolved / Record Handover
              </h3>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="date"
                  value={reportHandoverDate}
                  onChange={(e) => setReportHandoverDate(e.target.value)}
                  aria-label="Report handover date"
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2"
                />
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() =>
                    handleReportDecision(
                      'Resolved',
                      'Item resolved and handover date recorded by staff.',
                      true
                    )
                  }
                  className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container disabled:opacity-60"
                >
                  Mark Resolved &amp; Record Date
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
                  Restricted Claim Verification
                </span>
                <h2
                  id="admin-modal-title"
                  className="font-headline text-headline-md text-light-on-surface"
                >
                  {activeClaim.reportTitle} · Claim #{activeClaim.claimCode}
                </h2>
                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                  Claimant: {activeClaim.claimantName} ({activeClaim.claimantEmail})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveClaim(null)}
                aria-label="Close review"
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
                  Found-item private notes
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
                  Claimant private evidence
                </span>
                <p className="font-body text-body-sm text-light-on-surface">
                  “{activeClaim.evidence}”
                </p>
                {activeClaim.lastSeenContext && (
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                    Last seen: {activeClaim.lastSeenContext}
                  </p>
                )}
              </div>
            </div>

            {activeClaim.reviewedByEmail && (
              <div className="font-mono text-mono-sm text-light-on-surface-variant">
                Last reviewed by {activeClaim.reviewedByEmail}
                {activeClaim.reviewedAtMs ? ` on ${formatDateTimeMs(activeClaim.reviewedAtMs)}` : ''}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="admin-note-input"
                className="font-body text-label-sm text-light-on-surface"
              >
                Staff decision note (shown to claimant)
              </label>
              <input
                id="admin-note-input"
                type="text"
                maxLength={BLUEPRINT_LIMITS.MAX_ADMIN_NOTE_LENGTH}
                value={claimAdminNote}
                onChange={(e) => setClaimAdminNote(e.target.value)}
                placeholder="Optional note or requested verification detail..."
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
                    'Ownership evidence verified. Bring your UNG ID card to schedule handover.'
                  )
                }
                className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container disabled:opacity-60"
              >
                Approve Claim
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  handleClaimDecision(
                    'More Information Needed',
                    'Staff requested an additional distinctive detail before approving handover.'
                  )
                }
                className="px-4 py-2 rounded-md border border-light-outline-variant text-light-primary font-body text-label-md hover:bg-light-surface-container-low disabled:opacity-60"
              >
                Request More Info
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  handleClaimDecision(
                    'Rejected',
                    'Submitted details could not be matched to the private item record.'
                  )
                }
                className="px-4 py-2 rounded-md border border-light-error/40 text-light-error font-body text-label-md hover:bg-light-error-container/30 disabled:opacity-60"
              >
                Reject Claim
              </button>
            </div>

            <div className="rounded-lg bg-light-surface-container-low border border-light-primary/30 p-4 flex flex-col gap-2">
              <h3 className="font-headline text-headline-sm text-light-on-surface">
                Record Handover
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Confirm the handover date after verifying the claimant’s UNG ID in person.
              </p>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="date"
                  value={handoverDate}
                  onChange={(e) => setHandoverDate(e.target.value)}
                  aria-label="Handover date"
                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2"
                />
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() =>
                    handleClaimDecision(
                      'Completed',
                      'Verified by staff and handed over.',
                      true
                    )
                  }
                  className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container disabled:opacity-60"
                >
                  Confirm Handover &amp; Mark Resolved
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
