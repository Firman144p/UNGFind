import { useCallback, useEffect, useState } from 'react';
import { User } from '@supabase/supabase-js';
import {
  checkGoogleProviderEnabled,
  formatReadableError,
  isSupabaseConfigured,
  supabase,
} from './supabase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { AuthPage } from './pages/AuthPage';
import { HomeDashboard } from './pages/HomeDashboard';
import { BrowseReports } from './pages/BrowseReports';
import { ReportDetails } from './pages/ReportDetails';
import { ReportItemWizard } from './pages/ReportItemWizard';
import { SubmitClaim } from './pages/SubmitClaim';
import { MyReports } from './pages/MyReports';
import { MyClaims } from './pages/MyClaims';
import { ChatRoomPage } from './pages/ChatRoomPage';
import { AdministratorDashboard } from './pages/AdministratorDashboard';
import {
  CreateReportInput,
  UpdateMyReportInput,
  createReport,
  deleteClaimAdmin,
  deleteReportAdmin,
  ensureUserProfile,
  fetchAdminAuditLogsAdmin,
  fetchAllClaimsAdmin,
  fetchAllReportsAdmin,
  fetchMyClaims,
  fetchMyReports,
  fetchPublicReports,
  fetchReportPrivateDetails,
  moderateClaimAdmin,
  moderateReportAdmin,
  resubmitClaimEvidence,
  submitClaim,
  updateMyReport,
  updateUserAffiliation,
} from './services/supabaseService';
import {
  AdminAuditLogItem,
  AppRoute,
  ClaimItem,
  ClaimStatus,
  ReportItem,
  ReportPrivateDetails,
  ReportStatus,
  UserAffiliation,
  UserProfile,
  isAllowedLoginEmail,
} from './types';
import {
  PREVIEW_DISABLED_REASON,
  PREVIEW_REPORTS,
  PREVIEW_USER,
  isPreviewModeAvailable,
} from './data/previewConfig';
import { getOrCreateDirectThread } from './services/chatService';

function readOAuthCallbackError(): string | null {
  if (typeof window === 'undefined') return null;
  const searchParams = new URLSearchParams(window.location.search);
  const hashStr = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(hashStr);

  const rawError =
    searchParams.get('error_description') ||
    hashParams.get('error_description') ||
    searchParams.get('error') ||
    hashParams.get('error');

  if (!rawError) return null;

  const cleanedUrl = window.location.pathname;
  window.history.replaceState({}, document.title, cleanedUrl);

  const lower = rawError.toLowerCase();
  if (lower.includes('access_denied') || lower.includes('cancel')) {
    return 'Proses masuk Google dibatalkan. Anda dapat mencoba masuk kembali kapan saja.';
  }
  return rawError;
}

function AppContent() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [route, setRoute] = useState<AppRoute>('sign-in');
  const [unsupportedEmail, setUnsupportedEmail] = useState<string | undefined>(undefined);
  const [authError, setAuthError] = useState<string | null>(() => readOAuthCallbackError());
  const [authStatusMsg, setAuthStatusMsg] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [reports, setReports] = useState<ReportItem[]>([]);
  const [myReports, setMyReports] = useState<ReportItem[]>([]);
  const [claims, setClaims] = useState<ClaimItem[]>([]);
  const [adminReports, setAdminReports] = useState<ReportItem[]>([]);
  const [adminClaims, setAdminClaims] = useState<ClaimItem[]>([]);
  const [adminAuditLogs, setAdminAuditLogs] = useState<AdminAuditLogItem[]>([]);
  const [selectedDemoReport, setSelectedDemoReport] = useState<ReportItem | null>(null);

  const [dataLoading, setDataLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [browseKeyword, setBrowseKeyword] = useState('');
  const [chatInitialTab, setChatInitialTab] = useState<'rooms' | 'direct'>('rooms');
  const [chatInitialThreadId, setChatInitialThreadId] = useState<string | null>(null);

  const loadLiveUserData = useCallback(async (profile: UserProfile) => {
    setDataLoading(true);
    setDataError(null);
    try {
      const [pubReports, userReports, userClaims] = await Promise.all([
        fetchPublicReports(),
        fetchMyReports(profile.uid),
        fetchMyClaims(profile.uid),
      ]);

      const byId = new Map<string, ReportItem>();
      for (const r of pubReports) byId.set(r.id, r);
      for (const r of userReports) {
        if (!byId.has(r.id)) byId.set(r.id, r);
      }

      setReports(Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs));
      setMyReports(userReports);
      setClaims(userClaims);

      if (profile.role === 'admin') {
        const [allReps, allClms, logs] = await Promise.all([
          fetchAllReportsAdmin(),
          fetchAllClaimsAdmin(),
          fetchAdminAuditLogsAdmin().catch(() => [] as AdminAuditLogItem[]),
        ]);
        setAdminReports(allReps);
        setAdminClaims(allClms);
        setAdminAuditLogs(logs);
      } else {
        setAdminReports([]);
        setAdminClaims([]);
        setAdminAuditLogs([]);
      }
    } catch (err) {
      setDataError(formatReadableError(err));
    } finally {
      setDataLoading(false);
    }
  }, []);

  const syncAuthUser = useCallback(
    async (sessionUser: User | null) => {
      if (!sessionUser) {
        setUser(null);
        setAuthBusy(false);
        setAuthStatusMsg(null);
        setAuthReady(true);
        return;
      }

      const email = sessionUser.email || '';
      const emailVerified = Boolean(
        sessionUser.email_confirmed_at || sessionUser.user_metadata?.email_verified
      );
      const allowed = emailVerified && isAllowedLoginEmail(email);

      if (!allowed) {
        setPreviewMode(false);
        setUnsupportedEmail(email || undefined);
        setUser(null);
        setAuthNotice(null);
        setAuthStatusMsg(null);
        setAuthError(null);
        setRoute('unsupported-account');
        try {
          await supabase?.auth.signOut();
        } finally {
          setAuthBusy(false);
          setAuthReady(true);
        }
        return;
      }

      setAuthStatusMsg('Memverifikasi profil UNG dan izin akses...');
      try {
        const profile = await ensureUserProfile(sessionUser);
        setPreviewMode(false);
        setUser(profile);
        setAuthError(null);
        setAuthStatusMsg(null);
        setAuthNotice(
          profile.role === 'admin'
            ? `Masuk sebagai Administrator (${profile.email})`
            : `Masuk sebagai ${profile.email}`
        );
        setRoute((prev) =>
          prev === 'sign-in' || prev === 'sign-up' || prev === 'unsupported-account'
            ? profile.role === 'admin'
              ? 'admin'
              : 'home'
            : prev
        );
        await loadLiveUserData(profile);
      } catch (err) {
        setAuthError(formatReadableError(err));
        setAuthStatusMsg(null);
      } finally {
        setAuthBusy(false);
        setAuthReady(true);
      }
    },
    [loadLiveUserData]
  );

  useEffect(() => {
    if (!supabase || !isSupabaseConfigured) {
      setAuthReady(true);
      return;
    }

    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error) {
          setAuthError(formatReadableError(error));
          setAuthReady(true);
          return;
        }
        syncAuthUser(data.session?.user ?? null);
      })
      .catch((err) => {
        if (!mounted) return;
        setAuthError(formatReadableError(err));
        setAuthReady(true);
      });

    const { data: subscriptionData } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      syncAuthUser(session?.user ?? null);
    });

    return () => {
      mounted = false;
      subscriptionData.subscription.unsubscribe();
    };
  }, [syncAuthUser]);

  const handleGoogleSignIn = async () => {
    if (!supabase || !isSupabaseConfigured) {
      setAuthError(
        'Supabase belum dikonfigurasi. Atur VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY sebelum masuk.'
      );
      return;
    }

    setAuthError(null);
    setAuthStatusMsg('Memeriksa ketersediaan login Google...');
    setAuthBusy(true);

    try {
      const googleEnabled = await checkGoogleProviderEnabled();
      if (!googleEnabled) {
        setAuthStatusMsg(null);
        setAuthError(
          'Login Google belum diaktifkan di Supabase. Buka Dashboard Supabase → Authentication → Providers → Google, aktifkan dengan Google Cloud OAuth Client ID & Secret Anda, lalu tambahkan URL callback Supabase.'
        );
        setAuthBusy(false);
        return;
      }

      setAuthStatusMsg('Mengarahkan ke halaman masuk Google...');
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });
      if (error) {
        setAuthStatusMsg(null);
        setAuthError(formatReadableError(error));
        setAuthBusy(false);
      }
    } catch (err) {
      setAuthStatusMsg(null);
      setAuthError(formatReadableError(err));
      setAuthBusy(false);
    }
  };

  const handleChooseAnotherGoogleAccount = () => {
    void handleGoogleSignIn();
  };

  const handleEnterPreview = () => {
    if (!isPreviewModeAvailable || user) return;
    setAuthError(null);
    setAuthStatusMsg(null);
    setAuthNotice(null);
    setDataError(null);
    setSelectedDemoReport(null);
    setBrowseKeyword('');
    setPreviewMode(true);
    setRoute('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSignOut = async () => {
    if (previewMode) {
      setPreviewMode(false);
      setSelectedDemoReport(null);
      setSelectedReportId(null);
      setBrowseKeyword('');
      setAuthNotice(null);
      setDataError(null);
      setRoute('sign-in');
      return;
    }
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setReports([]);
    setMyReports([]);
    setClaims([]);
    setAdminReports([]);
    setAdminClaims([]);
    setAdminAuditLogs([]);
    setSelectedDemoReport(null);
    setAuthNotice(null);
    setDataError(null);
    setRoute('sign-in');
  };

  const handleChangeAffiliation = async (affiliation: UserAffiliation) => {
    if (previewMode || !user) return;
    try {
      await updateUserAffiliation(user.uid, affiliation);
      setUser({ ...user, affiliation });
    } catch (err) {
      setDataError(formatReadableError(err));
    }
  };

  const handleNavigate = (nextRoute: AppRoute) => {
    if (
      previewMode &&
      (nextRoute === 'report-lost' ||
        nextRoute === 'report-found' ||
        nextRoute === 'submit-claim' ||
        nextRoute === 'admin')
    ) {
      return;
    }
    if (nextRoute !== 'browse') {
      setBrowseKeyword('');
    }
    if (nextRoute !== 'report-details') {
      setSelectedDemoReport(null);
    }
    if (nextRoute === 'chat-room') {
      setChatInitialTab('rooms');
      setChatInitialThreadId(null);
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartDirectChat = async (report: ReportItem) => {
    if (previewMode) throw new Error(PREVIEW_DISABLED_REASON);
    if (!user) throw new Error('Anda harus masuk terlebih dahulu.');
    const thread = await getOrCreateDirectThread(report, user);
    setChatInitialTab('direct');
    setChatInitialThreadId(thread.id);
    setRoute('chat-room');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenReport = (reportId: string, demoItem?: ReportItem) => {
    setSelectedDemoReport(
      demoItem || (previewMode ? PREVIEW_REPORTS.find((r) => r.id === reportId) || null : null)
    );
    setSelectedReportId(reportId);
    setRoute('report-details');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSearchBrowse = (keyword: string) => {
    setBrowseKeyword(keyword);
    setRoute('browse');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLoadPrivateDetails = useCallback(
    async (reportId: string): Promise<ReportPrivateDetails | null> => {
      if (previewMode) return null;
      return fetchReportPrivateDetails(reportId);
    },
    [previewMode]
  );

  const handleCreateReport = async (input: CreateReportInput): Promise<ReportItem> => {
    if (previewMode) throw new Error(PREVIEW_DISABLED_REASON);
    if (!user) throw new Error('Anda harus masuk terlebih dahulu.');
    setSubmitting(true);
    try {
      const created = await createReport(input, user);
      setReports((prev) => [created, ...prev]);
      setMyReports((prev) => [created, ...prev]);
      if (user.role === 'admin') {
        setAdminReports((prev) => [created, ...prev]);
      }
      return created;
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateMyReport = async (reportId: string, input: UpdateMyReportInput) => {
    if (previewMode || !user) return;
    const nextStatus = await updateMyReport(reportId, input);
    const updater = (list: ReportItem[]) =>
      list.map((r) =>
        r.id === reportId
          ? {
              ...r,
              title: input.title,
              category: input.category,
              description: input.description,
              location: input.location,
              campusArea: input.campusArea,
              incidentDate: input.incidentDate,
              status: nextStatus,
              updatedAtMs: Date.now(),
            }
          : r
      );
    setReports(updater);
    setMyReports(updater);
    if (user.role === 'admin') setAdminReports(updater);
  };

  const handleSubmitClaim = async (
    report: ReportItem,
    evidence: string,
    lastSeenContext: string
  ): Promise<ClaimItem> => {
    if (previewMode) throw new Error(PREVIEW_DISABLED_REASON);
    if (!user) throw new Error('Anda harus masuk terlebih dahulu.');
    setSubmitting(true);
    try {
      const created = await submitClaim(report, evidence, lastSeenContext, user);
      setClaims((prev) => [created, ...prev]);
      if (user.role === 'admin') {
        setAdminClaims((prev) => [created, ...prev]);
      }
      return created;
    } finally {
      setSubmitting(false);
    }
  };

  const handleResubmitEvidence = async (
    claimId: string,
    evidence: string,
    lastSeenContext: string
  ) => {
    if (previewMode || !user) return;
    await resubmitClaimEvidence(claimId, evidence, lastSeenContext);
    const updater = (list: ClaimItem[]) =>
      list.map((c) =>
        c.id === claimId
          ? { ...c, evidence, lastSeenContext, status: 'Pending Review' as ClaimStatus }
          : c
      );
    setClaims(updater);
    if (user.role === 'admin') setAdminClaims(updater);
  };

  const handleUpdateReportStatusAdmin = async (
    reportId: string,
    status: ReportStatus,
    adminNote?: string,
    handoverDate?: string
  ) => {
    if (previewMode) throw new Error(PREVIEW_DISABLED_REASON);
    if (!user || user.role !== 'admin') {
      throw new Error('Akses ditolak: diperlukan peran administrator.');
    }
    await moderateReportAdmin(reportId, status, adminNote, handoverDate, user);
    const now = Date.now();
    const updater = (list: ReportItem[]) =>
      list.map((r) =>
        r.id === reportId
          ? {
              ...r,
              status,
              adminNote: adminNote ?? r.adminNote,
              handoverDate: handoverDate ?? r.handoverDate,
              reviewedByEmail: user.email,
              reviewedAtMs: now,
              resolvedByEmail: status === 'Resolved' ? user.email : r.resolvedByEmail,
              resolvedAtMs: status === 'Resolved' ? now : r.resolvedAtMs,
            }
          : r
      );
    setReports(updater);
    setMyReports(updater);
    setAdminReports(updater);
    fetchAdminAuditLogsAdmin().then(setAdminAuditLogs).catch(() => {});
  };

  const handleModerateClaimAdmin = async (
    claimId: string,
    reportId: string,
    nextStatus: ClaimStatus,
    adminNote?: string,
    handoverDate?: string
  ) => {
    if (previewMode) throw new Error(PREVIEW_DISABLED_REASON);
    if (!user || user.role !== 'admin') {
      throw new Error('Akses ditolak: diperlukan peran administrator.');
    }
    await moderateClaimAdmin(claimId, reportId, nextStatus, adminNote, handoverDate, user);
    const now = Date.now();

    const claimUpdater = (list: ClaimItem[]) =>
      list.map((c) =>
        c.id === claimId
          ? {
              ...c,
              status: nextStatus,
              adminNote: adminNote ?? c.adminNote,
              handoverDate: handoverDate ?? c.handoverDate,
              reviewedByEmail: user.email,
              reviewedAtMs: now,
              handoverRecordedByEmail:
                nextStatus === 'Completed' ? user.email : c.handoverRecordedByEmail,
              handoverRecordedAtMs:
                nextStatus === 'Completed' ? now : c.handoverRecordedAtMs,
            }
          : c
      );
    setClaims(claimUpdater);
    setAdminClaims(claimUpdater);

    if (nextStatus === 'Completed' || nextStatus === 'Approved' || nextStatus === 'Rejected') {
      const nextReportStatus: ReportStatus =
        nextStatus === 'Completed'
          ? 'Resolved'
          : nextStatus === 'Approved'
          ? 'Claim Submitted'
          : 'Active';
      const reportUpdater = (list: ReportItem[]) =>
        list.map((r) =>
          r.id === reportId
            ? {
                ...r,
                status: nextReportStatus,
                handoverDate:
                  nextStatus === 'Completed' && handoverDate ? handoverDate : r.handoverDate,
                reviewedByEmail: user.email,
                reviewedAtMs: now,
                resolvedByEmail:
                  nextStatus === 'Completed' ? user.email : r.resolvedByEmail,
                resolvedAtMs: nextStatus === 'Completed' ? now : r.resolvedAtMs,
              }
            : r
        );
      setReports(reportUpdater);
      setMyReports(reportUpdater);
      setAdminReports(reportUpdater);
    }
    fetchAdminAuditLogsAdmin().then(setAdminAuditLogs).catch(() => {});
  };

  const handleDeleteReportAdmin = async (reportId: string) => {
    if (previewMode) throw new Error(PREVIEW_DISABLED_REASON);
    if (!user || user.role !== 'admin') {
      throw new Error('Akses ditolak: diperlukan peran administrator.');
    }
    await deleteReportAdmin(reportId);
    setReports((prev) => prev.filter((r) => r.id !== reportId));
    setMyReports((prev) => prev.filter((r) => r.id !== reportId));
    setAdminReports((prev) => prev.filter((r) => r.id !== reportId));
    setClaims((prev) => prev.filter((c) => c.reportId !== reportId));
    setAdminClaims((prev) => prev.filter((c) => c.reportId !== reportId));
    if (selectedReportId === reportId) {
      setSelectedReportId(null);
    }
    fetchAdminAuditLogsAdmin().then(setAdminAuditLogs).catch(() => {});
  };

  const handleDeleteClaimAdmin = async (claimId: string) => {
    if (previewMode) throw new Error(PREVIEW_DISABLED_REASON);
    if (!user || user.role !== 'admin') {
      throw new Error('Akses ditolak: diperlukan peran administrator.');
    }
    await deleteClaimAdmin(claimId);
    setClaims((prev) => prev.filter((c) => c.id !== claimId));
    setAdminClaims((prev) => prev.filter((c) => c.id !== claimId));
    fetchAdminAuditLogsAdmin().then(setAdminAuditLogs).catch(() => {});
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-light-surface flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center animate-pulse">
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              travel_explore
            </span>
          </div>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Memuat UNG Find...
          </span>
        </div>
      </div>
    );
  }

  const isPreviewActive = isPreviewModeAvailable && previewMode && !user;
  const activeUser = isPreviewActive ? PREVIEW_USER : user;

  if (
    !activeUser ||
    route === 'sign-in' ||
    route === 'sign-up' ||
    route === 'unsupported-account'
  ) {
    const authMode =
      route === 'sign-up' || route === 'unsupported-account' ? route : 'sign-in';
    return (
      <AuthPage
        mode={authMode}
        attemptedEmail={unsupportedEmail}
        authError={authError}
        statusMessage={authStatusMsg}
        busy={authBusy}
        onModeChange={(next) => {
          setAuthError(null);
          setRoute(next);
        }}
        onGoogleSignIn={handleGoogleSignIn}
        onChooseAnotherGoogleAccount={handleChooseAnotherGoogleAccount}
        onEnterPreview={isPreviewModeAvailable ? handleEnterPreview : undefined}
      />
    );
  }

  const activeReports = isPreviewActive ? PREVIEW_REPORTS : reports;
  const allKnownReports =
    !isPreviewActive && adminReports.length > 0 ? adminReports : activeReports;
  const selectedReport =
    selectedDemoReport ||
    allKnownReports.find((r) => r.id === selectedReportId) ||
    activeReports[0] ||
    null;

  return (
    <AppShell
      currentRoute={route}
      user={activeUser}
      authNotice={isPreviewActive ? null : authNotice}
      dataError={isPreviewActive ? null : dataError}
      previewMode={isPreviewActive}
      onDismissNotice={() => setAuthNotice(null)}
      onDismissError={() => setDataError(null)}
      onChangeAffiliation={handleChangeAffiliation}
      onNavigate={handleNavigate}
      onSignOut={handleSignOut}
    >
      {route === 'home' && (
        <HomeDashboard
          user={activeUser}
          reports={activeReports}
          loading={isPreviewActive ? false : dataLoading}
          previewMode={isPreviewActive}
          onNavigate={handleNavigate}
          onSearchBrowse={handleSearchBrowse}
          onOpenReport={handleOpenReport}
        />
      )}

      {route === 'browse' && (
        <BrowseReports
          reports={activeReports}
          loading={isPreviewActive ? false : dataLoading}
          initialKeyword={browseKeyword}
          previewMode={isPreviewActive}
          onNavigate={handleNavigate}
          onOpenReport={handleOpenReport}
        />
      )}

      {route === 'report-details' && (
        selectedReport ? (
          <ReportDetails
            report={selectedReport}
            user={activeUser}
            previewMode={isPreviewActive}
            loadPrivateDetails={handleLoadPrivateDetails}
            onNavigate={handleNavigate}
            onStartClaim={(rep) => {
              if (isPreviewActive) return;
              setSelectedReportId(rep.id);
              setRoute('submit-claim');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onStartDirectChat={handleStartDirectChat}
          />
        ) : (
          <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-12 text-center flex flex-col items-center gap-4">
            <h1 className="font-headline text-headline-md text-light-on-surface">
              Laporan tidak ditemukan
            </h1>
            <button
              type="button"
              onClick={() => handleNavigate('browse')}
              className="px-5 py-2.5 rounded-md bg-light-primary text-light-on-primary font-body text-label-md"
            >
              Jelajahi Laporan
            </button>
          </main>
        )
      )}

      {!isPreviewActive && route === 'report-lost' && (
        <ReportItemWizard
          mode="Lost"
          user={activeUser}
          submitting={submitting}
          onNavigate={handleNavigate}
          onSubmitReport={handleCreateReport}
        />
      )}

      {!isPreviewActive && route === 'report-found' && (
        <ReportItemWizard
          mode="Found"
          user={activeUser}
          submitting={submitting}
          onNavigate={handleNavigate}
          onSubmitReport={handleCreateReport}
        />
      )}

      {!isPreviewActive && route === 'submit-claim' && selectedReport && (
        <SubmitClaim
          report={selectedReport}
          submitting={submitting}
          onNavigate={handleNavigate}
          onCancel={() => setRoute('report-details')}
          onSubmitClaim={handleSubmitClaim}
        />
      )}

      {route === 'my-reports' && (
        <MyReports
          reports={isPreviewActive ? [] : myReports}
          loading={isPreviewActive ? false : dataLoading}
          error={isPreviewActive ? null : dataError}
          previewMode={isPreviewActive}
          onRetry={isPreviewActive ? undefined : () => loadLiveUserData(activeUser)}
          onNavigate={handleNavigate}
          onOpenReport={(id) => handleOpenReport(id)}
          onUpdateMyReport={handleUpdateMyReport}
        />
      )}

      {route === 'my-claims' && (
        <MyClaims
          claims={isPreviewActive ? [] : claims}
          loading={isPreviewActive ? false : dataLoading}
          error={isPreviewActive ? null : dataError}
          previewMode={isPreviewActive}
          onRetry={isPreviewActive ? undefined : () => loadLiveUserData(activeUser)}
          onNavigate={handleNavigate}
          onOpenReport={(id) => handleOpenReport(id)}
          onResubmitEvidence={handleResubmitEvidence}
        />
      )}

      {route === 'chat-room' && (
        <ChatRoomPage
          user={activeUser}
          previewMode={isPreviewActive}
          initialTab={chatInitialTab}
          initialThreadId={chatInitialThreadId}
          onNavigate={handleNavigate}
          onOpenReport={(id) => handleOpenReport(id)}
        />
      )}

      {!isPreviewActive && route === 'admin' && (
        <AdministratorDashboard
          user={activeUser}
          reports={adminReports}
          claims={adminClaims}
          auditLogs={adminAuditLogs}
          loadPrivateDetails={handleLoadPrivateDetails}
          onNavigate={handleNavigate}
          onUpdateReportStatus={handleUpdateReportStatusAdmin}
          onModerateClaim={handleModerateClaimAdmin}
          onDeleteReport={handleDeleteReportAdmin}
          onDeleteClaim={handleDeleteClaimAdmin}
        />
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
