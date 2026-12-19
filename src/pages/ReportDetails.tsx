import React, { useEffect, useState } from 'react';
import {
  AppRoute,
  ITEM_CATEGORIES,
  ReportItem,
  ReportPrivateDetails,
  UserProfile,
} from '../types';
import { SafeImage } from '../components/SafeImage';
import { DemoTag, ReportStatusTag, ReportTypeTag } from '../components/StatusPill';
import { formatDisplayDate } from './HomeDashboard';

interface ReportDetailsProps {
  report: ReportItem;
  user: UserProfile;
  previewMode?: boolean;
  loadPrivateDetails: (reportId: string) => Promise<ReportPrivateDetails | null>;
  onNavigate: (route: AppRoute) => void;
  onStartClaim: (report: ReportItem) => void;
}

export const ReportDetails: React.FC<ReportDetailsProps> = ({
  report,
  user,
  previewMode = false,
  loadPrivateDetails,
  onNavigate,
  onStartClaim,
}) => {
  const [privateDetails, setPrivateDetails] = useState<ReportPrivateDetails | null>(null);
  const canViewPrivate =
    !previewMode && !report.isDemo && (user.role === 'admin' || report.reporterId === user.uid);

  useEffect(() => {
    let active = true;
    if (!canViewPrivate) {
      setPrivateDetails(null);
      return;
    }
    loadPrivateDetails(report.id)
      .then((res) => {
        if (active) setPrivateDetails(res);
      })
      .catch(() => {
        if (active) setPrivateDetails(null);
      });
    return () => {
      active = false;
    };
  }, [report.id, canViewPrivate, loadPrivateDetails]);

  const categoryLabel =
    ITEM_CATEGORIES.find((c) => c.value === report.category)?.label || report.category;

  const isEligibleFoundReport =
    !previewMode &&
    !report.isDemo &&
    report.type === 'Found' &&
    (report.status === 'Active' || report.status === 'Claim Submitted');

  return (
    <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-2 font-body text-body-sm text-light-on-surface-variant"
      >
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="hover:text-light-primary"
        >
          Beranda
        </button>
        <span aria-hidden="true">/</span>
        <button
          type="button"
          onClick={() => onNavigate('browse')}
          className="hover:text-light-primary"
        >
          Jelajahi Laporan
        </button>
        <span aria-hidden="true">/</span>
        <span className="text-light-on-surface font-semibold">{report.title}</span>
      </nav>

      <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 overflow-hidden shadow-[0_12px_36px_-12px_rgba(0,67,105,0.10)] grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-5 bg-light-surface-container-low flex items-center justify-center p-4 sm:p-6">
          <SafeImage
            src={report.imageUrl}
            alt={report.title}
            className="w-full h-64 sm:h-80 lg:h-full object-cover rounded-lg"
            fallbackIcon={report.type === 'Lost' ? 'search_off' : 'inventory_2'}
          />
        </div>

        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {report.isDemo && <DemoTag />}
                <ReportTypeTag type={report.type} verbose />
                <ReportStatusTag status={report.status} />
              </div>
              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                Kasus #{report.caseCode}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <h1 className="font-headline text-display-lg-mobile lg:text-headline-lg text-light-on-surface">
                {report.title}
              </h1>
              <span className="font-body text-label-md text-light-on-surface-variant">
                Kategori: {categoryLabel}
              </span>
            </div>

            <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
              {report.description}
            </p>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-light-outline-variant/40">
              <div className="flex flex-col gap-0.5">
                <dt className="font-body text-label-sm text-light-on-surface-variant">
                  Perkiraan lokasi
                </dt>
                <dd className="font-body text-body-md text-light-on-surface inline-flex items-center gap-1.5">
                  <span
                    className="material-symbols-outlined text-[18px] text-light-primary"
                    aria-hidden="true"
                  >
                    location_on
                  </span>
                  <span>{report.location}</span>
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="font-body text-label-sm text-light-on-surface-variant">
                  {report.type === 'Found' ? 'Tanggal & waktu ditemukan' : 'Tanggal & waktu hilang'}
                </dt>
                <dd className="font-body text-body-md text-light-on-surface inline-flex items-center gap-1.5 tabular-nums">
                  <span
                    className="material-symbols-outlined text-[18px] text-light-primary"
                    aria-hidden="true"
                  >
                    calendar_today
                  </span>
                  <span>
                    {formatDisplayDate(report.incidentDate)}
                    {report.incidentTime ? ` · ${report.incidentTime}` : ''}
                  </span>
                </dd>
              </div>
            </dl>

            {report.status === 'Resolved' && report.handoverDate && (
              <div className="rounded-lg bg-light-surface-container-low border border-light-outline-variant/60 p-3.5 flex items-center gap-2.5 text-light-on-surface">
                <span className="material-symbols-outlined text-[20px] text-light-primary" aria-hidden="true">
                  verified
                </span>
                <span className="font-body text-body-sm">
                  Serah terima telah selesai dan tercatat pada{' '}
                  <strong className="font-semibold tabular-nums">
                    {formatDisplayDate(report.handoverDate)}
                  </strong>
                  .
                </span>
              </div>
            )}

            {canViewPrivate && report.adminNote && (
              <div className="rounded-lg bg-light-surface-container border border-light-outline-variant/70 p-4 flex flex-col gap-1">
                <span className="font-body text-label-md text-light-on-surface">
                  Catatan tinjauan administrator
                </span>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {report.adminNote}
                </p>
              </div>
            )}

            {canViewPrivate && privateDetails && (
              <div className="rounded-lg bg-light-surface-container-low border border-light-primary/30 p-4 flex flex-col gap-1.5">
                <div className="flex items-center gap-2 text-light-primary">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    lock
                  </span>
                  <span className="font-body text-label-md">
                    Catatan verifikasi pribadi (Hanya terlihat oleh pelapor &amp; admin resmi)
                  </span>
                </div>
                <p className="font-body text-body-sm text-light-on-surface">
                  {privateDetails.privateNotes || 'Tidak ada catatan pribadi yang disimpan.'}
                </p>
                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                  Pelapor: {privateDetails.reporterName} ({privateDetails.reporterEmail})
                </span>
              </div>
            )}

            <div
              role="note"
              className="flex items-start gap-3 p-3.5 rounded-md bg-light-surface-container-low border border-light-outline-variant/60 text-light-on-surface-variant"
            >
              <span
                className="material-symbols-outlined text-[20px] text-light-primary shrink-0 mt-0.5"
                aria-hidden="true"
              >
                verified_user
              </span>
              <span className="font-body text-body-sm">
                Alamat email pelapor, nomor telepon, dan detail verifikasi pribadi tidak pernah ditampilkan secara publik. Mengajukan klaim tidak menjamin pengembalian barang; setiap klaim harus diverifikasi dan disetujui administrator UNG Find sebelum serah terima.
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-3 border-t border-light-outline-variant/40">
            {isEligibleFoundReport ? (
              <button
                type="button"
                onClick={() => onStartClaim(report)}
                className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3.5 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg shadow-sm hover:bg-light-primary-container transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  fact_check
                </span>
                <span>Ajukan Klaim</span>
              </button>
            ) : report.isDemo || previewMode ? (
              <button
                type="button"
                disabled
                title="Dinonaktifkan dalam mode pratinjau (hanya lihat)."
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3.5 min-h-[44px] rounded-md bg-light-surface-container text-light-on-surface-variant font-body text-body-sm text-center disabled:opacity-65 disabled:cursor-not-allowed"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  lock
                </span>
                <span>
                  {previewMode
                    ? 'Klaim & unggah dinonaktifkan di mode pratinjau'
                    : 'Hanya contoh demo — klaim dinonaktifkan'}
                </span>
              </button>
            ) : report.type === 'Lost' ? (
              <button
                type="button"
                onClick={() => onNavigate('report-found')}
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3.5 min-h-[44px] rounded-md bg-light-secondary-container text-light-on-secondary-container font-body text-label-lg hover:opacity-90 transition-opacity"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  inventory_2
                </span>
                <span>Menemukan barang ini? Kirim Laporan Temuan</span>
              </button>
            ) : (
              <div className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-md bg-light-surface-container text-light-on-surface-variant font-body text-label-lg">
                <span>
                  {report.status === 'Resolved'
                    ? 'Kasus Selesai & Diserahkan'
                    : report.status === 'Rejected'
                    ? 'Laporan Ditutup'
                    : report.status === 'More Information Needed'
                    ? 'Menunggu Detail Tambahan dari Pelapor'
                    : 'Menunggu Publikasi Petugas'}
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={() => onNavigate('browse')}
              className="inline-flex items-center justify-center gap-2 px-5 py-3.5 min-h-[44px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-lg hover:bg-light-surface-container-low transition-colors"
            >
              <span>Kembali ke Daftar</span>
            </button>
          </div>
        </div>
      </article>
    </main>
  );
};
