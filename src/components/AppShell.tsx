import React, { useEffect, useRef, useState } from 'react';
import ungLogo from '../assets/images/logo-ung.jpg';
import {
  AFFILIATION_OPTIONS,
  APP_VERSION,
  AppRoute,
  UserAffiliation,
  UserProfile,
} from '../types';

interface AppShellProps {
  currentRoute: AppRoute;
  user: UserProfile;
  authNotice?: string | null;
  dataError?: string | null;
  previewMode?: boolean;
  onDismissNotice?: () => void;
  onDismissError?: () => void;
  onChangeAffiliation: (affiliation: UserAffiliation) => Promise<void>;
  onNavigate: (route: AppRoute) => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  currentRoute,
  user,
  authNotice,
  dataError,
  previewMode = false,
  onDismissNotice,
  onDismissError,
  onChangeAffiliation,
  onNavigate,
  onSignOut,
  children,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [savingAffil, setSavingAffil] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuOpen(false);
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

  const handleAffiliationSelect = async (next: UserAffiliation) => {
    if (next === user.affiliation) return;
    setSavingAffil(true);
    try {
      await onChangeAffiliation(next);
    } finally {
      setSavingAffil(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between pb-16 md:pb-0 bg-light-surface text-light-on-surface overflow-x-hidden">
      <header className="sticky top-0 z-40 w-full border-b border-light-outline-variant/50 bg-light-surface-container-lowest">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="flex items-center gap-2.5 shrink-0 text-left focus-visible:outline-2 focus-visible:outline-light-primary rounded-md"
            >
              <img src={ungLogo} alt="Universitas Negeri Gorontalo" className="w-9 h-9 object-contain shrink-0" />
              <span className="font-headline text-headline-sm text-light-on-surface whitespace-nowrap shrink-0">
                UNG Find
              </span>
            </button>
            <span
              role="status"
              className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant/60 font-mono text-mono-sm whitespace-nowrap"
            >
              {APP_VERSION}
            </span>
          </div>

          <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const active =
                item.route === 'browse' ? isBrowseGroup : currentRoute === item.route;
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => onNavigate(item.route)}
                  aria-current={active ? 'page' : undefined}
                  className={`px-3.5 py-2 rounded-md font-body text-label-lg whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-light-primary ${
                    active
                      ? 'bg-light-surface-container-low text-light-primary'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                  }`}
                >
                  {item.label}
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

          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="true"
              aria-label={`Menu akun untuk ${user.displayName}`}
              className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-full border border-light-outline-variant/60 bg-light-surface-container-lowest hover:bg-light-surface-container-low transition-colors focus-visible:outline-2 focus-visible:outline-light-primary min-h-[40px]"
            >
              <span className="w-7 h-7 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center font-headline text-label-sm shrink-0">
                {initial}
              </span>
              <span className="hidden sm:inline font-body text-label-md text-light-on-surface whitespace-nowrap max-w-[140px] truncate">
                {user.displayName}
              </span>
              <span
                className="material-symbols-outlined text-[18px] text-light-on-surface-variant"
                aria-hidden="true"
              >
                expand_more
              </span>
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant/70 shadow-lg py-2 z-50">
                <div className="px-4 py-2.5 border-b border-light-outline-variant/40 flex flex-col gap-1">
                  <div className="font-body text-label-md text-light-on-surface truncate">
                    {user.displayName}
                  </div>
                  <div className="font-mono text-mono-sm text-light-on-surface-variant truncate">
                    {user.email}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1.5">
                    <label
                      htmlFor="user-affiliation-select"
                      className="font-body text-label-sm text-light-on-surface-variant"
                    >
                      Peran UNG:
                    </label>
                    <select
                      id="user-affiliation-select"
                      value={user.affiliation}
                      disabled={savingAffil || previewMode}
                      title={
                        previewMode
                          ? 'Dinonaktifkan dalam mode pratinjau (hanya lihat).'
                          : undefined
                      }
                      onChange={(e) =>
                        handleAffiliationSelect(e.target.value as UserAffiliation)
                      }
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-label-sm py-1 px-2 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {AFFILIATION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {previewMode ? (
                    <div className="mt-1 font-body text-label-sm text-light-primary">
                      Mode Pratinjau (Hanya Lihat)
                    </div>
                  ) : user.role === 'admin' ? (
                    <div className="mt-1 font-body text-label-sm text-light-primary">
                      Administrator Resmi ({affiliationLabel})
                    </div>
                  ) : (
                    <div className="mt-1 font-body text-label-sm text-light-on-surface-variant">
                      {affiliationLabel} UNG Terverifikasi
                    </div>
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
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-body-sm text-light-on-surface hover:bg-light-surface-container-low text-left"
                >
                  <span
                    className="material-symbols-outlined text-[18px] text-light-on-surface-variant"
                    aria-hidden="true"
                  >
                    forum
                  </span>
                  <span>Room Chat</span>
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
                  <span>{previewMode ? 'Keluar dari Pratinjau' : 'Keluar'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {(previewMode || authNotice || dataError) && (
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 pt-4 flex flex-col gap-2">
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
                  visibility
                </span>
                <span className="font-body text-body-sm">
                  <strong className="font-semibold">Mode Pratinjau (Hanya Lihat):</strong>{' '}
                  Menampilkan data contoh fiktif tanpa login. Tombol buat, ubah, klaim, dan unggah laporan dinonaktifkan, dan tidak ada data yang dikirim ke Supabase.
                </span>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="font-body text-label-md text-light-primary hover:underline whitespace-nowrap shrink-0"
              >
                Keluar dari Pratinjau
              </button>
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
            UNG Find · <span className="font-mono text-mono-sm">{APP_VERSION}</span> · Universitas Negeri Gorontalo
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              disabled={previewMode}
              title={
                previewMode
                  ? 'Dinonaktifkan dalam mode pratinjau (hanya lihat).'
                  : undefined
              }
              className="font-body text-label-md text-light-primary hover:underline whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed disabled:no-underline"
            >
              Panel Admin
            </button>
            <span className="hidden sm:inline font-body text-body-sm">
              Sistem Barang Hilang &amp; Ditemukan Kampus
            </span>
          </div>
        </div>
      </footer>

      <nav
        aria-label="Navigasi seluler"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-light-outline-variant/60 bg-light-surface-container-lowest px-1.5 py-1.5 grid grid-cols-5 gap-1"
      >
        {navItems.map((item) => {
          const active =
            item.route === 'browse' ? isBrowseGroup : currentRoute === item.route;
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => onNavigate(item.route)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center py-1.5 min-h-[44px] rounded-md ${
                active ? 'text-light-primary' : 'text-light-on-surface-variant'
              }`}
            >
              <span
                className="material-symbols-outlined text-[20px]"
                style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}
                aria-hidden="true"
              >
                {item.icon}
              </span>
              <span className="font-body text-label-sm">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};

