import React, { useEffect, useRef, useState } from 'react';
import ungLogo from '../assets/images/logo-ung.jpg';
import {
  AFFILIATION_OPTIONS,
  APP_VERSION,
  AppNotificationItem,
  AppRoute,
  UserProfile,
  UserRestrictionItem,
} from '../types';

interface AppShellProps {
  currentRoute: AppRoute;
  user: UserProfile;
  isGuest?: boolean;
  authNotice?: string | null;
  dataError?: string | null;
  activeRestriction?: UserRestrictionItem | null;
  previewMode?: boolean;
  fallbackReason?: 'missing-env' | 'missing-0013' | null;
  totalUnreadChat?: number;
  notifications?: AppNotificationItem[];
  activeToast?: AppNotificationItem | null;
  bellPulse?: boolean;
  browserNotifSupported?: boolean;
  browserNotifPermission?: NotificationPermission | 'unsupported';
  browserNotifEnabled?: boolean;
  notifSoundEnabled?: boolean;
  onToggleBrowserNotif?: () => void;
  onToggleNotifSound?: () => void;
  onNotificationClick?: (item: AppNotificationItem) => void;
  onMarkAllNotificationsRead?: () => void;
  onClearNotifications?: () => void;
  onDismissToast?: () => void;
  onDismissNotice?: () => void;
  onDismissError?: () => void;
  onUpdateDisplayName?: (name: string) => Promise<void> | void;
  nameModalOpen?: boolean;
  isFirstVisitNamePrompt?: boolean;
  onOpenNameModal?: () => void;
  onCloseNameModal?: (dismissPrompt?: boolean) => void;
  onOpenAdminLogin?: () => void;
  theme?: 'light' | 'dark';
  onToggleTheme?: (e?: React.MouseEvent<HTMLButtonElement>) => void;
  onNavigate: (route: AppRoute) => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

function formatNotifTime(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 45) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  return new Date(ms).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getNotifIcon(kind: AppNotificationItem['kind']): { icon: string; tone: string } {
  if (kind === 'new_lost_item') {
    return {
      icon: 'search_off',
      tone: 'bg-light-tertiary-container/15 text-light-tertiary',
    };
  }
  if (kind === 'direct_message') {
    return {
      icon: 'chat',
      tone: 'bg-sky-tint/50 text-light-primary',
    };
  }
  return {
    icon: 'forum',
    tone: 'bg-light-secondary-container/70 text-light-secondary',
  };
}

export const AppShell: React.FC<AppShellProps> = ({
  currentRoute,
  user,
  isGuest = false,
  authNotice,
  dataError,
  activeRestriction = null,
  previewMode = false,
  fallbackReason = null,
  totalUnreadChat = 0,
  notifications = [],
  activeToast = null,
  bellPulse = false,
  browserNotifSupported = false,
  browserNotifPermission = 'unsupported',
  browserNotifEnabled = false,
  notifSoundEnabled = true,
  onToggleBrowserNotif,
  onToggleNotifSound,
  onNotificationClick,
  onMarkAllNotificationsRead,
  onClearNotifications,
  onDismissToast,
  onDismissNotice,
  onDismissError,
  onUpdateDisplayName,
  nameModalOpen = false,
  isFirstVisitNamePrompt = false,
  onOpenNameModal,
  onCloseNameModal,
  onOpenAdminLogin,
  theme = 'light',
  onToggleTheme,
  onNavigate,
  onSignOut,
  children,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState(user.displayName || 'Warga UNG');
  const [modalNameDraft, setModalNameDraft] = useState(
    user.displayName && user.displayName !== 'Warga UNG' ? user.displayName : ''
  );
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNameDraft(user.displayName || 'Warga UNG');
    if (nameModalOpen) {
      setModalNameDraft(
        isFirstVisitNamePrompt && user.displayName === 'Warga UNG'
          ? ''
          : user.displayName || ''
      );
      setNameError(null);
    }
  }, [user.displayName, nameModalOpen, isFirstVisitNamePrompt]);

  const submitDisplayName = async (rawValue: string, closeAfter: 'menu' | 'modal') => {
    if (!onUpdateDisplayName || savingName) return;
    const trimmed = rawValue.trim();
    if (trimmed.length < 2) {
      setNameError('Nama tampilan minimal terdiri dari 2 karakter.');
      return;
    }
    setSavingName(true);
    setNameError(null);
    try {
      await onUpdateDisplayName(trimmed);
      if (closeAfter === 'menu') {
        setMenuOpen(false);
      } else {
        onCloseNameModal?.(true);
      }
    } catch (err) {
      setNameError(
        err instanceof Error && err.message ? err.message : 'Gagal menyimpan nama tampilan.'
      );
    } finally {
      setSavingName(false);
    }
  };

  const unreadNotifCount = notifications.filter((item) => !item.read).length;

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setNotifOpen(false);
        setMobileNavOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const initial = (user.displayName || user.email || 'U').charAt(0).toUpperCase();
  const affiliationLabel =
    AFFILIATION_OPTIONS.find((a) => a.value === user.affiliation)?.label || 'Mahasiswa';

  const navItems: { route: AppRoute; label: string; icon: string; mobileLabel: string }[] = [
    { route: 'home', label: 'Beranda', mobileLabel: 'Beranda', icon: 'home' },
    { route: 'browse', label: 'Jelajahi', mobileLabel: 'Jelajahi', icon: 'search' },
    { route: 'chat-room', label: 'Room Chat', mobileLabel: 'Chat', icon: 'forum' },
    { route: 'my-reports', label: 'Laporan Saya', mobileLabel: 'Laporan', icon: 'assignment' },
    { route: 'my-claims', label: 'Klaim Saya', mobileLabel: 'Klaim', icon: 'fact_check' },
  ];

  const isBrowseGroup =
    currentRoute === 'browse' ||
    currentRoute === 'report-details' ||
    currentRoute === 'submit-claim';

  return (
    <div className="min-h-screen flex flex-col justify-between bg-light-surface text-light-on-surface overflow-x-hidden">
      <header className="sticky top-0 z-40 w-full border-b border-light-outline-variant/50 bg-light-surface-container-lowest/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-3 sm:gap-8">
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                onNavigate('home');
              }}
              className="flex items-center gap-2 sm:gap-2.5 shrink-0 text-left focus-visible:outline-2 focus-visible:outline-light-primary rounded-md"
            >
              <img src={ungLogo} alt="Universitas Negeri Gorontalo" className="w-8 h-8 sm:w-9 sm:h-9 object-contain shrink-0 rounded-md dark:bg-white/95 dark:p-0.5" />
              <span className="font-headline text-[17px] sm:text-headline-sm text-light-on-surface whitespace-nowrap shrink-0">
                UNG Find
              </span>
            </button>
            <span
              role="status"
              className="hidden md:inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant/60 font-mono text-mono-sm whitespace-nowrap"
            >
              v{APP_VERSION}
            </span>
          </div>

          <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const active =
                item.route === 'browse' ? isBrowseGroup : currentRoute === item.route;
              const isChat = item.route === 'chat-room';
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => onNavigate(item.route)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md font-body text-label-lg whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-light-primary ${
                    active
                      ? 'bg-light-surface-container-low text-light-primary'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                  }`}
                >
                  <span>{item.label}</span>
                  {isChat && totalUnreadChat > 0 && (
                    <span
                      aria-label={`${totalUnreadChat} pesan chat belum dibaca`}
                      className="animate-badge-pop animate-bubble-pulse inline-flex items-center justify-center min-w-[20px] h-[20px] px-1.5 rounded-full bg-light-error text-light-on-error font-mono text-[11px] font-bold leading-none tabular-nums"
                    >
                      {totalUnreadChat > 99 ? '99+' : totalUnreadChat}
                    </span>
                  )}
                </button>
              );
            })}
            {user.role === 'admin' && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                aria-current={currentRoute === 'admin' ? 'page' : undefined}
                className={`px-3.5 py-2 rounded-md font-body text-label-lg whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-light-primary ${
                  currentRoute === 'admin'
                    ? 'bg-light-surface-container-low text-light-primary'
                    : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                }`}
              >
                Panel Admin
              </button>
            )}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onToggleTheme && (
              <button
                type="button"
                onClick={(e) => onToggleTheme(e)}
                aria-label={theme === 'dark' ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'}
                title={theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}
                aria-pressed={theme === 'dark'}
                className="w-10 h-10 rounded-full border border-light-outline-variant/60 bg-light-surface-container-lowest hover:bg-light-surface-container-low flex items-center justify-center text-light-on-surface-variant hover:text-light-primary transition-colors shrink-0 overflow-hidden"
              >
                <span
                  key={theme}
                  className="material-symbols-outlined text-[20px] animate-theme-icon-drop"
                  aria-hidden="true"
                >
                  {theme === 'dark' ? 'light_mode' : 'dark_mode'}
                </span>
              </button>
            )}
            <div ref={notifRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setMobileNavOpen(false);
                  setNotifOpen((prev) => !prev);
                }}
                aria-expanded={notifOpen}
                aria-haspopup="true"
                aria-label={
                  unreadNotifCount > 0
                    ? `Notifikasi (${unreadNotifCount} belum dibaca)`
                    : 'Notifikasi'
                }
                className="relative w-10 h-10 rounded-full border border-light-outline-variant/60 bg-light-surface-container-lowest hover:bg-light-surface-container-low flex items-center justify-center text-light-on-surface-variant hover:text-light-primary transition-colors"
              >
                <span
                  className={`material-symbols-outlined text-[21px] ${
                    bellPulse ? 'animate-bell-ring text-light-primary' : ''
                  }`}
                  style={unreadNotifCount > 0 ? { fontVariationSettings: "'FILL' 1" } : undefined}
                  aria-hidden="true"
                >
                  {unreadNotifCount > 0 ? 'notifications_active' : 'notifications'}
                </span>
                {unreadNotifCount > 0 && (
                  <span className="animate-badge-pop animate-bubble-pulse absolute -top-1 -right-1 inline-flex items-center justify-center min-w-[19px] h-[19px] px-1 rounded-full bg-light-error text-light-on-error font-mono text-[10px] font-bold leading-none tabular-nums shadow-sm">
                    {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  role="dialog"
                  aria-label="Daftar notifikasi"
                  className="absolute right-0 mt-2 w-[min(92vw,360px)] rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/70 shadow-xl overflow-hidden z-50"
                >
                  <div className="px-4 py-3 border-b border-light-outline-variant/40 flex items-center justify-between gap-2 bg-light-surface-container-low/60">
                    <div className="flex items-center gap-2">
                      <span className="font-headline text-label-lg text-light-on-surface">
                        Notifikasi
                      </span>
                      {unreadNotifCount > 0 && (
                        <span className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-1.5 rounded-full bg-light-error text-light-on-error font-mono text-[11px] font-bold tabular-nums">
                          {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {unreadNotifCount > 0 && onMarkAllNotificationsRead && (
                        <button
                          type="button"
                          onClick={onMarkAllNotificationsRead}
                          className="font-body text-[12px] font-semibold text-light-primary hover:underline whitespace-nowrap"
                        >
                          Tandai dibaca
                        </button>
                      )}
                      {notifications.length > 0 && onClearNotifications && (
                        <button
                          type="button"
                          onClick={onClearNotifications}
                          className="font-body text-[12px] text-light-on-surface-variant hover:text-light-error whitespace-nowrap"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>

                  {!previewMode && browserNotifSupported && onToggleBrowserNotif && (
                    <div className="px-4 py-2.5 border-b border-light-outline-variant/40 flex items-center justify-between gap-3 bg-light-surface-container-lowest">
                      <div className="flex flex-col">
                        <span className="font-body text-label-sm text-light-on-surface">
                          Notifikasi peramban
                        </span>
                        <span className="font-body text-[11px] text-light-on-surface-variant">
                          {browserNotifPermission === 'denied'
                            ? 'Diblokir di pengaturan browser'
                            : browserNotifEnabled
                            ? 'Aktif saat tab diminimalkan'
                            : 'Beri tahu meski tab sedang lain'}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={browserNotifPermission === 'denied'}
                        onClick={onToggleBrowserNotif}
                        className={`px-3 py-1 rounded-full font-body text-[12px] font-semibold whitespace-nowrap transition-colors disabled:opacity-50 ${
                          browserNotifEnabled && browserNotifPermission === 'granted'
                            ? 'bg-light-primary text-light-on-primary'
                            : 'border border-light-outline-variant text-light-primary hover:bg-light-surface-container-low'
                        }`}
                      >
                        {browserNotifEnabled && browserNotifPermission === 'granted'
                          ? 'Aktif'
                          : 'Aktifkan'}
                      </button>
                    </div>
                  )}

                  {!previewMode && onToggleNotifSound && (
                    <div className="px-4 py-2.5 border-b border-light-outline-variant/40 flex items-center justify-between gap-3 bg-light-surface-container-lowest">
                      <div className="flex flex-col">
                        <span className="font-body text-label-sm text-light-on-surface">
                          Suara notifikasi
                        </span>
                        <span className="font-body text-[11px] text-light-on-surface-variant">
                          Bunyi lembut saat pesan baru masuk
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={onToggleNotifSound}
                        className={`inline-flex items-center gap-1 px-3 py-1 rounded-full font-body text-[12px] font-semibold whitespace-nowrap transition-colors ${
                          notifSoundEnabled
                            ? 'bg-light-primary text-light-on-primary'
                            : 'border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                          {notifSoundEnabled ? 'volume_up' : 'volume_off'}
                        </span>
                        <span>{notifSoundEnabled ? 'Aktif' : 'Senyap'}</span>
                      </button>
                    </div>
                  )}

                  <div className="max-h-[360px] overflow-y-auto divide-y divide-light-outline-variant/30">
                    {notifications.length === 0 ? (
                      <div className="py-10 px-6 text-center flex flex-col items-center gap-2">
                        <span
                          className="material-symbols-outlined text-[28px] text-light-on-surface-variant/60"
                          aria-hidden="true"
                        >
                          notifications_none
                        </span>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          {previewMode
                            ? 'Notifikasi langsung tidak aktif pada mode pratinjau.'
                            : 'Belum ada notifikasi baru. Anda akan diberi tahu saat ada pesan masuk atau laporan barang hilang baru.'}
                        </p>
                      </div>
                    ) : (
                      notifications.map((item) => {
                        const meta = getNotifIcon(item.kind);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setNotifOpen(false);
                              onNotificationClick?.(item);
                            }}
                            className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors hover:bg-light-surface-container-low ${
                              item.read ? 'opacity-80' : 'bg-sky-tint/20'
                            }`}
                          >
                            <div
                              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${meta.tone}`}
                            >
                              <span
                                className="material-symbols-outlined text-[18px]"
                                aria-hidden="true"
                              >
                                {meta.icon}
                              </span>
                            </div>
                            <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-body text-label-sm text-light-on-surface truncate">
                                  {item.title}
                                </span>
                                {!item.read && (
                                  <span
                                    aria-label="Belum dibaca"
                                    className="w-2 h-2 rounded-full bg-light-error shrink-0"
                                  />
                                )}
                              </div>
                              <p className="font-body text-[13px] text-light-on-surface-variant line-clamp-2">
                                {item.body}
                              </p>
                              <span className="font-mono text-[11px] text-light-on-surface-variant/80">
                                {formatNotifTime(item.createdAtMs)}
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            <div ref={menuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  setMobileNavOpen(false);
                  setMenuOpen((prev) => !prev);
                }}
                aria-expanded={menuOpen}
                aria-haspopup="true"
                aria-label={`Menu akun untuk ${user.displayName}`}
                className="inline-flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-full border border-light-outline-variant/60 bg-light-surface-container-lowest hover:bg-light-surface-container-low transition-colors focus-visible:outline-2 focus-visible:outline-light-primary min-h-[38px] sm:min-h-[40px]"
              >
                <span className="w-7 h-7 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center font-headline text-label-sm shrink-0">
                  {initial}
                </span>
                <span className="hidden sm:inline font-body text-label-md text-light-on-surface whitespace-nowrap max-w-[140px] truncate">
                  {user.displayName}
                </span>
              <span
                className="material-symbols-outlined text-[18px] text-light-on-surface-variant hidden sm:inline-block"
                aria-hidden="true"
              >
                expand_more
              </span>
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant/70 shadow-lg py-2 z-50">
                <div className="px-4 py-2.5 border-b border-light-outline-variant/40 flex flex-col gap-1.5">
                  <div className="font-body text-label-md text-light-on-surface truncate">
                    {user.displayName}
                  </div>
                  {isGuest ? (
                    <div className="font-body text-[12px] text-light-on-surface-variant">
                      Pengguna UNG · Tanpa login
                    </div>
                  ) : (
                    <>
                      <div className="font-mono text-mono-sm text-light-on-surface-variant truncate">
                        {user.email}
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 pt-1.5">
                        <span className="font-body text-label-sm text-light-on-surface-variant">
                          Peran UNG
                        </span>
                        {previewMode ? (
                          <span className="font-body text-label-sm text-light-primary">
                            Mode Pratinjau
                          </span>
                        ) : user.role === 'admin' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-light-primary/10 text-light-primary font-body text-label-sm font-semibold">
                            Administrator Resmi
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface font-body text-label-sm font-semibold">
                            {affiliationLabel}
                          </span>
                        )}
                      </div>
                      {!previewMode && (
                        <div className="font-body text-[12px] text-light-on-surface-variant">
                          {user.role === 'admin'
                            ? 'Akun administrator terverifikasi'
                            : `${affiliationLabel} UNG terverifikasi`}
                        </div>
                      )}
                    </>
                  )}
                  {!previewMode && onUpdateDisplayName && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void submitDisplayName(nameDraft, 'menu');
                      }}
                      className="mt-1.5 flex flex-col gap-1.5"
                    >
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={nameDraft}
                          disabled={savingName}
                          onChange={(e) => {
                            setNameDraft(e.target.value);
                            if (nameError) setNameError(null);
                          }}
                          maxLength={60}
                          placeholder="Nama panggilan Anda"
                          aria-label="Nama tampilan"
                          className="min-w-0 flex-1 rounded-md border border-light-outline-variant/80 bg-light-surface px-2.5 py-1.5 font-body text-[12px] text-light-on-surface focus:outline-none focus:border-light-primary disabled:opacity-60"
                        />
                        <button
                          type="submit"
                          disabled={savingName}
                          className="px-2.5 py-1.5 rounded-md bg-light-primary text-light-on-primary font-body text-[12px] font-semibold whitespace-nowrap hover:bg-light-primary-container disabled:opacity-60"
                        >
                          {savingName ? '...' : 'Simpan'}
                        </button>
                      </div>
                      {nameError && menuOpen && (
                        <span role="alert" className="font-body text-[11px] text-light-error">
                          {nameError}
                        </span>
                      )}
                      {onOpenNameModal && (
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            onOpenNameModal();
                          }}
                          className="self-start font-body text-[11px] font-semibold text-light-primary hover:underline"
                        >
                          Buka editor nama lengkap
                        </button>
                      )}
                    </form>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onNavigate('my-reports');
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-body-sm text-light-on-surface hover:bg-light-surface-container-low text-left"
                >
                  <span
                    className="material-symbols-outlined text-[18px] text-light-on-surface-variant"
                    aria-hidden="true"
                  >
                    assignment
                  </span>
                  <span>Laporan Saya</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onNavigate('chat-room');
                  }}
                  className="w-full flex items-center justify-between gap-2.5 px-4 py-2.5 text-body-sm text-light-on-surface hover:bg-light-surface-container-low text-left"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <span
                      className="material-symbols-outlined text-[18px] text-light-on-surface-variant"
                      aria-hidden="true"
                    >
                      forum
                    </span>
                    <span>Room Chat</span>
                  </span>
                  {totalUnreadChat > 0 && (
                    <span className="animate-badge-pop inline-flex items-center justify-center min-w-[20px] h-[20px] px-1.5 rounded-full bg-light-error text-light-on-error font-mono text-[11px] font-bold leading-none tabular-nums">
                      {totalUnreadChat > 99 ? '99+' : totalUnreadChat}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onNavigate('my-claims');
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-body-sm text-light-on-surface hover:bg-light-surface-container-low text-left"
                >
                  <span
                    className="material-symbols-outlined text-[18px] text-light-on-surface-variant"
                    aria-hidden="true"
                  >
                    fact_check
                  </span>
                  <span>Klaim Saya</span>
                </button>

                {user.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigate('admin');
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-body-sm text-light-primary hover:bg-light-surface-container-low text-left"
                  >
                    <span
                      className="material-symbols-outlined text-[18px]"
                      aria-hidden="true"
                    >
                      admin_panel_settings
                    </span>
                    <span>Dasbor Administrator</span>
                  </button>
                )}

                <div className="my-1 border-t border-light-outline-variant/40" />
                {isGuest && !previewMode ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      if (onOpenAdminLogin) {
                        onOpenAdminLogin();
                      } else {
                        onNavigate('admin');
                      }
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-body-sm text-light-primary hover:bg-light-surface-container-low text-left"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      admin_panel_settings
                    </span>
                    <span>Masuk Panel Admin</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-body-sm text-light-error hover:bg-light-error-container/30 text-left"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      logout
                    </span>
                    <span>
                      {previewMode
                        ? 'Keluar dari Pratinjau'
                        : user.role === 'admin'
                        ? 'Keluar Admin'
                        : 'Keluar'}
                    </span>
                  </button>
                )}
              </div>
            )}
            </div>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setNotifOpen(false);
                setMobileNavOpen((prev) => !prev);
              }}
              aria-expanded={mobileNavOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={mobileNavOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              className="md:hidden relative w-10 h-10 rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest hover:bg-light-surface-container-low flex items-center justify-center text-light-on-surface transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                {mobileNavOpen ? 'close' : 'menu'}
              </span>
              {!mobileNavOpen && totalUnreadChat > 0 && (
                <span
                  aria-label={`${totalUnreadChat} pesan chat belum dibaca`}
                  className="animate-badge-pop absolute -top-1 -right-1 inline-flex items-center justify-center min-w-[17px] h-[17px] px-1 rounded-full bg-light-error text-light-on-error font-mono text-[10px] font-bold leading-none tabular-nums shadow-sm"
                >
                  {totalUnreadChat > 99 ? '99+' : totalUnreadChat}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {mobileNavOpen && (
        <div
          id="mobile-nav-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi seluler"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileNavOpen(false);
          }}
          className="md:hidden fixed inset-0 top-14 z-30 bg-light-on-surface/35 backdrop-blur-[2px]"
        >
          <nav
            aria-label="Navigasi seluler"
            className="animate-msg-pop bg-light-surface-container-lowest border-b border-light-outline-variant/60 px-5 py-4 shadow-xl flex flex-col gap-1.5 max-h-[calc(100vh-3.5rem)] overflow-y-auto"
          >
            {navItems.map((item) => {
              const active =
                item.route === 'browse' ? isBrowseGroup : currentRoute === item.route;
              const isChat = item.route === 'chat-room';
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    onNavigate(item.route);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 min-h-[44px] rounded-lg font-body text-label-lg transition-colors ${
                    active
                      ? 'bg-light-surface-container-low text-light-primary'
                      : 'text-light-on-surface hover:bg-light-surface-container-low'
                  }`}
                >
                  <span className="inline-flex items-center gap-3">
                    <span
                      className="material-symbols-outlined text-[20px]"
                      style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </span>
                  {isChat && totalUnreadChat > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-1.5 rounded-full bg-light-error text-light-on-error font-mono text-[11px] font-bold tabular-nums">
                      {totalUnreadChat > 99 ? '99+' : totalUnreadChat}
                    </span>
                  )}
                </button>
              );
            })}

            <div className="my-1.5 border-t border-light-outline-variant/40" />

            {user.role === 'admin' ? (
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onNavigate('admin');
                }}
                aria-current={currentRoute === 'admin' ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-lg font-body text-label-lg transition-colors ${
                  currentRoute === 'admin'
                    ? 'bg-light-surface-container-low text-light-primary'
                    : 'text-light-primary hover:bg-light-surface-container-low'
                }`}
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  admin_panel_settings
                </span>
                <span>Panel Admin</span>
              </button>
            ) : (
              isGuest &&
              !previewMode && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    if (onOpenAdminLogin) {
                      onOpenAdminLogin();
                    } else {
                      onNavigate('admin');
                    }
                  }}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-lg font-body text-label-lg text-light-primary hover:bg-light-surface-container-low transition-colors"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    admin_panel_settings
                  </span>
                  <span>Masuk Panel Admin</span>
                </button>
              )
            )}
          </nav>
        </div>
      )}

      {(previewMode || activeRestriction || authNotice || dataError) && (
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 pt-4 flex flex-col gap-2">
          {activeRestriction && !previewMode && (
            <div
              role="alert"
              className="rounded-lg bg-light-error-container/70 border border-light-error/40 px-4 py-3 flex items-start gap-2.5 text-light-on-error-container"
            >
              <span
                className="material-symbols-outlined text-[20px] text-light-error shrink-0 mt-0.5"
                aria-hidden="true"
              >
                block
              </span>
              <span className="font-body text-body-sm">
                <strong className="font-semibold">Akun sedang dibatasi sementara:</strong>{' '}
                Anda belum dapat membuat laporan, klaim, komentar, atau pesan chat baru hingga{' '}
                <strong className="font-semibold tabular-nums">
                  {new Date(activeRestriction.blockedUntilMs).toLocaleString('id-ID', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </strong>
                . Alasan: {activeRestriction.reason}
              </span>
            </div>
          )}
          {previewMode && (
            <div
              role="status"
              className="rounded-lg bg-light-surface-container-low border border-light-primary/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-light-on-surface"
            >
              <div className="flex items-start sm:items-center gap-2.5">
                <span
                  className="material-symbols-outlined text-[20px] text-light-primary shrink-0 mt-0.5 sm:mt-0"
                  aria-hidden="true"
                >
                  {fallbackReason ? 'settings_alert' : 'visibility'}
                </span>
                <span className="font-body text-body-sm">
                  {fallbackReason === 'missing-env' ? (
                    <>
                      <strong className="font-semibold">
                        Konfigurasi Supabase belum diatur pada hosting:
                      </strong>{' '}
                      Tambahkan <span className="font-mono text-mono-sm">VITE_SUPABASE_URL</span>{' '}
                      dan <span className="font-mono text-mono-sm">VITE_SUPABASE_ANON_KEY</span>{' '}
                      di Environment Variables Netlify lalu deploy ulang agar fitur lapor barang hilang,
                      temuan, klaim, dan chat aktif.
                    </>
                  ) : fallbackReason === 'missing-0013' ? (
                    <>
                      <strong className="font-semibold">
                        Akses publik database belum diaktifkan:
                      </strong>{' '}
                      Jalankan migrasi{' '}
                      <span className="font-mono text-mono-sm">
                        supabase/migrations/0013_public_no_login_access.sql
                      </span>{' '}
                      dan{' '}
                      <span className="font-mono text-mono-sm">
                        0014_anti_spam_protection.sql
                      </span>{' '}
                      di SQL Editor Supabase agar semua fitur tanpa login aktif.
                    </>
                  ) : (
                    <>
                      <strong className="font-semibold">Mode Pratinjau (Hanya Lihat):</strong>{' '}
                      Menampilkan data contoh fiktif tanpa login. Tombol buat, ubah, klaim, dan
                      unggah laporan dinonaktifkan, dan tidak ada data yang dikirim ke Supabase.
                    </>
                  )}
                </span>
              </div>
              {fallbackReason === 'missing-0013' ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="font-body text-label-md text-light-primary hover:underline whitespace-nowrap shrink-0"
                >
                  Coba Hubungkan Ulang
                </button>
              ) : fallbackReason === 'missing-env' ? null : (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="font-body text-label-md text-light-primary hover:underline whitespace-nowrap shrink-0"
                >
                  Keluar dari Pratinjau
                </button>
              )}
            </div>
          )}
          {authNotice && (
            <div
              role="status"
              className="rounded-lg bg-sky-tint/40 border border-light-primary/30 px-4 py-3 flex items-center justify-between gap-3 text-light-on-surface"
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="material-symbols-outlined text-[20px] text-light-primary shrink-0"
                  aria-hidden="true"
                >
                  check_circle
                </span>
                <span className="font-body text-body-sm">{authNotice}</span>
              </div>
              {onDismissNotice && (
                <button
                  type="button"
                  onClick={onDismissNotice}
                  aria-label="Tutup notifikasi"
                  className="p-1 rounded hover:bg-light-surface-container-lowest text-light-on-surface-variant"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    close
                  </span>
                </button>
              )}
            </div>
          )}
          {dataError && (
            <div
              role="alert"
              className="rounded-lg bg-light-error-container/60 border border-light-error/30 px-4 py-3 flex items-center justify-between gap-3 text-light-on-error-container"
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="material-symbols-outlined text-[20px] text-light-error shrink-0"
                  aria-hidden="true"
                >
                  error_outline
                </span>
                <span className="font-body text-body-sm">{dataError}</span>
              </div>
              {onDismissError && (
                <button
                  type="button"
                  onClick={onDismissError}
                  aria-label="Tutup pesan kesalahan"
                  className="p-1 rounded hover:bg-light-surface-container-lowest text-light-on-error-container"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    close
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {children}

      <footer className="w-full py-4 px-4 sm:px-6 border-t border-light-outline-variant/40 bg-light-surface-container-lowest">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-light-on-surface-variant">
          <span className="font-body text-body-sm">
            UNG Find · Versi <span className="font-mono text-mono-sm">{APP_VERSION}</span> · Universitas Negeri Gorontalo
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                if (user.role === 'admin') {
                  onNavigate('admin');
                } else if (onOpenAdminLogin) {
                  onOpenAdminLogin();
                } else {
                  onNavigate('admin');
                }
              }}
              className="font-body text-label-md text-light-primary hover:underline whitespace-nowrap"
            >
              Panel Admin
            </button>
            <span className="hidden sm:inline font-body text-body-sm">
              Sistem Barang Hilang &amp; Ditemukan Kampus
            </span>
          </div>
        </div>
      </footer>

      {activeToast && (
        <div
          role="status"
          aria-live="polite"
          className="animate-toast-in fixed top-20 inset-x-4 sm:top-auto sm:left-auto sm:bottom-6 sm:right-6 sm:w-[360px] z-50 rounded-xl bg-light-surface-container-lowest border border-light-primary/30 shadow-2xl overflow-hidden"
        >
          <div className="p-3.5 flex items-start gap-3">
            <button
              type="button"
              onClick={() => onNotificationClick?.(activeToast)}
              className="flex items-start gap-3 min-w-0 flex-1 text-left"
            >
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                  getNotifIcon(activeToast.kind).tone
                }`}
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  {getNotifIcon(activeToast.kind).icon}
                </span>
              </div>
              <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                <span className="font-body text-label-sm text-light-on-surface truncate">
                  {activeToast.title}
                </span>
                <p className="font-body text-[13px] text-light-on-surface-variant line-clamp-2">
                  {activeToast.body}
                </p>
                <span className="font-body text-[11px] font-semibold text-light-primary mt-0.5">
                  Ketuk untuk membuka
                </span>
              </div>
            </button>
            {onDismissToast && (
              <button
                type="button"
                onClick={onDismissToast}
                aria-label="Tutup pemberitahuan"
                className="w-7 h-7 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low shrink-0"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  close
                </span>
              </button>
            )}
          </div>
        </div>
      )}
      {nameModalOpen && !previewMode && onUpdateDisplayName && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="display-name-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingName) {
              onCloseNameModal?.(isFirstVisitNamePrompt);
            }
          }}
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-light-on-surface/50"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitDisplayName(modalNameDraft, 'modal');
            }}
            className="w-full max-w-md rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-6 shadow-2xl flex flex-col gap-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-sky-tint/50 text-light-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                  badge
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <h2
                  id="display-name-modal-title"
                  className="font-headline text-headline-sm text-light-on-surface"
                >
                  {isFirstVisitNamePrompt ? 'Buat Nama Tampilan Anda' : 'Ubah Nama Tampilan'}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                  Nama ini akan muncul pada laporan, komentar, dan pesan chat Anda serta tersimpan permanen agar tidak kembali ke bawaan saat Anda login lagi.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="display-name-modal-input"
                className="font-body text-label-sm text-light-on-surface"
              >
                Nama atau panggilan Anda
              </label>
              <input
                id="display-name-modal-input"
                type="text"
                autoFocus
                maxLength={60}
                value={modalNameDraft}
                disabled={savingName}
                onChange={(e) => {
                  setModalNameDraft(e.target.value);
                  if (nameError) setNameError(null);
                }}
                placeholder="Contoh: Ahmad Fauzi"
                className="w-full rounded-md border border-light-outline-variant bg-light-surface px-3.5 py-2.5 min-h-[44px] font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 outline-none disabled:opacity-60"
              />
              {nameError && (
                <span role="alert" className="font-body text-body-sm text-light-error">
                  {nameError}
                </span>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-light-outline-variant/40">
              <button
                type="button"
                disabled={savingName}
                onClick={() => onCloseNameModal?.(isFirstVisitNamePrompt)}
                className="px-4 py-2 min-h-[40px] rounded-md border border-light-outline-variant text-light-on-surface font-body text-label-md hover:bg-light-surface-container-low disabled:opacity-60"
              >
                {isFirstVisitNamePrompt ? 'Nanti Saja' : 'Batal'}
              </button>
              <button
                type="submit"
                disabled={savingName}
                className="inline-flex items-center gap-1.5 px-5 py-2 min-h-[40px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  check
                </span>
                <span>{savingName ? 'Menyimpan...' : 'Simpan Nama'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

