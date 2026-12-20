import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppRoute,
  BLUEPRINT_LIMITS,
  ITEM_CATEGORIES,
  ReportCommentItem,
  ReportItem,
  ReportPrivateDetails,
  UserProfile,
} from '../types';
import { formatReadableError } from '../supabase';
import {
  PREVIEW_DISABLED_REASON,
  PREVIEW_REPORT_COMMENTS,
} from '../data/previewConfig';
import {
  deleteReportComment,
  fetchReportComments,
  isChatSchemaMissingError,
  postReportComment,
  subscribeReportComments,
  togglePinReportComment,
} from '../services/chatService';
import { findReportMatches } from '../utils/matching';
import { SPAM_LIMITS, validateNoSpamText } from '../utils/antiSpam';
import { SafeImage } from '../components/SafeImage';
import { DemoTag, ReportStatusTag, ReportTypeTag } from '../components/StatusPill';
import { formatDisplayDate } from './HomeDashboard';

interface ReportDetailsProps {
  report: ReportItem;
  allReports?: ReportItem[];
  user: UserProfile;
  previewMode?: boolean;
  loadPrivateDetails: (reportId: string) => Promise<ReportPrivateDetails | null>;
  onNavigate: (route: AppRoute) => void;
  onOpenReport?: (reportId: string, demoItem?: ReportItem) => void;
  onStartClaim: (report: ReportItem) => void;
  onReportFoundFromLost?: (report: ReportItem) => void;
  onStartDirectChat?: (report: ReportItem) => Promise<void>;
  onResolveReport?: (reportId: string, handoverDate?: string) => Promise<void>;
  onDeleteReport?: (reportId: string) => Promise<void>;
}

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatCommentTime(ms: number): string {
  return new Date(ms).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ReportDetails: React.FC<ReportDetailsProps> = ({
  report,
  allReports = [],
  user,
  previewMode = false,
  loadPrivateDetails,
  onNavigate,
  onOpenReport,
  onStartClaim,
  onReportFoundFromLost: _onReportFoundFromLost,
  onStartDirectChat,
  onResolveReport,
  onDeleteReport,
}) => {
  const [privateDetails, setPrivateDetails] = useState<ReportPrivateDetails | null>(null);
  const [comments, setComments] = useState<ReportCommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [commentsSchemaMissing, setCommentsSchemaMissing] = useState(false);
  const [startingChat, setStartingChat] = useState(false);
  const [directChatError, setDirectChatError] = useState<string | null>(null);
  const [pinningId, setPinningId] = useState<string | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingReport, setDeletingReport] = useState(false);
  const [deleteReportError, setDeleteReportError] = useState<string | null>(null);
  const [showResolveModal, setShowResolveModal] = useState(false);
  const [resolveDate, setResolveDate] = useState<string>(() => getLocalTodayIso());
  const [resolvingReport, setResolvingReport] = useState(false);
  const [resolveReportError, setResolveReportError] = useState<string | null>(null);
  const [isLeavingBack, setIsLeavingBack] = useState(false);
  const backTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (backTimerRef.current) {
        window.clearTimeout(backTimerRef.current);
      }
    };
  }, []);

  const handleAnimatedBack = (target: 'browse' | 'home') => {
    if (isLeavingBack) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      onNavigate(target);
      return;
    }
    setIsLeavingBack(true);
    backTimerRef.current = window.setTimeout(() => {
      onNavigate(target);
    }, 150);
  };

  const potentialMatches = useMemo(
    () => findReportMatches(report, allReports, 4),
    [report, allReports]
  );

  const sortedComments = useMemo(
    () =>
      [...comments].sort((a, b) => {
        if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
          return a.isPinned ? -1 : 1;
        }
        return a.createdAtMs - b.createdAtMs;
      }),
    [comments]
  );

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

  useEffect(() => {
    if (previewMode || report.isDemo) {
      setComments(
        PREVIEW_REPORT_COMMENTS.filter((c) => c.reportId === report.id)
      );
      setLoadingComments(false);
      setCommentError(null);
      setCommentsSchemaMissing(false);
      return;
    }

    let cancelled = false;
    setLoadingComments(true);
    setCommentError(null);

    fetchReportComments(report.id)
      .then((list) => {
        if (cancelled) return;
        setComments(list);
        setCommentsSchemaMissing(false);
      })
      .catch((err) => {
        if (cancelled) return;
        if (isChatSchemaMissingError(err)) {
          setCommentsSchemaMissing(true);
        } else {
          setCommentError(formatReadableError(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingComments(false);
      });

    const unsubscribe = subscribeReportComments(
      report.id,
      (incoming) => {
        setComments((prev) =>
          prev.some((item) => item.id === incoming.id) ? prev : [...prev, incoming]
        );
      },
      (deletedId) => {
        setComments((prev) => prev.filter((item) => item.id !== deletedId));
      },
      (updated) => {
        setComments((prev) =>
          prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
        );
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [report.id, report.isDemo, previewMode]);

  const handleStartDirectChat = async () => {
    if (!onStartDirectChat || previewMode || report.isDemo || startingChat) return;
    setStartingChat(true);
    setDirectChatError(null);
    try {
      await onStartDirectChat(report);
    } catch (err) {
      if (isChatSchemaMissingError(err)) {
        setDirectChatError(
          'Tabel chat belum tersedia. Jalankan migrasi supabase/migrations/0006_chat_and_comments.sql di SQL Editor Supabase.'
        );
      } else {
        setDirectChatError(formatReadableError(err));
      }
    } finally {
      setStartingChat(false);
    }
  };

  const lastCommentSentRef = useRef<number>(0);

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (previewMode || report.isDemo || postingComment || !commentDraft.trim()) return;
    const spamError = validateNoSpamText(commentDraft, 'Komentar');
    if (spamError) {
      setCommentError(spamError);
      return;
    }
    if (Date.now() - lastCommentSentRef.current < SPAM_LIMITS.MIN_COMMENT_INTERVAL_MS) {
      setCommentError('Anda mengirim komentar terlalu cepat. Mohon tunggu sebentar.');
      return;
    }
    setPostingComment(true);
    setCommentError(null);
    try {
      const created = await postReportComment(report.id, commentDraft, user);
      lastCommentSentRef.current = Date.now();
      setComments((prev) =>
        prev.some((item) => item.id === created.id) ? prev : [...prev, created]
      );
      setCommentDraft('');
    } catch (err) {
      if (isChatSchemaMissingError(err)) {
        setCommentsSchemaMissing(true);
      } else {
        setCommentError(formatReadableError(err));
      }
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (previewMode || report.isDemo) return;
    setCommentError(null);
    try {
      await deleteReportComment(commentId);
      setComments((prev) => prev.filter((item) => item.id !== commentId));
    } catch (err) {
      setCommentError(formatReadableError(err));
    }
  };

  const handleTogglePinComment = async (comment: ReportCommentItem) => {
    if (previewMode || report.isDemo || pinningId) return;
    const nextPinned = !comment.isPinned;
    setPinningId(comment.id);
    setCommentError(null);
    try {
      await togglePinReportComment(comment.id, nextPinned);
      setComments((prev) =>
        prev.map((item) =>
          item.id === comment.id ? { ...item, isPinned: nextPinned } : item
        )
      );
    } catch (err) {
      setCommentError(formatReadableError(err));
    } finally {
      setPinningId(null);
    }
  };

  const categoryLabel =
    ITEM_CATEGORIES.find((c) => c.value === report.category)?.label || report.category;

  const isEligibleFoundReport =
    !previewMode &&
    !report.isDemo &&
    report.type === 'Found' &&
    (report.status === 'Active' || report.status === 'Claim Submitted');

  const isOwnReport = report.reporterId === user.uid;
  const canResolveReport =
    !previewMode &&
    !report.isDemo &&
    Boolean(onResolveReport) &&
    (isOwnReport || user.role === 'admin') &&
    report.status !== 'Resolved' &&
    report.status !== 'Rejected';

  const canDeleteReport =
    !previewMode &&
    !report.isDemo &&
    Boolean(onDeleteReport) &&
    (user.role === 'admin' ||
      (isOwnReport && report.status !== 'Resolved' && report.status !== 'Claim Submitted'));

  const handleConfirmResolveReport = async () => {
    if (!onResolveReport || !canResolveReport || resolvingReport) return;
    setResolvingReport(true);
    setResolveReportError(null);
    try {
      await onResolveReport(report.id, resolveDate || getLocalTodayIso());
      setShowResolveModal(false);
    } catch (err) {
      setResolveReportError(formatReadableError(err));
    } finally {
      setResolvingReport(false);
    }
  };

  const handleConfirmDeleteReport = async () => {
    if (!onDeleteReport || !canDeleteReport || deletingReport) return;
    setDeletingReport(true);
    setDeleteReportError(null);
    try {
      await onDeleteReport(report.id);
      setShowDeleteModal(false);
      onNavigate(user.role === 'admin' ? 'admin' : 'my-reports');
    } catch (err) {
      setDeleteReportError(formatReadableError(err));
    } finally {
      setDeletingReport(false);
    }
  };

  const chatButtonLabel =
    report.type === 'Lost' ? 'Chat Pemilik' : 'Chat Pelapor';

  return (
    <main
      className={`flex-1 w-full max-w-5xl mx-auto px-5 sm:px-6 py-7 sm:py-9 flex flex-col gap-7 sm:gap-8 ${
        isLeavingBack ? 'animate-page-exit-back' : 'animate-page-enter-forward'
      }`}
    >
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-2 font-body text-body-sm text-light-on-surface-variant"
      >
        <button
          type="button"
          onClick={() => handleAnimatedBack('browse')}
          aria-label="Kembali ke daftar laporan"
          title="Kembali ke daftar laporan"
          className="group inline-flex items-center justify-center w-9 h-9 rounded-full border border-light-outline-variant/70 bg-light-surface-container-lowest text-light-on-surface hover:text-light-primary hover:border-light-primary/50 hover:bg-light-surface-container-low active:scale-95 transition-all duration-200 shrink-0 mr-1 focus-visible:outline-2 focus-visible:outline-light-primary"
        >
          <span
            className="material-symbols-outlined text-[19px] transition-transform duration-200 ease-out group-hover:-translate-x-0.5"
            aria-hidden="true"
          >
            arrow_back
          </span>
        </button>
        <button
          type="button"
          onClick={() => handleAnimatedBack('home')}
          className="hover:text-light-primary whitespace-nowrap"
        >
          Beranda
        </button>
        <span aria-hidden="true">/</span>
        <button
          type="button"
          onClick={() => handleAnimatedBack('browse')}
          className="hover:text-light-primary whitespace-nowrap"
        >
          Jelajahi Laporan
        </button>
        <span aria-hidden="true">/</span>
        <span className="text-light-on-surface font-semibold truncate max-w-[180px] sm:max-w-md">
          {report.title}
        </span>
      </nav>

      <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 overflow-hidden shadow-[0_12px_36px_-12px_rgba(0,67,105,0.10)] grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-5 bg-light-surface-container-low flex items-center justify-center p-3.5 sm:p-5">
          <SafeImage
            src={report.imageUrl}
            alt={report.title}
            className="w-full h-52 sm:h-72 lg:h-full object-cover rounded-lg"
            fallbackIcon={report.type === 'Lost' ? 'search_off' : 'inventory_2'}
          />
        </div>

        <div className="lg:col-span-7 p-5 sm:p-7 flex flex-col justify-between gap-5">
          <div className="flex flex-col gap-3.5">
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
              <h1 className="font-headline text-[22px] leading-snug sm:text-headline-lg text-light-on-surface">
                {report.title}
              </h1>
              <span className="font-body text-label-md text-light-on-surface-variant">
                Kategori: {categoryLabel}
              </span>
            </div>

            <p className="font-body text-body-sm sm:text-body-md text-light-on-surface-variant text-pretty">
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

          <div className="flex flex-col gap-2.5 pt-3 border-t border-light-outline-variant/40">
            {directChatError && (
              <div
                role="alert"
                className="rounded-md bg-light-error-container/50 border border-light-error/30 px-3.5 py-2.5 font-body text-body-sm text-light-error"
              >
                {directChatError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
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
                  title={PREVIEW_DISABLED_REASON}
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
                !isOwnReport && report.status !== 'Rejected' && report.status !== 'Resolved' ? (
                  <button
                    type="button"
                    disabled={startingChat || !onStartDirectChat}
                    title="Mulai chat langsung dengan pemilik barang"
                    onClick={handleStartDirectChat}
                    className="w-full sm:w-auto sm:flex-1 min-w-[220px] inline-flex items-center justify-center gap-2 px-6 py-3.5 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg leading-snug text-center shadow-sm hover:bg-light-primary-container transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <span className="material-symbols-outlined text-[20px] shrink-0" aria-hidden="true">
                      chat
                    </span>
                    <span>
                      {startingChat ? 'Membuka Chat...' : 'Menemukan Barang Ini? Chat Pemilik'}
                    </span>
                  </button>
                ) : (
                  <div className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-md bg-light-surface-container text-light-on-surface-variant font-body text-label-lg text-center">
                    <span>
                      {report.status === 'Resolved'
                        ? 'Kasus Selesai & Dikembalikan'
                        : report.status === 'Rejected'
                        ? 'Laporan Ditutup'
                        : 'Laporan Kehilangan Anda'}
                    </span>
                  </div>
                )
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

              {!isOwnReport &&
                report.status !== 'Rejected' &&
                (report.type === 'Found' || report.status === 'Resolved') && (
                <button
                  type="button"
                  disabled={previewMode || report.isDemo || startingChat || !onStartDirectChat}
                  title={
                    previewMode || report.isDemo
                      ? PREVIEW_DISABLED_REASON
                      : `Mulai chat privat dengan ${report.type === 'Lost' ? 'pemilik' : 'pelapor'}`
                  }
                  onClick={handleStartDirectChat}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3.5 min-h-[44px] rounded-md border border-light-primary bg-light-surface-container-low text-light-primary font-body text-label-lg hover:bg-sky-tint/40 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    chat
                  </span>
                  <span>{startingChat ? 'Membuka...' : chatButtonLabel}</span>
                </button>
              )}

              {canResolveReport && (
                <button
                  type="button"
                  onClick={() => {
                    setResolveReportError(null);
                    setResolveDate(getLocalTodayIso());
                    setShowResolveModal(true);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-3.5 min-h-[44px] rounded-md bg-light-secondary-container text-light-on-secondary-container font-body text-label-lg hover:opacity-90 transition-colors whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    task_alt
                  </span>
                  <span>Barang Sudah Kembali</span>
                </button>
              )}

              {canDeleteReport && (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteReportError(null);
                    setShowDeleteModal(true);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-3.5 min-h-[44px] rounded-md border border-light-error/45 text-light-error font-body text-label-lg hover:bg-light-error-container/30 transition-colors whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    delete
                  </span>
                  <span>Hapus Laporan</span>
                </button>
              )}

            </div>
          </div>
        </div>
      </article>

      {potentialMatches.length > 0 && (
        <section
          aria-label="Kemungkinan kecocokan otomatis"
          className="rounded-xl bg-light-surface-container-lowest border border-light-primary/30 p-5 sm:p-7 flex flex-col gap-4"
        >
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px] text-light-primary" aria-hidden="true">
                auto_awesome
              </span>
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Kemungkinan Kecocokan ({potentialMatches.length})
              </h2>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Laporan {report.type === 'Lost' ? 'barang ditemukan' : 'barang hilang'} yang mirip berdasarkan kategori, lokasi, tanggal, dan kata kunci.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {potentialMatches.map((match) => (
              <article
                key={match.report.id}
                className="rounded-lg bg-light-surface-container-low/70 border border-light-outline-variant/60 p-3.5 flex items-start gap-3 hover:border-light-primary/50 transition-colors"
              >
                <SafeImage
                  src={match.report.imageUrl}
                  alt={match.report.title}
                  className="w-16 h-16 rounded-md object-cover shrink-0"
                  fallbackIcon={match.report.type === 'Lost' ? 'search_off' : 'inventory_2'}
                />
                <div className="min-w-0 flex-1 flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <ReportTypeTag type={match.report.type} />
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-mono text-[11px] font-bold">
                      {match.score}% cocok
                    </span>
                  </div>
                  <h3 className="font-headline text-label-lg text-light-on-surface truncate">
                    {match.report.title}
                  </h3>
                  <span className="font-body text-[12px] text-light-on-surface-variant truncate">
                    {match.report.location} · {formatDisplayDate(match.report.incidentDate)}
                  </span>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-body text-[11px] text-light-primary truncate">
                      {match.reasons.join(' · ')}
                    </span>
                    {onOpenReport && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenReport(match.report.id, match.report.isDemo ? match.report : undefined)
                        }
                        className="font-body text-[12px] font-semibold text-light-primary hover:underline whitespace-nowrap shrink-0"
                      >
                        Buka →
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section
        aria-label="Komentar laporan"
        className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 sm:p-8 flex flex-col gap-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Komentar ({comments.length})
              </h2>
              {(previewMode || report.isDemo) && <DemoTag />}
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Tanyakan info tambahan atau bagikan petunjuk seputar lokasi barang. Jangan mencantumkan data pribadi sensitif.
            </p>
          </div>
        </div>

        {commentsSchemaMissing && !previewMode && !report.isDemo && (
          <div
            role="alert"
            className="rounded-lg bg-light-error-container/40 border border-light-error/30 px-4 py-3 font-body text-body-sm text-light-on-error-container"
          >
            Fitur komentar belum diaktifkan di Supabase. Jalankan file migrasi{' '}
            <span className="font-mono text-mono-sm">
              supabase/migrations/0006_chat_and_comments.sql
            </span>{' '}
            di SQL Editor Supabase Anda.
          </div>
        )}

        <form onSubmit={handlePostComment} className="flex flex-col gap-2.5">
          <textarea
            rows={2}
            maxLength={BLUEPRINT_LIMITS.MAX_COMMENT_LENGTH}
            value={commentDraft}
            disabled={previewMode || report.isDemo || postingComment || commentsSchemaMissing}
            onChange={(e) => setCommentDraft(e.target.value)}
            placeholder={
              previewMode || report.isDemo
                ? 'Menulis komentar dinonaktifkan dalam mode pratinjau / data demo.'
                : 'Tulis komentar atau petunjuk mengenai barang ini...'
            }
            aria-label="Tulis komentar laporan"
            className="w-full rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-4 py-3 font-body text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
              {commentDraft.length}/{BLUEPRINT_LIMITS.MAX_COMMENT_LENGTH}
            </span>
            <button
              type="submit"
              disabled={
                previewMode ||
                report.isDemo ||
                postingComment ||
                commentsSchemaMissing ||
                !commentDraft.trim()
              }
              title={previewMode || report.isDemo ? PREVIEW_DISABLED_REASON : 'Kirim komentar'}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                send
              </span>
              <span>{postingComment ? 'Mengirim...' : 'Kirim Komentar'}</span>
            </button>
          </div>
        </form>

        {commentError && (
          <div
            role="alert"
            className="rounded-md bg-light-error-container/50 border border-light-error/30 px-3.5 py-2.5 font-body text-body-sm text-light-error"
          >
            {commentError}
          </div>
        )}

        <div className="flex flex-col gap-3 pt-2 border-t border-light-outline-variant/40">
          {loadingComments ? (
            <p className="font-body text-body-sm text-light-on-surface-variant py-4 text-center">
              Memuat komentar...
            </p>
          ) : comments.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant py-4 text-center">
              Belum ada komentar pada laporan ini.
            </p>
          ) : (
            sortedComments.map((cmt) => {
              const initial = (cmt.authorName || 'M').charAt(0).toUpperCase();
              const canDelete =
                !previewMode &&
                !report.isDemo &&
                (cmt.authorId === user.uid || user.role === 'admin');
              const canPin =
                !previewMode &&
                !report.isDemo &&
                (report.reporterId === user.uid || user.role === 'admin');
              return (
                <article
                  key={cmt.id}
                  className={`animate-msg-pop rounded-lg p-4 flex items-start gap-3 border ${
                    cmt.isPinned
                      ? 'bg-sky-tint/30 border-light-primary/40'
                      : 'bg-light-surface-container-low/70 border-light-outline-variant/50'
                  }`}
                >
                  <div className="w-8 h-8 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center font-headline text-label-sm shrink-0">
                    {initial}
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-body text-label-md text-light-on-surface">
                          {cmt.authorName}
                        </span>
                        {cmt.isReporter && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-sky-tint text-light-primary font-body text-[11px] font-semibold">
                            {report.type === 'Lost' ? 'Pemilik' : 'Pelapor'}
                          </span>
                        )}
                        {cmt.isPinned && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-primary text-light-on-primary font-body text-[11px] font-semibold">
                            <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                              push_pin
                            </span>
                            Disematkan
                          </span>
                        )}
                        <span className="font-body text-[12px] text-light-on-surface-variant tabular-nums">
                          {formatCommentTime(cmt.createdAtMs)}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        {canPin && (
                          <button
                            type="button"
                            disabled={pinningId === cmt.id}
                            onClick={() => void handleTogglePinComment(cmt)}
                            className="inline-flex items-center gap-1 font-body text-[12px] text-light-primary hover:underline disabled:opacity-50"
                          >
                            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                              push_pin
                            </span>
                            <span>{cmt.isPinned ? 'Lepas' : 'Sematkan'}</span>
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeleteComment(cmt.id)}
                            className="font-body text-[12px] text-light-on-surface-variant hover:text-light-error"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface whitespace-pre-wrap break-words">
                      {cmt.body}
                    </p>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>

      {showDeleteModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-details-delete-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingReport) setShowDeleteModal(false);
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
                  id="report-details-delete-title"
                  className="font-headline text-headline-sm text-light-on-surface"
                >
                  Hapus Laporan Permanen?
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                  Anda yakin ingin menghapus{' '}
                  <span className="font-semibold text-light-on-surface">
                    {report.title} (#{report.caseCode})
                  </span>
                  ?
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-2 rounded-md bg-light-surface-container-low border border-light-outline-variant/50 p-3">
                  {user.role === 'admin'
                    ? 'Menghapus laporan juga akan menghapus detail privat, foto, komentar, dan klaim terkait secara permanen.'
                    : 'Laporan, foto, dan seluruh komentar akan dihapus permanen. Gunakan ini jika tidak jadi melapor atau salah memasukkan barang.'}
                </p>
              </div>
            </div>

            {deleteReportError && (
              <div
                role="alert"
                className="p-3 rounded-md bg-light-error-container/50 text-light-error font-body text-body-sm"
              >
                {deleteReportError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-light-outline-variant/40">
              <button
                type="button"
                disabled={deletingReport}
                onClick={() => {
                  setDeleteReportError(null);
                  setShowDeleteModal(false);
                }}
                className="px-4 py-2 min-h-[40px] rounded-md border border-light-outline-variant text-light-on-surface font-body text-label-md hover:bg-light-surface-container-low disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingReport}
                onClick={() => void handleConfirmDeleteReport()}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-md bg-light-error text-light-on-error font-body text-label-md hover:opacity-90 disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  delete
                </span>
                <span>{deletingReport ? 'Menghapus...' : 'Ya, Hapus'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {showResolveModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-details-resolve-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !resolvingReport) setShowResolveModal(false);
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
                  id="report-details-resolve-title"
                  className="font-headline text-headline-sm text-light-on-surface"
                >
                  Selesaikan Kasus?
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                  Tandai{' '}
                  <span className="font-semibold text-light-on-surface">
                    {report.title} (#{report.caseCode})
                  </span>{' '}
                  sebagai selesai karena barang sudah kembali atau diserahkan ke pemiliknya.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="report-details-resolve-date"
                className="font-body text-label-sm text-light-on-surface"
              >
                Tanggal barang kembali / serah terima
              </label>
              <input
                id="report-details-resolve-date"
                type="date"
                value={resolveDate}
                disabled={resolvingReport}
                onChange={(e) => setResolveDate(e.target.value)}
                className="rounded-md border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface"
              />
            </div>

            {resolveReportError && (
              <div
                role="alert"
                className="p-3 rounded-md bg-light-error-container/50 text-light-error font-body text-body-sm"
              >
                {resolveReportError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-light-outline-variant/40">
              <button
                type="button"
                disabled={resolvingReport}
                onClick={() => {
                  setResolveReportError(null);
                  setShowResolveModal(false);
                }}
                className="px-4 py-2 min-h-[40px] rounded-md border border-light-outline-variant text-light-on-surface font-body text-label-md hover:bg-light-surface-container-low disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={resolvingReport}
                onClick={() => void handleConfirmResolveReport()}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  verified
                </span>
                <span>{resolvingReport ? 'Menyimpan...' : 'Ya, Barang Sudah Kembali'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
