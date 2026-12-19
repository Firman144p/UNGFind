import React, { useState } from 'react';
import { AppRoute, ReportItem, UserProfile } from '../types';
import { DEMO_CATALOG_REPORTS } from '../data/seedCatalog';
import { SafeImage } from '../components/SafeImage';
import { DemoTag, ReportStatusTag, ReportTypeTag } from '../components/StatusPill';

interface HomeDashboardProps {
  user: UserProfile;
  reports: ReportItem[];
  loading: boolean;
  previewMode?: boolean;
  onNavigate: (route: AppRoute) => void;
  onSearchBrowse: (keyword: string) => void;
  onOpenReport: (reportId: string, demoItem?: ReportItem) => void;
}

export function formatDisplayDate(dateStr: string): string {
  if (!dateStr) return '—';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('id-ID', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  user,
  reports,
  loading,
  previewMode = false,
  onNavigate,
  onSearchBrowse,
  onOpenReport,
}) => {
  const [quickQuery, setQuickQuery] = useState('');
  const [showDemoPreview, setShowDemoPreview] = useState(false);

  const firstName = (user.displayName || 'Mahasiswa').split(' ')[0];
  const publicReports = previewMode
    ? DEMO_CATALOG_REPORTS
    : reports.filter(
        (r) =>
          !r.isDemo &&
          (r.status === 'Pending Review' ||
            r.status === 'Active' ||
            r.status === 'Claim Submitted' ||
            r.status === 'Resolved')
      );
  const activeLostCount = publicReports.filter(
    (r) => r.type === 'Lost' && (r.status === 'Active' || r.status === 'Claim Submitted')
  ).length;
  const activeFoundCount = publicReports.filter(
    (r) => r.type === 'Found' && (r.status === 'Active' || r.status === 'Claim Submitted')
  ).length;
  const resolvedCount = publicReports.filter((r) => r.status === 'Resolved').length;

  const recentReports = [...publicReports]
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 4);

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchBrowse(quickQuery.trim());
  };

  return (
    <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-8">
      <section className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 sm:p-8 shadow-[0_8px_24px_-12px_rgba(0,67,105,0.08)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div className="flex flex-col gap-2 max-w-2xl">
          <div className="inline-flex items-center gap-2">
            <span className="font-body text-label-sm text-light-primary">
              Komunitas Kampus UNG
            </span>
          </div>
          <h1 className="font-headline text-headline-lg text-light-on-surface text-balance">
            Selamat datang kembali, {firstName}
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            Cari laporan kampus terbaru, laporkan barang hilang, atau catat barang yang Anda temukan agar administrator dapat mengoordinasikan verifikasi dan serah terima.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={previewMode}
            title={
              previewMode
                ? 'Dinonaktifkan dalam mode pratinjau (hanya lihat).'
                : undefined
            }
            onClick={() => onNavigate('report-lost')}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg shadow-sm hover:bg-light-primary-container transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-light-primary"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              search_off
            </span>
            <span>Laporkan Barang Hilang</span>
          </button>
          <button
            type="button"
            disabled={previewMode}
            title={
              previewMode
                ? 'Dinonaktifkan dalam mode pratinjau (hanya lihat).'
                : undefined
            }
            onClick={() => onNavigate('report-found')}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-body text-label-lg hover:bg-light-surface-container-low transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-light-surface-container-lowest"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              inventory_2
            </span>
            <span>Laporkan Barang Ditemukan</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('browse')}
            className="inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] rounded-md text-light-primary font-body text-label-lg hover:bg-light-surface-container-low transition-colors whitespace-nowrap shrink-0"
          >
            <span>Jelajahi Laporan</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('chat-room')}
            className="inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] rounded-md bg-light-surface-container-low border border-light-outline-variant/70 text-light-primary font-body text-label-lg hover:bg-sky-tint/40 transition-colors whitespace-nowrap shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              forum
            </span>
            <span>Room Chat</span>
          </button>
        </div>
      </section>

      <section aria-label="Pencarian cepat">
        <form onSubmit={handleQuickSearch} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <span
              className="material-symbols-outlined text-[20px] text-light-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder="Cari berdasarkan nama barang, deskripsi, atau gedung kampus..."
              aria-label="Cari laporan"
              className="w-full pl-11 pr-4 py-3 min-h-[44px] rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-on-surface-variant font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 outline-none"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container transition-colors shrink-0 whitespace-nowrap"
          >
            <span>Cari Laporan</span>
          </button>
        </form>
      </section>

      <section aria-label="Ringkasan kampus" className="flex flex-col gap-2.5">
        {previewMode && (
          <div className="flex items-center gap-2">
            <DemoTag />
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Ringkasan contoh dari data pratinjau
            </span>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 flex items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Barang hilang aktif
            </span>
            <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {activeLostCount}
            </span>
          </div>
          <div
            className="w-11 h-11 rounded-lg bg-light-error-container/60 text-light-error flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <span className="material-symbols-outlined text-[22px]">help_outline</span>
          </div>
        </article>

        <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 flex items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Barang ditemukan aktif
            </span>
            <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {activeFoundCount}
            </span>
          </div>
          <div
            className="w-11 h-11 rounded-lg bg-light-surface-container-low text-light-primary flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <span className="material-symbols-outlined text-[22px]">inventory_2</span>
          </div>
        </article>

        <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 flex items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Kasus selesai terbaru
            </span>
            <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {resolvedCount}
            </span>
          </div>
          <div
            className="w-11 h-11 rounded-lg bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <span className="material-symbols-outlined text-[22px]">verified</span>
          </div>
        </article>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Laporan terbaru
              </h2>
              {previewMode && <DemoTag />}
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {previewMode
                ? 'Angka ringkasan dan kartu di bawah ini adalah data contoh fiktif untuk keperluan pratinjau.'
                : 'Daftar publik menyembunyikan kontak pelapor dan detail verifikasi pribadi.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('browse')}
            className="inline-flex items-center gap-1 font-body text-label-lg text-light-primary hover:underline whitespace-nowrap min-h-[40px]"
          >
            <span>Lihat semua laporan</span>
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              arrow_forward
            </span>
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((slot) => (
              <div
                key={slot}
                className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 overflow-hidden animate-pulse"
              >
                <div className="w-full h-44 bg-light-surface-container-high" />
                <div className="p-4 flex flex-col gap-2.5">
                  <div className="h-4 w-24 rounded bg-light-surface-container-high" />
                  <div className="h-5 w-40 rounded bg-light-surface-container-high" />
                  <div className="h-3.5 w-32 rounded bg-light-surface-container" />
                </div>
              </div>
            ))}
          </div>
        ) : recentReports.length === 0 ? (
          <div className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-8 text-center flex flex-col items-center gap-4">
            <div
              className="w-12 h-12 rounded-full bg-light-surface-container-low text-light-primary flex items-center justify-center"
              aria-hidden="true"
            >
              <span className="material-symbols-outlined text-[24px]">inbox</span>
            </div>
            <div className="flex flex-col gap-1 max-w-md">
              <h3 className="font-headline text-headline-sm text-light-on-surface">
                Belum ada laporan kampus
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Ketika mahasiswa mengirim laporan barang hilang atau ditemukan dan administrator menerbitkannya, laporan akan tampil di sini.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={previewMode}
                title={
                  previewMode
                    ? 'Dinonaktifkan dalam mode pratinjau (hanya lihat).'
                    : undefined
                }
                onClick={() => onNavigate('report-lost')}
                className="px-4 py-2.5 min-h-[40px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Laporkan Barang Hilang
              </button>
              <button
                type="button"
                disabled={previewMode}
                title={
                  previewMode
                    ? 'Dinonaktifkan dalam mode pratinjau (hanya lihat).'
                    : undefined
                }
                onClick={() => onNavigate('report-found')}
                className="px-4 py-2.5 min-h-[40px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-md hover:bg-light-surface-container-low transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Laporkan Barang Ditemukan
              </button>
              <button
                type="button"
                onClick={() => setShowDemoPreview((prev) => !prev)}
                className="px-4 py-2.5 min-h-[40px] rounded-md text-light-on-surface-variant font-body text-label-md hover:bg-light-surface-container-low transition-colors underline"
              >
                {showDemoPreview ? 'Sembunyikan contoh demo' : 'Lihat contoh data demo'}
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
            {recentReports.map((item) => (
              <article
                key={item.id}
                className="h-full rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 overflow-hidden flex flex-col justify-between hover:border-light-primary/50 transition-colors"
              >
                <div>
                  <SafeImage
                    src={item.imageUrl}
                    alt={item.title}
                    className="w-full h-44 object-cover"
                    fallbackIcon={item.type === 'Lost' ? 'search_off' : 'inventory_2'}
                  />
                  <div className="p-4 flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.isDemo && <DemoTag />}
                        <ReportTypeTag type={item.type} />
                      </div>
                      <ReportStatusTag status={item.status} />
                    </div>
                    <h3 className="font-headline text-headline-sm text-light-on-surface line-clamp-1">
                      {item.title}
                    </h3>
                    <div className="flex flex-col gap-1 text-body-sm text-light-on-surface-variant">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <span
                          className="material-symbols-outlined text-[16px] shrink-0"
                          aria-hidden="true"
                        >
                          location_on
                        </span>
                        <span className="truncate">{item.location}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <span
                          className="material-symbols-outlined text-[16px] shrink-0"
                          aria-hidden="true"
                        >
                          calendar_today
                        </span>
                        <span>{formatDisplayDate(item.incidentDate)}</span>
                      </span>
                    </div>
                  </div>
                </div>
                <div className="px-4 pb-4">
                  <button
                    type="button"
                    onClick={() => onOpenReport(item.id, item.isDemo ? item : undefined)}
                    className="w-full inline-flex items-center justify-center px-4 py-2 min-h-[40px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-md hover:bg-light-surface-container-low transition-colors"
                  >
                    {item.isDemo ? 'Lihat Contoh Demo' : 'Lihat Detail'}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {showDemoPreview && recentReports.length === 0 && (
        <section
          aria-label="Contoh data demo fiktif"
          className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/60 p-6 flex flex-col gap-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <DemoTag />
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Data Contoh Fiktif (Terpisah dari Basis Data Asli)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowDemoPreview(false)}
              className="font-body text-label-md text-light-primary hover:underline"
            >
              Tutup contoh
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
            {DEMO_CATALOG_REPORTS.map((item) => (
              <article
                key={item.id}
                className="h-full rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <SafeImage
                    src={item.imageUrl}
                    alt={item.title}
                    className="w-full h-40 object-cover"
                    fallbackIcon={item.type === 'Lost' ? 'search_off' : 'inventory_2'}
                  />
                  <div className="p-4 flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <DemoTag />
                      <ReportTypeTag type={item.type} />
                      <ReportStatusTag status={item.status} />
                    </div>
                    <h3 className="font-headline text-headline-sm text-light-on-surface line-clamp-1">
                      {item.title}
                    </h3>
                    <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                      {item.location} · {formatDisplayDate(item.incidentDate)}
                    </span>
                  </div>
                </div>
                <div className="px-4 pb-4">
                  <button
                    type="button"
                    onClick={() => onOpenReport(item.id, item)}
                    className="w-full inline-flex items-center justify-center px-4 py-2 min-h-[40px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-md hover:bg-light-surface-container-low transition-colors"
                  >
                    Lihat Contoh Demo
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  );
};

