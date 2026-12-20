import React, { useState } from 'react';
import { formatReadableError } from '../supabase';
import {
  AppRoute,
  BLUEPRINT_LIMITS,
  CAMPUS_AREAS,
  CAMPUS_AREA_META,
  ITEM_CATEGORIES,
  ItemCategory,
  ReportItem,
} from '../types';
import { UpdateMyReportInput } from '../services/supabaseService';
import { countMatchesForReport } from '../utils/matching';
import { SafeImage } from '../components/SafeImage';
import { ReportInlineMeta, ReportStatusTag, ReportTypeTag } from '../components/StatusPill';
import { formatDisplayDate } from './HomeDashboard';

interface MyReportsProps {
  reports: ReportItem[];
  allReports?: ReportItem[];
  loading: boolean;
  error?: string | null;
  previewMode?: boolean;
  onRetry?: () => void;
  onNavigate: (route: AppRoute) => void;
  onOpenReport: (reportId: string) => void;
  onUpdateMyReport: (reportId: string, input: UpdateMyReportInput) => Promise<void>;
  onResolveMyReport?: (reportId: string, handoverDate?: string) => Promise<void>;
  onDeleteMyReport?: (reportId: string) => Promise<void>;
}

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const MyReports: React.FC<MyReportsProps> = ({
  reports,
  allReports = [],
  loading,
  error,
  previewMode = false,
  onRetry,
  onNavigate,
  onOpenReport,
  onUpdateMyReport,
  onResolveMyReport,
  onDeleteMyReport,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState<ItemCategory>('Other');
  const [editDesc, setEditDesc] = useState('');
  const [editCampusArea, setEditCampusArea] = useState<string>(CAMPUS_AREAS[0]);
  const [editLocation, setEditLocation] = useState('');
  const [editDate, setEditDate] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ReportItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [pendingResolve, setPendingResolve] = useState<ReportItem | null>(null);
  const [resolveDate, setResolveDate] = useState<string>(() => getLocalTodayIso());
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const startEditing = (item: ReportItem) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditCategory(item.category);
    setEditDesc(item.description);
    setEditCampusArea(item.campusArea || CAMPUS_AREAS[0]);
    setEditLocation(item.location);
    setEditDate(item.incidentDate);
    setEditError(null);
  };

  const handleSaveEdit = async (item: ReportItem) => {
    if (editTitle.trim().length < 2 || editDesc.trim().length < 5 || editLocation.trim().length < 2) {
      setEditError('Isi nama barang (min 2 karakter), deskripsi (min 5 karakter), dan lokasi.');
      return;
    }
    setSavingId(item.id);
    setEditError(null);
    try {
      await onUpdateMyReport(item.id, {
        title: editTitle.trim(),
        category: editCategory,
        description: editDesc.trim(),
        campusArea: editCampusArea,
        location: editLocation.trim(),
        incidentDate: editDate,
        incidentTime: item.incidentTime,
        currentStatus: item.status,
      });
      setEditingId(null);
    } catch (err) {
      setEditError(formatReadableError(err));
    } finally {
      setSavingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete || !onDeleteMyReport || previewMode) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const removedLabel = `${pendingDelete.title} (#${pendingDelete.caseCode})`;
      await onDeleteMyReport(pendingDelete.id);
      if (editingId === pendingDelete.id) setEditingId(null);
      setPendingDelete(null);
      setActionSuccess(`Laporan "${removedLabel}" berhasil dihapus.`);
    } catch (err) {
      setDeleteError(formatReadableError(err));
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmResolve = async () => {
    if (!pendingResolve || !onResolveMyReport || previewMode) return;
    setResolving(true);
    setResolveError(null);
    try {
      const resolvedLabel = `${pendingResolve.title} (#${pendingResolve.caseCode})`;
      await onResolveMyReport(pendingResolve.id, resolveDate || getLocalTodayIso());
      if (editingId === pendingResolve.id) setEditingId(null);
      setPendingResolve(null);
      setActionSuccess(`Kasus "${resolvedLabel}" ditandai selesai — barang sudah kembali.`);
    } catch (err) {
      setResolveError(formatReadableError(err));
    } finally {
      setResolving(false);
    }
  };

  return (
    <main className="flex-1 w-full max-w-5xl mx-auto px-5 sm:px-6 py-7 sm:py-10 flex flex-col gap-7 sm:gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-[24px] leading-tight sm:text-headline-lg text-light-on-surface">
            Laporan Saya
          </h1>
          <p className="font-body text-body-sm sm:text-body-md text-light-on-surface-variant mt-1">
            Pantau status peninjauan dan pembaruan laporan barang hilang maupun ditemukan yang Anda kirim.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={previewMode}
            title={previewMode ? 'Dinonaktifkan dalam mode pratinjau (hanya lihat).' : undefined}
            onClick={() => onNavigate('report-lost')}
            className="px-4 py-2 min-h-[40px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Laporkan Hilang
          </button>
          <button
            type="button"
            disabled={previewMode}
            title={previewMode ? 'Dinonaktifkan dalam mode pratinjau (hanya lihat).' : undefined}
            onClick={() => onNavigate('report-found')}
            className="px-4 py-2 min-h-[40px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-md hover:bg-light-surface-container-low transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Laporkan Temuan
          </button>
        </div>
      </div>

      {actionSuccess && (
        <div
          role="status"
          className="rounded-lg bg-sky-tint/40 border border-light-primary/30 px-4 py-3 flex items-center justify-between gap-3"
        >
          <span className="font-body text-body-sm text-light-on-surface">{actionSuccess}</span>
          <button
            type="button"
            onClick={() => setActionSuccess(null)}
            className="font-body text-label-sm text-light-primary hover:underline"
          >
            Tutup
          </button>
        </div>
      )}

      {loading ? (
        <section
          className="flex flex-col divide-y divide-light-outline-variant/40 sm:divide-y-0 sm:gap-2.5"
          aria-label="Memuat laporan"
        >
          {[1, 2].map((slot) => (
            <div
              key={slot}
              className="py-4 sm:p-6 sm:rounded-xl sm:bg-light-surface-container-lowest sm:border sm:border-light-outline-variant/60 flex items-center gap-3.5 sm:gap-4 animate-pulse"
            >
              <div className="w-[72px] h-[72px] sm:w-16 sm:h-16 rounded-lg bg-light-surface-container-high shrink-0" />
              <div className="flex-1 flex flex-col gap-2">
                <div className="h-3.5 w-32 rounded bg-light-surface-container-high" />
                <div className="h-4 w-48 max-w-full rounded bg-light-surface-container-high" />
                <div className="h-3 w-36 max-w-full rounded bg-light-surface-container" />
              </div>
            </div>
          ))}
        </section>
      ) : error && reports.length === 0 ? (
        <section
          role="alert"
          className="rounded-xl bg-light-error-container/40 border border-light-error/30 p-8 text-center flex flex-col items-center gap-4"
        >
          <span className="material-symbols-outlined text-[28px] text-light-error" aria-hidden="true">
            error_outline
          </span>
          <div className="flex flex-col gap-1 max-w-md">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Gagal memuat laporan Anda
            </h2>
            <p className="font-body text-body-sm text-light-on-error-container">{error}</p>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="px-5 py-2.5 min-h-[40px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container transition-colors"
            >
              Coba Lagi
            </button>
          )}
        </section>
      ) : reports.length === 0 ? (
        <section className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-8 text-center flex flex-col items-center gap-4">
          <div
            className="w-12 h-12 rounded-full bg-light-surface-container-low text-light-primary flex items-center justify-center"
            aria-hidden="true"
          >
            <span className="material-symbols-outlined text-[24px]">assignment</span>
          </div>
          <div className="flex flex-col gap-1 max-w-md">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Anda belum mengirim laporan apa pun
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Jika Anda kehilangan barang di kampus atau menemukan suatu barang, buat laporan untuk memulai.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              disabled={previewMode}
              title={previewMode ? 'Dinonaktifkan dalam mode pratinjau (hanya lihat).' : undefined}
              onClick={() => onNavigate('report-lost')}
              className="px-5 py-2.5 min-h-[40px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Laporkan Barang Hilang
            </button>
            <button
              type="button"
              disabled={previewMode}
              title={previewMode ? 'Dinonaktifkan dalam mode pratinjau (hanya lihat).' : undefined}
              onClick={() => onNavigate('report-found')}
              className="px-5 py-2.5 min-h-[40px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-md hover:bg-light-surface-container-low transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Laporkan Barang Ditemukan
            </button>
          </div>
        </section>
      ) : (
        <section className="flex flex-col divide-y divide-light-outline-variant/40 sm:divide-y-0 sm:gap-3">
          {reports.map((item) => {
            const canEdit =
              item.status === 'Pending Review' ||
              item.status === 'More Information Needed' ||
              item.status === 'Active';
            const canDelete =
              Boolean(onDeleteMyReport) &&
              item.status !== 'Resolved' &&
              item.status !== 'Claim Submitted';
            const canResolve =
              Boolean(onResolveMyReport) &&
              item.status !== 'Resolved' &&
              item.status !== 'Rejected';
            const matchCount =
              !previewMode && allReports.length > 0
                ? countMatchesForReport(item, allReports)
                : 0;

            return (
              <article
                key={item.id}
                className="py-4 sm:p-6 sm:rounded-xl sm:bg-light-surface-container-lowest sm:border sm:border-light-outline-variant/60 flex flex-col gap-3.5 sm:gap-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                  <button
                    type="button"
                    onClick={() => onOpenReport(item.id)}
                    className="flex items-center sm:items-start gap-3.5 sm:gap-4 text-left flex-1 min-w-0 rounded-lg py-0.5 px-1 -mx-1 hover:bg-light-surface-container-low/40 sm:hover:bg-transparent !translate-y-0 active:!scale-[0.99] transition-colors"
                  >
                    <SafeImage
                      src={item.imageUrl}
                      alt={item.title}
                      compact
                      className="w-[72px] h-[72px] sm:w-16 sm:h-16 rounded-lg object-cover shrink-0"
                      fallbackIcon={item.type === 'Lost' ? 'search_off' : 'inventory_2'}
                    />
                    <div className="min-w-0 flex-1 flex flex-col gap-1">
                      <div className="sm:hidden">
                        <ReportInlineMeta
                          type={item.type}
                          status={item.status}
                          suffix={
                            matchCount > 0
                              ? `${matchCount} cocok`
                              : `#${item.caseCode}`
                          }
                        />
                      </div>
                      <div className="hidden sm:flex flex-wrap items-center gap-2">
                        <ReportTypeTag type={item.type} />
                        <ReportStatusTag status={item.status} />
                        {matchCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-body text-[12px] font-semibold">
                            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                              auto_awesome
                            </span>
                            <span>{matchCount} cocok</span>
                          </span>
                        )}
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">
                          #{item.caseCode}
                        </span>
                      </div>
                      <h2 className="font-headline text-[15px] sm:text-headline-sm text-light-on-surface line-clamp-1">
                        {item.title}
                      </h2>
                      <div className="flex items-center gap-1.5 font-body text-[12px] sm:text-body-sm text-light-on-surface-variant min-w-0 tabular-nums">
                        <span className="truncate">{item.location}</span>
                        <span aria-hidden="true" className="text-light-outline shrink-0">
                          ·
                        </span>
                        <span className="shrink-0">
                          {formatDisplayDate(item.incidentDate)}
                          {item.status === 'Resolved' && item.handoverDate
                            ? ` · Diserahkan ${formatDisplayDate(item.handoverDate)}`
                            : ''}
                        </span>
                      </div>
                    </div>
                    <span
                      className="sm:hidden material-symbols-outlined text-[18px] text-light-outline shrink-0"
                      aria-hidden="true"
                    >
                      chevron_right
                    </span>
                  </button>
                  <div className="flex flex-wrap items-center gap-2 shrink-0 pl-[86px] sm:pl-0">
                    {canEdit && editingId !== item.id && (
                      <button
                        type="button"
                        disabled={previewMode}
                        title={
                          previewMode
                            ? 'Dinonaktifkan dalam mode pratinjau (hanya lihat).'
                            : undefined
                        }
                        onClick={() => startEditing(item)}
                        className="inline-flex items-center justify-center px-3 py-1.5 sm:px-3.5 sm:py-2 min-h-[40px] rounded-md border border-light-outline-variant text-light-on-surface font-body text-[12px] sm:text-label-md hover:bg-light-surface-container-low whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {item.status === 'More Information Needed' ? 'Perbarui & Kirim Ulang' : 'Ubah'}
                      </button>
                    )}
                    {canResolve && (
                      <button
                        type="button"
                        disabled={previewMode || resolving}
                        title={
                          previewMode
                            ? 'Dinonaktifkan dalam mode pratinjau (hanya lihat).'
                            : 'Tandai kasus selesai jika barang sudah kembali atau diserahkan'
                        }
                        onClick={() => {
                          setResolveError(null);
                          setActionSuccess(null);
                          setResolveDate(getLocalTodayIso());
                          setPendingResolve(item);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 min-h-[40px] rounded-md bg-light-secondary-container text-light-on-secondary-container font-body text-[12px] sm:text-label-md hover:opacity-90 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <span className="material-symbols-outlined text-[16px] sm:text-[18px]" aria-hidden="true">
                          task_alt
                        </span>
                        <span>Barang Sudah Kembali</span>
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        disabled={previewMode || deleting}
                        title={
                          previewMode
                            ? 'Dinonaktifkan dalam mode pratinjau (hanya lihat).'
                            : 'Hapus laporan ini jika tidak jadi atau salah memasukkan barang'
                        }
                        onClick={() => {
                          setDeleteError(null);
                          setActionSuccess(null);
                          setPendingDelete(item);
                        }}
                        aria-label={`Hapus laporan ${item.title}`}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 sm:px-3.5 sm:py-2 min-h-[40px] rounded-md border border-light-error/40 text-light-error font-body text-[12px] sm:text-label-md hover:bg-light-error-container/30 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <span className="material-symbols-outlined text-[16px] sm:text-[18px]" aria-hidden="true">
                          delete
                        </span>
                        <span>Hapus</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenReport(item.id)}
                      className="hidden sm:inline-flex items-center justify-center px-4 py-2 min-h-[40px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-md hover:bg-light-surface-container-low whitespace-nowrap"
                    >
                      Lihat Detail
                    </button>
                  </div>
                </div>

                {item.adminNote && (
                  <div className="rounded-md bg-light-surface-container-low border border-light-outline-variant/60 px-3.5 py-2.5 font-body text-body-sm text-light-on-surface-variant">
                    <span className="font-semibold text-light-on-surface">Catatan petugas:</span>{' '}
                    {item.adminNote}
                  </div>
                )}

                {editingId === item.id && (
                  <div className="rounded-lg bg-light-surface-container-low border border-light-outline-variant/60 p-4 flex flex-col gap-3">
                    {editError && (
                      <div role="alert" className="font-body text-body-sm text-light-error">
                        {editError}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor={`edit-title-${item.id}`}
                          className="font-body text-label-sm text-light-on-surface"
                        >
                          Nama barang
                        </label>
                        <input
                          id={`edit-title-${item.id}`}
                          type="text"
                          maxLength={BLUEPRINT_LIMITS.MAX_TITLE_LENGTH}
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor={`edit-cat-${item.id}`}
                          className="font-body text-label-sm text-light-on-surface"
                        >
                          Kategori
                        </label>
                        <select
                          id={`edit-cat-${item.id}`}
                          value={editCategory}
                          onChange={(e) => setEditCategory(e.target.value as ItemCategory)}
                          className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm"
                        >
                          {ITEM_CATEGORIES.map((c) => (
                            <option key={c.value} value={c.value}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor={`edit-area-${item.id}`}
                          className="font-body text-label-sm text-light-on-surface"
                        >
                          Kategori lokasi kampus
                        </label>
                        <select
                          id={`edit-area-${item.id}`}
                          value={editCampusArea}
                          onChange={(e) => setEditCampusArea(e.target.value)}
                          className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm"
                        >
                          {!(CAMPUS_AREAS as readonly string[]).includes(editCampusArea) &&
                            editCampusArea && (
                              <option value={editCampusArea}>{editCampusArea}</option>
                            )}
                          {CAMPUS_AREAS.map((area) => (
                            <option key={area} value={area}>
                              {CAMPUS_AREA_META[area].label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor={`edit-loc-${item.id}`}
                          className="font-body text-label-sm text-light-on-surface"
                        >
                          Deskripsi lokasi
                        </label>
                        <input
                          id={`edit-loc-${item.id}`}
                          type="text"
                          maxLength={BLUEPRINT_LIMITS.MAX_LOCATION_LENGTH}
                          value={editLocation}
                          onChange={(e) => setEditLocation(e.target.value)}
                          className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor={`edit-desc-${item.id}`}
                        className="font-body text-label-sm text-light-on-surface"
                      >
                        Deskripsi
                      </label>
                      <textarea
                        id={`edit-desc-${item.id}`}
                        rows={2}
                        maxLength={BLUEPRINT_LIMITS.MAX_DESCRIPTION_LENGTH}
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm"
                      />
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-4 py-2 rounded-md border border-light-outline-variant text-light-primary font-body text-label-sm"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={previewMode || savingId === item.id}
                        onClick={() => handleSaveEdit(item)}
                        className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary font-body text-label-sm hover:bg-light-primary-container disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        {savingId === item.id ? 'Menyimpan...' : 'Simpan Perubahan'}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}

      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="my-report-delete-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting) setPendingDelete(null);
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
                  id="my-report-delete-title"
                  className="font-headline text-headline-sm text-light-on-surface"
                >
                  Hapus Laporan?
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                  Anda yakin ingin menghapus laporan{' '}
                  <span className="font-semibold text-light-on-surface">
                    {pendingDelete.title} (#{pendingDelete.caseCode})
                  </span>
                  ?
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-2 rounded-md bg-light-surface-container-low border border-light-outline-variant/50 p-3">
                  Laporan, foto, dan seluruh komentar di dalamnya akan dihapus permanen. Gunakan ini jika Anda tidak jadi melaporkan atau salah memasukkan barang.
                </p>
              </div>
            </div>

            {deleteError && (
              <div
                role="alert"
                className="p-3 rounded-md bg-light-error-container/50 text-light-error font-body text-body-sm"
              >
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-light-outline-variant/40">
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setDeleteError(null);
                  setPendingDelete(null);
                }}
                className="px-4 py-2 min-h-[40px] rounded-md border border-light-outline-variant text-light-on-surface font-body text-label-md hover:bg-light-surface-container-low disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-md bg-light-error text-light-on-error font-body text-label-md hover:opacity-90 disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  delete
                </span>
                <span>{deleting ? 'Menghapus...' : 'Ya, Hapus'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {pendingResolve && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="my-report-resolve-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !resolving) setPendingResolve(null);
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-light-on-surface/50"
        >
          <div className="w-full max-w-md rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-6 shadow-2xl flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                  task_alt
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <h2
                  id="my-report-resolve-title"
                  className="font-headline text-headline-sm text-light-on-surface"
                >
                  Selesaikan Kasus?
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                  Apakah barang pada laporan{' '}
                  <span className="font-semibold text-light-on-surface">
                    {pendingResolve.title} (#{pendingResolve.caseCode})
                  </span>{' '}
                  sudah kembali atau diserahkan ke pemiliknya?
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="my-report-resolve-date"
                className="font-body text-label-sm text-light-on-surface"
              >
                Tanggal barang kembali / serah terima
              </label>
              <input
                id="my-report-resolve-date"
                type="date"
                value={resolveDate}
                disabled={resolving}
                onChange={(e) => setResolveDate(e.target.value)}
                className="rounded-md border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface"
              />
              <p className="font-body text-[12px] text-light-on-surface-variant">
                Status laporan akan diubah menjadi <strong className="text-light-on-surface">Selesai</strong> dan tercatat dalam statistik kasus selesai kampus.
              </p>
            </div>

            {resolveError && (
              <div
                role="alert"
                className="p-3 rounded-md bg-light-error-container/50 text-light-error font-body text-body-sm"
              >
                {resolveError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-light-outline-variant/40">
              <button
                type="button"
                disabled={resolving}
                onClick={() => {
                  setResolveError(null);
                  setPendingResolve(null);
                }}
                className="px-4 py-2 min-h-[40px] rounded-md border border-light-outline-variant text-light-on-surface font-body text-label-md hover:bg-light-surface-container-low disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={resolving}
                onClick={() => void handleConfirmResolve()}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  verified
                </span>
                <span>{resolving ? 'Menyimpan...' : 'Ya, Barang Sudah Kembali'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
