import { useCallback, useEffect, useRef, useState } from 'react';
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
  autoCloseStaleReportsAdmin,
  createReport,
  deleteClaimAdmin,
  deleteMyReport,
  deleteReportAdmin,
  ensureUserProfile,
  fetchActiveAnnouncements,
  fetchAdminAuditLogsAdmin,
  fetchAllClaimsAdmin,
  fetchAllReportsAdmin,
  fetchMyActiveRestriction,
  fetchMyClaims,
  fetchMyReports,
  fetchPublicReports,
  fetchReportPrivateDetails,
  isPublicAccessBlockedError,
  moderateClaimAdmin,
  moderateReportAdmin,
  resolveMyReport,
  resubmitClaimEvidence,
  submitClaim,
  updateMyDisplayName,
  updateMyReport,
} from './services/supabaseService';
import {
  GuestIdentity,
  dismissGuestNamePrompt,
  getOrCreateGuestIdentity,
  getSavedAccountDisplayName,
  guestToUserProfile,
  sanitizeDisplayName,
  saveAccountDisplayName,
  updateGuestDisplayName,
} from './utils/guestIdentity';
import {
  AdminAuditLogItem,
  AppNotificationItem,
  AppRoute,
  CHAT_ROOMS,
  CampusAnnouncementItem,
  ChatRoomId,
  ClaimItem,
  ClaimStatus,
  ReportItem,
  ReportPrivateDetails,
  ReportStatus,
  UserProfile,
  UserRestrictionItem,
  isAllowedLoginEmail,
  isDesignatedAdminEmail,
} from './types';
import {
  PREVIEW_DISABLED_REASON,
  PREVIEW_REPORTS,
  PREVIEW_USER,
  isPreviewModeAvailable,
} from './data/previewConfig';
import {
  getOrCreateDirectThread,
  subscribeCampusAnnouncements,
  subscribeGlobalChatMessages,
  subscribeGlobalDirectMessages,
  subscribeNewLostReports,
} from './services/chatService';
import { playNotificationChime } from './utils/sound';
import {
  ThemeMode,
  applyTheme,
  getInitialTheme,
  getStoredTheme,
  transitionThemeChange,
} from './utils/theme';

const MAX_NOTIFICATIONS = 30;
const EMPTY_ROOM_UNREAD: Record<ChatRoomId, number> = {
  umum: 0,
  'barang-hilang': 0,
  'barang-temuan': 0,
};

function getNotifStorageKey(uid: string): string {
  return `ungfind_notifications_${uid}`;
}

function loadStoredNotifications(uid: string): AppNotificationItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getNotifStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_NOTIFICATIONS) as AppNotificationItem[];
  } catch {
    return [];
  }
}

function saveStoredNotifications(uid: string, items: AppNotificationItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      getNotifStorageKey(uid),
      JSON.stringify(items.slice(0, MAX_NOTIFICATIONS))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function getBrowserNotifPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return window.Notification.permission;
}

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
  if (lower.includes('invalid_request') || lower.includes('unauthorized_client')) {
    return 'Permintaan masuk Google tidak valid atau belum diizinkan pada konfigurasi layanan.';
  }
  if (lower.includes('server_error') || lower.includes('temporarily_unavailable')) {
    return 'Layanan masuk Google sedang mengalami gangguan sementara. Silakan coba lagi sebentar lagi.';
  }
  return 'Gagal menyelesaikan proses masuk Google. Silakan coba kembali.';
}

function isAdminEntryRequested(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const search = new URLSearchParams(window.location.search);
  return path === '/admin' || hash === '#admin' || search.get('admin') === '1';
}

function clearAdminEntryUrl(): void {
  if (typeof window === 'undefined') return;
  if (isAdminEntryRequested()) {
    window.history.replaceState({}, document.title, '/');
  }
}

function AppContent() {
  const [guestIdentity, setGuestIdentity] = useState<GuestIdentity>(() =>
    getOrCreateGuestIdentity()
  );
  const [authReady, setAuthReady] = useState(true);
  const [user, setUser] = useState<UserProfile>(() =>
    guestToUserProfile(getOrCreateGuestIdentity())
  );
  const [isGuestSession, setIsGuestSession] = useState(true);
  const [fallbackPreview, setFallbackPreview] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<'missing-env' | 'missing-0013' | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [route, setRoute] = useState<AppRoute>(() =>
    isAdminEntryRequested() ? 'sign-in' : 'home'
  );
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
  const [announcements, setAnnouncements] = useState<CampusAnnouncementItem[]>([]);
  const [activeRestriction, setActiveRestriction] = useState<UserRestrictionItem | null>(null);
  const [selectedDemoReport, setSelectedDemoReport] = useState<ReportItem | null>(null);
  const [manualNameModalOpen, setManualNameModalOpen] = useState(false);
  const [firstVisitNameDismissedInSession, setFirstVisitNameDismissedInSession] = useState(false);
  const [navDirection, setNavDirection] = useState<'neutral' | 'forward' | 'back'>('neutral');
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());

  const [dataLoading, setDataLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [prefillLostReport, setPrefillLostReport] = useState<ReportItem | null>(null);
  const [browseKeyword, setBrowseKeyword] = useState('');
  const [chatInitialTab, setChatInitialTab] = useState<'rooms' | 'direct'>('rooms');
  const [chatInitialRoom, setChatInitialRoom] = useState<ChatRoomId>('umum');
  const [chatInitialThreadId, setChatInitialThreadId] = useState<string | null>(null);

  const [notifications, setNotifications] = useState<AppNotificationItem[]>([]);
  const [activeToast, setActiveToast] = useState<AppNotificationItem | null>(null);
  const [bellPulse, setBellPulse] = useState(false);
  const [unreadRoomCounts, setUnreadRoomCounts] =
    useState<Record<ChatRoomId, number>>(EMPTY_ROOM_UNREAD);
  const [unreadDirectCounts, setUnreadDirectCounts] = useState<Record<string, number>>({});
  const [browserNotifPermission, setBrowserNotifPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getBrowserNotifPermission());
  const [browserNotifEnabled, setBrowserNotifEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('ungfind_browser_notif') === 'true';
    } catch {
      return false;
    }
  });
  const [notifSoundEnabled, setNotifSoundEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem('ungfind_notif_sound');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const routeRef = useRef<AppRoute>(route);
  const activeChatTabRef = useRef<'rooms' | 'direct'>('rooms');
  const activeChatRoomRef = useRef<ChatRoomId>('umum');
  const activeDirectThreadRef = useRef<string | null>(null);
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);
  const bellTimerRef = useRef<number | null>(null);

  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const handleMediaChange = (e: MediaQueryListEvent) => {
      if (!getStoredTheme()) {
        setTheme(e.matches ? 'dark' : 'light');
      }
    };
    mql.addEventListener('change', handleMediaChange);
    return () => mql.removeEventListener('change', handleMediaChange);
  }, []);

  const handleToggleTheme = useCallback(
    (e?: React.MouseEvent<HTMLButtonElement>) => {
      const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
      transitionThemeChange(
        next,
        () => setTheme(next),
        e?.currentTarget ?? null
      );
    },
    [theme]
  );

  const pushNotification = useCallback(
    (item: AppNotificationItem) => {
      if (!user) return;
      setNotifications((prev) => {
        if (prev.some((existing) => existing.id === item.id)) return prev;
        const next = [item, ...prev].slice(0, MAX_NOTIFICATIONS);
        saveStoredNotifications(user.uid, next);
        return next;
      });

      setActiveToast(item);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => {
        setActiveToast((curr) => (curr?.id === item.id ? null : curr));
      }, 5500);

      setBellPulse(true);
      if (bellTimerRef.current) window.clearTimeout(bellTimerRef.current);
      bellTimerRef.current = window.setTimeout(() => {
        setBellPulse(false);
      }, 750);

      if (notifSoundEnabled) {
        playNotificationChime();
      }

      if (
        browserNotifEnabled &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted' &&
        document.hidden
      ) {
        try {
          new window.Notification(item.title, {
            body: item.body,
            tag: item.id,
          });
        } catch {
          // Ignore environments that restrict Notification constructor
        }
      }
    },
    [user, browserNotifEnabled, notifSoundEnabled]
  );

  // Load saved notifications for current user / guest device
  useEffect(() => {
    if (!user || previewMode || fallbackPreview) {
      setNotifications([]);
      setUnreadRoomCounts(EMPTY_ROOM_UNREAD);
      setUnreadDirectCounts({});
      setActiveToast(null);
      return;
    }
    const saved = loadStoredNotifications(user.uid);
    setNotifications(saved);
    // Hydrate unread chat bubbles from unread stored chat notifications
    const roomCounts: Record<ChatRoomId, number> = { ...EMPTY_ROOM_UNREAD };
    const dmCounts: Record<string, number> = {};
    for (const item of saved) {
      seenEventIdsRef.current.add(item.id);
      if (item.read) continue;
      if (item.kind === 'chat_room' && item.roomId) {
        roomCounts[item.roomId] = (roomCounts[item.roomId] || 0) + 1;
      } else if (item.kind === 'direct_message' && item.threadId) {
        dmCounts[item.threadId] = (dmCounts[item.threadId] || 0) + 1;
      }
    }
    setUnreadRoomCounts(roomCounts);
    setUnreadDirectCounts(dmCounts);
  }, [user, previewMode, fallbackPreview]);

  // Global Supabase Realtime subscriptions for incoming chats & new lost reports
  useEffect(() => {
    if (!user || previewMode || fallbackPreview || !isSupabaseConfigured) return;

    const roomLabels = new Map(CHAT_ROOMS.map((r) => [r.id, r.label]));

    const unsubChat = subscribeGlobalChatMessages((msg) => {
      if (msg.senderId === user.uid) return;
      const eventId = `chat:${msg.id}`;
      if (seenEventIdsRef.current.has(eventId)) return;
      seenEventIdsRef.current.add(eventId);

      const viewingThisRoom =
        routeRef.current === 'chat-room' &&
        activeChatTabRef.current === 'rooms' &&
        activeChatRoomRef.current === msg.roomId;

      if (viewingThisRoom) return;

      setUnreadRoomCounts((prev) => ({
        ...prev,
        [msg.roomId]: (prev[msg.roomId] || 0) + 1,
      }));

      const roomName = roomLabels.get(msg.roomId) || msg.roomId;
      pushNotification({
        id: eventId,
        kind: 'chat_room',
        title: `Pesan baru di ${roomName}`,
        body: `${msg.senderName}: ${msg.body}`,
        createdAtMs: msg.createdAtMs,
        read: false,
        roomId: msg.roomId,
      });
    });

    const unsubDirect = subscribeGlobalDirectMessages((msg) => {
      if (msg.senderId === user.uid) return;
      const eventId = `dm:${msg.id}`;
      if (seenEventIdsRef.current.has(eventId)) return;
      seenEventIdsRef.current.add(eventId);

      const viewingThisThread =
        routeRef.current === 'chat-room' &&
        activeChatTabRef.current === 'direct' &&
        activeDirectThreadRef.current === msg.threadId;

      if (viewingThisThread) return;

      setUnreadDirectCounts((prev) => ({
        ...prev,
        [msg.threadId]: (prev[msg.threadId] || 0) + 1,
      }));

      pushNotification({
        id: eventId,
        kind: 'direct_message',
        title: `Chat dari ${msg.senderName}`,
        body: msg.body,
        createdAtMs: msg.createdAtMs,
        read: false,
        threadId: msg.threadId,
      });
    });

    const unsubLost = subscribeNewLostReports((lostRep) => {
      if (lostRep.reporterId === user.uid) return;
      const eventId = `lost:${lostRep.id}`;
      if (seenEventIdsRef.current.has(eventId)) return;
      seenEventIdsRef.current.add(eventId);

      pushNotification({
        id: eventId,
        kind: 'new_lost_item',
        title: 'Laporan Barang Hilang Baru',
        body: lostRep.location
          ? `${lostRep.title} — ${lostRep.location}`
          : lostRep.title,
        createdAtMs: lostRep.createdAtMs,
        read: false,
        reportId: lostRep.id,
      });

      fetchPublicReports()
        .then((pub) => {
          setReports((prev) => {
            const byId = new Map<string, ReportItem>();
            for (const r of pub) byId.set(r.id, r);
            for (const r of prev) {
              if (!byId.has(r.id)) byId.set(r.id, r);
            }
            return Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
          });
        })
        .catch(() => {});
    });

    const unsubAnnouncements = subscribeCampusAnnouncements(() => {
      fetchActiveAnnouncements()
        .then(setAnnouncements)
        .catch(() => {});
    });

    return () => {
      unsubChat();
      unsubDirect();
      unsubLost();
      unsubAnnouncements();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (bellTimerRef.current) window.clearTimeout(bellTimerRef.current);
    };
  }, [user, previewMode, fallbackPreview, pushNotification]);

  const handleChatViewChange = useCallback(
    (view: { tab: 'rooms' | 'direct'; roomId: ChatRoomId; threadId: string | null }) => {
      activeChatTabRef.current = view.tab;
      activeChatRoomRef.current = view.roomId;
      activeDirectThreadRef.current = view.threadId;

      if (view.tab === 'rooms') {
        setUnreadRoomCounts((prev) => {
          if (!prev[view.roomId]) return prev;
          return { ...prev, [view.roomId]: 0 };
        });
        setNotifications((prev) => {
          let changed = false;
          const next = prev.map((item) => {
            if (!item.read && item.kind === 'chat_room' && item.roomId === view.roomId) {
              changed = true;
              return { ...item, read: true };
            }
            return item;
          });
          if (changed && user) {
            saveStoredNotifications(user.uid, next);
            return next;
          }
          return prev;
        });
      } else if (view.tab === 'direct' && view.threadId) {
        const activeTid = view.threadId;
        setUnreadDirectCounts((prev) => {
          if (!prev[activeTid]) return prev;
          const next = { ...prev };
          delete next[activeTid];
          return next;
        });
        setNotifications((prev) => {
          let changed = false;
          const next = prev.map((item) => {
            if (!item.read && item.kind === 'direct_message' && item.threadId === activeTid) {
              changed = true;
              return { ...item, read: true };
            }
            return item;
          });
          if (changed && user) {
            saveStoredNotifications(user.uid, next);
            return next;
          }
          return prev;
        });
      }
    },
    [user]
  );

  const handleToggleBrowserNotif = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (browserNotifEnabled && browserNotifPermission === 'granted') {
      setBrowserNotifEnabled(false);
      try {
        window.localStorage.setItem('ungfind_browser_notif', 'false');
      } catch {}
      return;
    }
    const perm = await window.Notification.requestPermission();
    setBrowserNotifPermission(perm);
    const enabled = perm === 'granted';
    setBrowserNotifEnabled(enabled);
    try {
      window.localStorage.setItem('ungfind_browser_notif', String(enabled));
    } catch {}
  };

  const handleToggleNotifSound = () => {
    setNotifSoundEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('ungfind_notif_sound', String(next));
      } catch {}
      if (next) {
        playNotificationChime();
      }
      return next;
    });
  };

  const handleMarkAllNotificationsRead = () => {
    setNotifications((prev) => {
      const next = prev.map((item) => ({ ...item, read: true }));
      if (user) saveStoredNotifications(user.uid, next);
      return next;
    });
    setUnreadRoomCounts(EMPTY_ROOM_UNREAD);
    setUnreadDirectCounts({});
  };

  const handleClearNotifications = () => {
    setNotifications([]);
    if (user) saveStoredNotifications(user.uid, []);
    setUnreadRoomCounts(EMPTY_ROOM_UNREAD);
    setUnreadDirectCounts({});
  };

  const handleNotificationClick = (item: AppNotificationItem) => {
    setActiveToast(null);
    setNotifications((prev) => {
      const next = prev.map((n) => (n.id === item.id ? { ...n, read: true } : n));
      if (user) saveStoredNotifications(user.uid, next);
      return next;
    });

    if (item.kind === 'chat_room') {
      const targetRoom = item.roomId || 'umum';
      setChatInitialTab('rooms');
      setChatInitialRoom(targetRoom);
      setChatInitialThreadId(null);
      setUnreadRoomCounts((prev) => ({ ...prev, [targetRoom]: 0 }));
      setRoute('chat-room');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (item.kind === 'direct_message') {
      const targetThread = item.threadId || null;
      setChatInitialTab('direct');
      setChatInitialThreadId(targetThread);
      if (targetThread) {
        setUnreadDirectCounts((prev) => {
          const next = { ...prev };
          delete next[targetThread];
          return next;
        });
      }
      setRoute('chat-room');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (item.kind === 'new_lost_item' && item.reportId) {
      setSelectedDemoReport(null);
      setSelectedReportId(item.reportId);
      setRoute('report-details');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const loadLiveUserData = useCallback(
    async (profile: UserProfile, asGuest = true, ownerToken?: string) => {
      setDataLoading(true);
      setDataError(null);
      try {
        const [pubReports, userReports, userClaims, activeAnns, restriction] =
          await Promise.all([
            fetchPublicReports(),
            fetchMyReports(profile.uid, asGuest ? ownerToken : undefined),
            fetchMyClaims(profile.uid, asGuest ? ownerToken : undefined),
            fetchActiveAnnouncements().catch(() => [] as CampusAnnouncementItem[]),
            asGuest
              ? Promise.resolve(null)
              : fetchMyActiveRestriction(profile.uid).catch(() => null),
          ]);

        setFallbackPreview(false);
        setFallbackReason(null);
        const byId = new Map<string, ReportItem>();
        for (const r of pubReports) byId.set(r.id, r);
        for (const r of userReports) {
          if (!byId.has(r.id)) byId.set(r.id, r);
        }

        setReports(Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs));
        setMyReports(userReports);
        setClaims(userClaims);
        setAnnouncements(activeAnns);
        setActiveRestriction(restriction);

        if (!asGuest && profile.role === 'admin') {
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
        if (asGuest && isPublicAccessBlockedError(err)) {
          setFallbackPreview(true);
          setFallbackReason('missing-0013');
          setReports(PREVIEW_REPORTS);
          setMyReports([]);
          setClaims([]);
          setAnnouncements([]);
          setDataError(null);
          setAuthNotice(null);
        } else {
          setDataError(formatReadableError(err));
        }
      } finally {
        setDataLoading(false);
      }
    },
    []
  );

  const guestIdentityRef = useRef<GuestIdentity>(guestIdentity);
  useEffect(() => {
    guestIdentityRef.current = guestIdentity;
  }, [guestIdentity]);

const ADMIN_LOGIN_PENDING_KEY = 'ungfind_admin_login_pending';

function consumeAdminLoginPending(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const val = window.sessionStorage.getItem(ADMIN_LOGIN_PENDING_KEY) === '1';
    window.sessionStorage.removeItem(ADMIN_LOGIN_PENDING_KEY);
    return val;
  } catch {
    return false;
  }
}

function markAdminLoginPending(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(ADMIN_LOGIN_PENDING_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

const syncAuthUser = useCallback(
    async (sessionUser: User | null) => {
      const currentGuest = guestIdentityRef.current;

      if (!sessionUser) {
        consumeAdminLoginPending();
        const guestProfile = guestToUserProfile(currentGuest);
        setIsGuestSession(true);
        setUser(guestProfile);
        setAdminReports([]);
        setAdminClaims([]);
        setAdminAuditLogs([]);
        setActiveRestriction(null);
        setAuthBusy(false);
        setAuthStatusMsg(null);
        setAuthReady(true);
        await loadLiveUserData(guestProfile, true, currentGuest.ownerToken);
        return;
      }

      const wasExplicitAdminAttempt =
        consumeAdminLoginPending() ||
        routeRef.current === 'sign-in' ||
        routeRef.current === 'sign-up' ||
        routeRef.current === 'unsupported-account';

      const email = sessionUser.email || '';
      const emailVerified = Boolean(
        sessionUser.email_confirmed_at || sessionUser.user_metadata?.email_verified
      );
      const allowed = emailVerified && isAllowedLoginEmail(email);

      if (!allowed) {
        const guestProfile = guestToUserProfile(currentGuest);
        setPreviewMode(false);
        setIsGuestSession(true);
        setUser(guestProfile);
        setAuthNotice(null);
        setAuthStatusMsg(null);
        setAuthError(null);
        if (wasExplicitAdminAttempt) {
          setUnsupportedEmail(email || undefined);
          setRoute('unsupported-account');
        } else {
          setUnsupportedEmail(undefined);
          setRoute((prev) =>
            prev === 'sign-in' || prev === 'sign-up' || prev === 'unsupported-account'
              ? 'home'
              : prev
          );
          void loadLiveUserData(guestProfile, true, currentGuest.ownerToken);
        }
        try {
          await supabase?.auth.signOut();
        } finally {
          setAuthBusy(false);
          setAuthReady(true);
        }
        return;
      }

      setAuthStatusMsg('Memverifikasi izin akses administrator...');
      try {
        const savedAccountName = getSavedAccountDisplayName(sessionUser.id);
        const preferredName =
          savedAccountName ||
          (currentGuest.hasCustomName ? currentGuest.displayName : undefined);
        const profile = await ensureUserProfile(sessionUser, 'student', preferredName);
        if (profile.role !== 'admin') {
          const guestProfile = guestToUserProfile(currentGuest);
          setPreviewMode(false);
          setIsGuestSession(true);
          setUser(guestProfile);
          setAuthNotice(null);
          setAuthStatusMsg(null);
          setAuthError(null);
          if (wasExplicitAdminAttempt) {
            setUnsupportedEmail(email || undefined);
            setRoute('unsupported-account');
          } else {
            setUnsupportedEmail(undefined);
            setRoute((prev) =>
              prev === 'sign-in' || prev === 'sign-up' || prev === 'unsupported-account'
                ? 'home'
                : prev
            );
            await loadLiveUserData(guestProfile, true, currentGuest.ownerToken);
          }
          await supabase?.auth.signOut();
          return;
        }

        saveAccountDisplayName(profile.uid, profile.displayName);
        setPreviewMode(false);
        setFallbackPreview(false);
        setIsGuestSession(false);
        setUser(profile);
        setAuthError(null);
        setAuthStatusMsg(null);
        setAuthNotice(`Masuk sebagai Administrator (${profile.displayName || profile.email})`);
        setRoute((prev) =>
          wasExplicitAdminAttempt ||
          prev === 'sign-in' ||
          prev === 'sign-up' ||
          prev === 'unsupported-account'
            ? 'admin'
            : prev
        );
        await loadLiveUserData(profile, false);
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
      setFallbackPreview(true);
      setFallbackReason('missing-env');
      setReports(PREVIEW_REPORTS);
      setAuthReady(true);
      return;
    }

    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error) {
          const currentGuest = guestIdentityRef.current;
          const guestProfile = guestToUserProfile(currentGuest);
          setIsGuestSession(true);
          setUser(guestProfile);
          void loadLiveUserData(guestProfile, true, currentGuest.ownerToken);
          setAuthReady(true);
          return;
        }
        void syncAuthUser(data.session?.user ?? null);
      })
      .catch(() => {
        if (!mounted) return;
        const currentGuest = guestIdentityRef.current;
        const guestProfile = guestToUserProfile(currentGuest);
        setIsGuestSession(true);
        setUser(guestProfile);
        void loadLiveUserData(guestProfile, true, currentGuest.ownerToken);
        setAuthReady(true);
      });

    const { data: subscriptionData } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      void syncAuthUser(session?.user ?? null);
    });

    return () => {
      mounted = false;
      subscriptionData.subscription.unsubscribe();
    };
  }, [syncAuthUser, loadLiveUserData]);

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

      markAdminLoginPending();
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
        consumeAdminLoginPending();
        setAuthStatusMsg(null);
        setAuthError(formatReadableError(error));
        setAuthBusy(false);
      }
    } catch (err) {
      consumeAdminLoginPending();
      setAuthStatusMsg(null);
      setAuthError(formatReadableError(err));
      setAuthBusy(false);
    }
  };

  const handleChooseAnotherGoogleAccount = () => {
    void handleGoogleSignIn();
  };

  const handleEmailPasswordSignIn = async (rawEmail: string, password: string) => {
    if (!supabase || !isSupabaseConfigured) {
      setAuthError(
        'Supabase belum dikonfigurasi. Atur VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY sebelum masuk.'
      );
      return;
    }

    const cleanEmail = rawEmail.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setAuthError('Masukkan email dan kata sandi administrator.');
      return;
    }

    setAuthError(null);
    setAuthStatusMsg('Memeriksa akun administrator...');
    setAuthBusy(true);
    markAdminLoginPending();

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error) {
        consumeAdminLoginPending();
        setAuthStatusMsg(null);
        const lower = error.message.toLowerCase();
        if (lower.includes('invalid login credentials')) {
          setAuthError(
            'Email atau kata sandi salah. Jika Anda biasanya memakai Google, silakan klik "Masuk dengan Google" atau pilih tab "Tautan Email".'
          );
        } else {
          setAuthError(formatReadableError(error));
        }
        setAuthBusy(false);
        return;
      }

      if (data.user) {
        await syncAuthUser(data.user);
      }
    } catch (err) {
      consumeAdminLoginPending();
      setAuthStatusMsg(null);
      setAuthError(formatReadableError(err));
      setAuthBusy(false);
    }
  };

  const handleMagicLinkSignIn = async (rawEmail: string) => {
    if (!supabase || !isSupabaseConfigured) {
      setAuthError(
        'Supabase belum dikonfigurasi. Atur VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY sebelum masuk.'
      );
      return;
    }

    const cleanEmail = rawEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setAuthError('Masukkan email administrator terlebih dahulu.');
      return;
    }

    setAuthError(null);
    setAuthStatusMsg('Mengirim tautan masuk ke email administrator...');
    setAuthBusy(true);
    markAdminLoginPending();

    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          emailRedirectTo: `${window.location.origin}/?admin=1`,
          shouldCreateUser: isDesignatedAdminEmail(cleanEmail),
        },
      });

      if (error) {
        consumeAdminLoginPending();
        setAuthStatusMsg(null);
        setAuthError(formatReadableError(error));
        setAuthBusy(false);
        return;
      }

      setAuthStatusMsg(
        'Tautan masuk telah dikirim ke email Anda. Buka kotak masuk dan klik tautan tersebut di peramban ini untuk masuk ke Panel Admin.'
      );
      setAuthBusy(false);
    } catch (err) {
      consumeAdminLoginPending();
      setAuthStatusMsg(null);
      setAuthError(formatReadableError(err));
      setAuthBusy(false);
    }
  };

  const handleEnterPreview = () => {
    if (!isPreviewModeAvailable) return;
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

  const handleUpdateDisplayName = async (nextName: string): Promise<void> => {
    const cleanName = sanitizeDisplayName(nextName);
    if (cleanName.length < 2) {
      throw new Error('Nama tampilan minimal terdiri dari 2 karakter.');
    }

    if (isGuestSession) {
      const updated = updateGuestDisplayName(cleanName);
      setGuestIdentity(updated);
      setFirstVisitNameDismissedInSession(true);
      setUser(guestToUserProfile(updated));
      setAuthNotice(`Nama tampilan disimpan sebagai "${updated.displayName}".`);
      return;
    }

    const savedName = await updateMyDisplayName(user.uid, cleanName);
    saveAccountDisplayName(user.uid, savedName);
    const updatedGuest = updateGuestDisplayName(savedName);
    setGuestIdentity(updatedGuest);
    setUser((prev) => ({ ...prev, displayName: savedName }));
    setAuthNotice(`Nama tampilan disimpan sebagai "${savedName}" dan akan tetap digunakan saat login kembali.`);
  };

  const handleCloseNameModal = (dismissPrompt = false) => {
    setManualNameModalOpen(false);
    if (dismissPrompt) {
      const updated = dismissGuestNamePrompt();
      setGuestIdentity(updated);
      setFirstVisitNameDismissedInSession(true);
    }
  };

  const handleOpenAdminLogin = () => {
    setAuthError(null);
    setAuthStatusMsg(null);
    if (user.role === 'admin') {
      setRoute('admin');
    } else {
      setRoute('sign-in');
    }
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
      setRoute('home');
      return;
    }
    if (fallbackPreview) {
      if (isSupabaseConfigured) {
        await loadLiveUserData(user, true, guestIdentity.ownerToken);
      }
      return;
    }
    if (supabase) {
      await supabase.auth.signOut();
    }
    const guestProfile = guestToUserProfile(guestIdentity);
    setIsGuestSession(true);
    setUser(guestProfile);
    setAdminReports([]);
    setAdminClaims([]);
    setAdminAuditLogs([]);
    setActiveRestriction(null);
    setSelectedDemoReport(null);
    setAuthNotice('Anda kembali ke mode pengguna tanpa login.');
    setDataError(null);
    setNotifications([]);
    setActiveToast(null);
    setUnreadRoomCounts(EMPTY_ROOM_UNREAD);
    setUnreadDirectCounts({});
    seenEventIdsRef.current.clear();
    clearAdminEntryUrl();
    setRoute('home');
    if (isSupabaseConfigured) {
      void loadLiveUserData(guestProfile, true, guestIdentity.ownerToken);
    }
  };

  const handleNavigate = (nextRoute: AppRoute) => {
    if (nextRoute === 'admin' && user.role !== 'admin') {
      handleOpenAdminLogin();
      return;
    }
    if (
      (previewMode || fallbackPreview) &&
      (nextRoute === 'report-lost' ||
        nextRoute === 'report-found' ||
        nextRoute === 'submit-claim')
    ) {
      return;
    }
    if (nextRoute !== 'browse') {
      setBrowseKeyword('');
    }
    if (nextRoute !== 'report-details') {
      setSelectedDemoReport(null);
    }
    if (nextRoute !== 'report-found') {
      setPrefillLostReport(null);
    }
    if (nextRoute === 'chat-room') {
      const roomUnreadSum =
        (unreadRoomCounts.umum || 0) +
        (unreadRoomCounts['barang-hilang'] || 0) +
        (unreadRoomCounts['barang-temuan'] || 0);
      const dmEntries = Object.entries(unreadDirectCounts).filter(([, c]) => c > 0);
      if (roomUnreadSum === 0 && dmEntries.length > 0) {
        setChatInitialTab('direct');
        setChatInitialThreadId(dmEntries[0][0]);
      } else {
        setChatInitialTab('rooms');
        setChatInitialThreadId(null);
      }
    }
    const isBackFromDetail =
      (routeRef.current === 'report-details' || routeRef.current === 'submit-claim') &&
      (nextRoute === 'browse' || nextRoute === 'home');
    setNavDirection(isBackFromDetail ? 'back' : 'neutral');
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
    setNavDirection('forward');
    setSelectedDemoReport(
      demoItem || (previewMode ? PREVIEW_REPORTS.find((r) => r.id === reportId) || null : null)
    );
    setSelectedReportId(reportId);
    setRoute('report-details');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleReportFoundFromLost = (lostReport: ReportItem) => {
    setPrefillLostReport(lostReport);
    setRoute('report-found');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSearchBrowse = (keyword: string) => {
    setBrowseKeyword(keyword);
    setRoute('browse');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLoadPrivateDetails = useCallback(
    async (reportId: string): Promise<ReportPrivateDetails | null> => {
      if (previewMode || fallbackPreview || isGuestSession) return null;
      return fetchReportPrivateDetails(reportId);
    },
    [previewMode, fallbackPreview, isGuestSession]
  );

  const handleCreateReport = async (input: CreateReportInput): Promise<ReportItem> => {
    if (previewMode || fallbackPreview) throw new Error(PREVIEW_DISABLED_REASON);
    setSubmitting(true);
    try {
      const created = await createReport(
        input,
        user,
        isGuestSession ? guestIdentity.ownerToken : undefined
      );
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
    if (previewMode || fallbackPreview) return;
    const nextStatus = await updateMyReport(
      reportId,
      input,
      isGuestSession ? guestIdentity.ownerToken : undefined
    );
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

  const handleResolveMyReport = async (reportId: string, handoverDate?: string) => {
    if (previewMode || fallbackPreview) throw new Error(PREVIEW_DISABLED_REASON);
    const resolvedDate = await resolveMyReport(
      reportId,
      handoverDate,
      isGuestSession ? guestIdentity.ownerToken : undefined
    );
    const now = Date.now();
    const resolverLabel = user.email || user.displayName || 'Pelapor';
    const updater = (list: ReportItem[]) =>
      list.map((r) =>
        r.id === reportId
          ? {
              ...r,
              status: 'Resolved' as ReportStatus,
              handoverDate: resolvedDate,
              resolvedByEmail: resolverLabel,
              resolvedAtMs: now,
              updatedAtMs: now,
            }
          : r
      );
    setReports(updater);
    setMyReports(updater);
    if (user.role === 'admin') setAdminReports(updater);
    setAuthNotice('Kasus ditandai selesai — terima kasih telah mengonfirmasi pengembalian barang.');
  };

  const handleSubmitClaim = async (
    report: ReportItem,
    evidence: string,
    lastSeenContext: string
  ): Promise<ClaimItem> => {
    if (previewMode || fallbackPreview) throw new Error(PREVIEW_DISABLED_REASON);
    setSubmitting(true);
    try {
      const created = await submitClaim(
        report,
        evidence,
        lastSeenContext,
        user,
        isGuestSession ? guestIdentity.ownerToken : undefined
      );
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
    if (previewMode || fallbackPreview) return;
    await resubmitClaimEvidence(
      claimId,
      evidence,
      lastSeenContext,
      isGuestSession ? guestIdentity.ownerToken : undefined
    );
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
    handoverDate?: string,
    pickupCodeVerified?: boolean
  ) => {
    if (previewMode) throw new Error(PREVIEW_DISABLED_REASON);
    if (!user || user.role !== 'admin') {
      throw new Error('Akses ditolak: diperlukan peran administrator.');
    }
    const result = await moderateClaimAdmin(
      claimId,
      reportId,
      nextStatus,
      adminNote,
      handoverDate,
      user,
      pickupCodeVerified
    );
    const now = Date.now();

    const claimUpdater = (list: ClaimItem[]) =>
      list.map((c) =>
        c.id === claimId
          ? {
              ...c,
              status: nextStatus,
              adminNote: adminNote ?? c.adminNote,
              handoverDate: handoverDate ?? c.handoverDate,
              pickupCode: result.pickupCode ?? c.pickupCode,
              pickupCodeVerifiedAtMs:
                result.pickupCodeVerifiedAtMs ?? c.pickupCodeVerifiedAtMs,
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

  const removeReportFromState = (reportId: string) => {
    setReports((prev) => prev.filter((r) => r.id !== reportId));
    setMyReports((prev) => prev.filter((r) => r.id !== reportId));
    setAdminReports((prev) => prev.filter((r) => r.id !== reportId));
    setClaims((prev) => prev.filter((c) => c.reportId !== reportId));
    setAdminClaims((prev) => prev.filter((c) => c.reportId !== reportId));
    if (selectedReportId === reportId) {
      setSelectedReportId(null);
    }
  };

  const handleDeleteReportAdmin = async (reportId: string) => {
    if (previewMode) throw new Error(PREVIEW_DISABLED_REASON);
    if (!user || user.role !== 'admin') {
      throw new Error('Akses ditolak: diperlukan peran administrator.');
    }
    const target =
      adminReports.find((r) => r.id === reportId) ||
      reports.find((r) => r.id === reportId) ||
      myReports.find((r) => r.id === reportId);
    await deleteReportAdmin(reportId, target?.imagePath);
    removeReportFromState(reportId);
    fetchAdminAuditLogsAdmin().then(setAdminAuditLogs).catch(() => {});
  };

  const handleDeleteReport = async (reportId: string) => {
    if (previewMode || fallbackPreview) throw new Error(PREVIEW_DISABLED_REASON);
    const target =
      myReports.find((r) => r.id === reportId) ||
      reports.find((r) => r.id === reportId) ||
      adminReports.find((r) => r.id === reportId);
    if (user.role === 'admin') {
      await deleteReportAdmin(reportId, target?.imagePath);
      removeReportFromState(reportId);
      fetchAdminAuditLogsAdmin().then(setAdminAuditLogs).catch(() => {});
      return;
    }
    await deleteMyReport(
      reportId,
      target?.imagePath,
      isGuestSession ? guestIdentity.ownerToken : undefined
    );
    removeReportFromState(reportId);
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

  const handleAutoCloseStaleReports = async (daysThreshold: number): Promise<number> => {
    if (previewMode) throw new Error(PREVIEW_DISABLED_REASON);
    if (!user || user.role !== 'admin') {
      throw new Error('Akses ditolak: diperlukan peran administrator.');
    }
    const closedCount = await autoCloseStaleReportsAdmin(daysThreshold);
    const [pubReps, userReps, allReps, logs] = await Promise.all([
      fetchPublicReports(),
      fetchMyReports(user.uid),
      fetchAllReportsAdmin(),
      fetchAdminAuditLogsAdmin().catch(() => [] as AdminAuditLogItem[]),
    ]);
    const byId = new Map<string, ReportItem>();
    for (const r of pubReps) byId.set(r.id, r);
    for (const r of userReps) {
      if (!byId.has(r.id)) byId.set(r.id, r);
    }
    setReports(Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs));
    setMyReports(userReps);
    setAdminReports(allReps);
    setAdminAuditLogs(logs);
    return closedCount;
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

  const isPreviewActive =
    (isPreviewModeAvailable && previewMode && isGuestSession) || fallbackPreview;
  const activeUser =
    previewMode && isGuestSession && !fallbackPreview ? PREVIEW_USER : user;

  if (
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
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onModeChange={(next) => {
          setAuthError(null);
          setRoute(next);
        }}
        onGoogleSignIn={handleGoogleSignIn}
        onEmailPasswordSignIn={handleEmailPasswordSignIn}
        onMagicLinkSignIn={handleMagicLinkSignIn}
        onChooseAnotherGoogleAccount={handleChooseAnotherGoogleAccount}
        onBackToHome={() => {
          setAuthError(null);
          setAuthStatusMsg(null);
          clearAdminEntryUrl();
          setRoute('home');
        }}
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

  const totalUnreadChat =
    (unreadRoomCounts.umum || 0) +
    (unreadRoomCounts['barang-hilang'] || 0) +
    (unreadRoomCounts['barang-temuan'] || 0) +
    Object.values(unreadDirectCounts).reduce((sum, count) => sum + count, 0);

  const isFirstVisitNamePrompt =
    isGuestSession &&
    !isPreviewActive &&
    route === 'home' &&
    !guestIdentity.namePromptDismissed &&
    !guestIdentity.hasCustomName &&
    !firstVisitNameDismissedInSession;

  const showNameModal = !isPreviewActive && (manualNameModalOpen || isFirstVisitNamePrompt);

  return (
    <AppShell
      currentRoute={route}
      user={activeUser}
      isGuest={isGuestSession}
      authNotice={authNotice}
      dataError={isPreviewActive ? null : dataError}
      activeRestriction={isPreviewActive ? null : activeRestriction}
      previewMode={isPreviewActive}
      fallbackReason={fallbackPreview ? fallbackReason : null}
      totalUnreadChat={isPreviewActive ? 0 : totalUnreadChat}
      notifications={isPreviewActive ? [] : notifications}
      activeToast={isPreviewActive ? null : activeToast}
      bellPulse={isPreviewActive ? false : bellPulse}
      browserNotifSupported={browserNotifPermission !== 'unsupported'}
      browserNotifPermission={browserNotifPermission}
      browserNotifEnabled={browserNotifEnabled}
      notifSoundEnabled={notifSoundEnabled}
      onToggleBrowserNotif={handleToggleBrowserNotif}
      onToggleNotifSound={handleToggleNotifSound}
      onNotificationClick={handleNotificationClick}
      onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
      onClearNotifications={handleClearNotifications}
      onDismissToast={() => setActiveToast(null)}
      onDismissNotice={() => setAuthNotice(null)}
      onDismissError={() => setDataError(null)}
      onUpdateDisplayName={handleUpdateDisplayName}
      nameModalOpen={showNameModal}
      isFirstVisitNamePrompt={isFirstVisitNamePrompt && !manualNameModalOpen}
      onOpenNameModal={() => setManualNameModalOpen(true)}
      onCloseNameModal={handleCloseNameModal}
      onOpenAdminLogin={handleOpenAdminLogin}
      theme={theme}
      onToggleTheme={handleToggleTheme}
      onNavigate={handleNavigate}
      onSignOut={handleSignOut}
    >
      {route === 'home' && (
        <div
          key="route-home"
          className={
            navDirection === 'back'
              ? 'flex-1 flex flex-col w-full animate-page-enter-back'
              : 'flex-1 flex flex-col w-full'
          }
        >
          <HomeDashboard
            user={activeUser}
            reports={activeReports}
            myReports={isPreviewActive ? [] : myReports}
            announcements={isPreviewActive ? [] : announcements}
            loading={isPreviewActive ? false : dataLoading}
            previewMode={isPreviewActive}
            onEditName={() => setManualNameModalOpen(true)}
            onNavigate={handleNavigate}
            onSearchBrowse={handleSearchBrowse}
            onOpenReport={handleOpenReport}
          />
        </div>
      )}

      {route === 'browse' && (
        <div
          key="route-browse"
          className={
            navDirection === 'back'
              ? 'flex-1 flex flex-col w-full animate-page-enter-back'
              : 'flex-1 flex flex-col w-full'
          }
        >
          <BrowseReports
            reports={activeReports}
            loading={isPreviewActive ? false : dataLoading}
            initialKeyword={browseKeyword}
            previewMode={isPreviewActive}
            onNavigate={handleNavigate}
            onOpenReport={handleOpenReport}
          />
        </div>
      )}

      {route === 'report-details' && (
        selectedReport ? (
          <ReportDetails
            report={selectedReport}
            allReports={allKnownReports}
            user={activeUser}
            previewMode={isPreviewActive}
            loadPrivateDetails={handleLoadPrivateDetails}
            onNavigate={handleNavigate}
            onOpenReport={handleOpenReport}
            onStartClaim={(rep) => {
              if (isPreviewActive) return;
              setSelectedReportId(rep.id);
              setRoute('submit-claim');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onReportFoundFromLost={handleReportFoundFromLost}
            onStartDirectChat={handleStartDirectChat}
            onResolveReport={handleResolveMyReport}
            onDeleteReport={handleDeleteReport}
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
          key="lost-new"
          mode="Lost"
          user={activeUser}
          submitting={submitting}
          onNavigate={handleNavigate}
          onSubmitReport={handleCreateReport}
        />
      )}

      {!isPreviewActive && route === 'report-found' && (
        <ReportItemWizard
          key={prefillLostReport ? `found-${prefillLostReport.id}` : 'found-new'}
          mode="Found"
          user={activeUser}
          submitting={submitting}
          prefillFromReport={prefillLostReport}
          onClearPrefill={() => setPrefillLostReport(null)}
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
          allReports={allKnownReports}
          loading={isPreviewActive ? false : dataLoading}
          error={isPreviewActive ? null : dataError}
          previewMode={isPreviewActive}
          onRetry={
            isPreviewActive
              ? undefined
              : () =>
                  loadLiveUserData(
                    activeUser,
                    isGuestSession,
                    isGuestSession ? guestIdentity.ownerToken : undefined
                  )
          }
          onNavigate={handleNavigate}
          onOpenReport={(id) => handleOpenReport(id)}
          onUpdateMyReport={handleUpdateMyReport}
          onResolveMyReport={handleResolveMyReport}
          onDeleteMyReport={handleDeleteReport}
        />
      )}

      {route === 'my-claims' && (
        <MyClaims
          claims={isPreviewActive ? [] : claims}
          loading={isPreviewActive ? false : dataLoading}
          error={isPreviewActive ? null : dataError}
          previewMode={isPreviewActive}
          onRetry={
            isPreviewActive
              ? undefined
              : () =>
                  loadLiveUserData(
                    activeUser,
                    isGuestSession,
                    isGuestSession ? guestIdentity.ownerToken : undefined
                  )
          }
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
          initialRoom={chatInitialRoom}
          initialThreadId={chatInitialThreadId}
          unreadRoomCounts={isPreviewActive ? EMPTY_ROOM_UNREAD : unreadRoomCounts}
          unreadDirectCounts={isPreviewActive ? {} : unreadDirectCounts}
          onActiveViewChange={isPreviewActive ? undefined : handleChatViewChange}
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
          onAutoCloseStaleReports={handleAutoCloseStaleReports}
          onAnnouncementsChanged={() => {
            fetchActiveAnnouncements()
              .then(setAnnouncements)
              .catch(() => {});
          }}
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
