import React, { useRef, useState } from 'react';
import { formatReadableError } from '../supabase';
import {
  AppRoute,
  BLUEPRINT_LIMITS,
  ClaimItem,
  REPORT_TYPE_LABELS,
  ReportItem,
} from '../types';
import { SafeImage } from '../components/SafeImage';
import { formatDisplayDate } from './HomeDashboard';
import {
  SPAM_LIMITS,
  checkClientRateLimit,
  formatRetryWait,
  isTooFastSubmission,
  recordClientRateLimitEvent,
  validateNoSpamText,
} from '../utils/antiSpam';

interface SubmitClaimProps {
  report: ReportItem;
  submitting: boolean;
  onNavigate: (route: AppRoute) => void;
  onCancel: () => void;
  onSubmitClaim: (
    report: ReportItem,
    evidence: string,
    lastSeenContext: string
  ) => Promise<ClaimItem>;
}

export const SubmitClaim: React.FC<SubmitClaimProps> = ({
  report,
  submitting,
  onNavigate,
  onCancel,
  onSubmitClaim,
}) => {
  const [evidence, setEvidence] = useState('');
  const [lastSeenContext, setLastSeenContext] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdClaim, setCreatedClaim] = useState<ClaimItem | null>(null);
  const [websiteHoneypot, setWebsiteHoneypot] = useState('');
  const formOpenedAtRef = useRef<number>(Date.now());

  const eligible =
    !report.isDemo &&
    report.type === 'Found' &&
    (report.status === 'Active' || report.status === 'Claim Submitted');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eligible) {
      setErrorMsg('Hanya laporan barang ditemukan yang aktif yang dapat diajukan klaim kepemilikan.');
      return;
    }
    if (evidence.trim().length < 5) {
      setErrorMsg(
        'Jelaskan setidaknya satu detail ciri khusus yang membuktikan kepemilikan (minimal 5 karakter).'
      );
      return;
    }
    if (!acknowledged) {
      setErrorMsg(
        'Harap konfirmasi bahwa pengajuan klaim tidak menjamin pengembalian dan memerlukan persetujuan administrator.'
      );
      return;
    }
    if (websiteHoneypot.trim() !== '') {
      setErrorMsg('Pengajuan klaim ditolak oleh perlindungan anti-bot.');
      return;
    }
    if (isTooFastSubmission(formOpenedAtRef.current, SPAM_LIMITS.MIN_CLAIM_FILL_MS)) {
      setErrorMsg('Pengajuan terlalu cepat. Mohon periksa kembali bukti kepemilikan Anda.');
      return;
    }
    const spamError =
      validateNoSpamText(evidence, 'Detail bukti kepemilikan') ||
      validateNoSpamText(lastSeenContext, 'Keterangan lokasi terakhir');
    if (spamError) {
      setErrorMsg(spamError);
      return;
    }
    const rateCheck = checkClientRateLimit(
      'claim_submit',
      SPAM_LIMITS.MAX_CLAIMS_PER_WINDOW,
      SPAM_LIMITS.CLAIM_WINDOW_MS
    );
    if (!rateCheck.allowed) {
      setErrorMsg(
        `Terlalu banyak pengajuan klaim dalam waktu singkat. Mohon tunggu ${formatRetryWait(rateCheck.retryAfterSec)}.`
      );
      return;
    }
    setErrorMsg(null);
    try {
      const claim = await onSubmitClaim(report, evidence.trim(), lastSeenContext.trim());
      recordClientRateLimitEvent('claim_submit', SPAM_LIMITS.CLAIM_WINDOW_MS);
      setCreatedClaim(claim);
    } catch (err) {
      setErrorMsg(formatReadableError(err));
    }
  };

  return (
    <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6">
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
        <button
          type="button"
          onClick={onCancel}
          className="hover:text-light-primary"
        >
          {report.title}
        </button>
        <span aria-hidden="true">/</span>
        <span className="text-light-on-surface font-semibold">Ajukan Klaim</span>
      </nav>

      <header className="flex flex-col gap-1">
        <h1 className="font-headline text-display-lg-mobile lg:text-headline-lg text-light-on-surface">
          Ajukan Klaim
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant">
          Berikan detail kepemilikan pribadi agar administrator resmi dapat memverifikasi bahwa barang ini milik Anda.
        </p>
      </header>

      <section className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/60 p-4 flex items-center gap-4">
        <SafeImage
          src={report.imageUrl}
          alt={report.title}
          className="w-16 h-16 rounded-lg object-cover shrink-0"
          fallbackIcon="inventory_2"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              {report.title}
            </h2>
            <span className="font-mono text-mono-sm text-light-on-surface-variant">
              Kasus #{report.caseCode}
            </span>
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {report.location} · {REPORT_TYPE_LABELS[report.type]} {formatDisplayDate(report.incidentDate)}
          </p>
        </div>
      </section>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 sm:p-8 shadow-[0_8px_24px_-12px_rgba(0,67,105,0.08)] flex flex-col gap-6"
      >
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-3 p-3.5 rounded-md bg-light-error-container/50 border border-light-error/30 text-light-on-error-container"
          >
            <span
              className="material-symbols-outlined text-[20px] text-light-error shrink-0 mt-0.5"
              aria-hidden="true"
            >
              error_outline
            </span>
            <span className="font-body text-body-sm">{errorMsg}</span>
          </div>
        )}

        {createdClaim ? (
          <div className="py-6 text-center flex flex-col items-center gap-4">
            <div
              className="w-14 h-14 rounded-full bg-light-secondary-container text-light-primary flex items-center justify-center"
              aria-hidden="true"
            >
              <span className="material-symbols-outlined text-[28px]">mark_email_read</span>
            </div>
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Klaim dikirim untuk ditinjau
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant max-w-md">
              Klaim <span className="font-mono text-mono-sm text-light-on-surface">#{createdClaim.claimCode}</span> kini berstatus{' '}
              <span className="font-semibold text-light-on-surface">Menunggu Tinjauan</span>. Pengajuan klaim tidak menjamin barang akan dikembalikan sebelum administrator resmi memverifikasi bukti dan menyetujui serah terima.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('my-claims')}
                className="px-6 py-3 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container transition-colors"
              >
                Lihat Klaim Saya
              </button>
              <button
                type="button"
                onClick={() => onNavigate('browse')}
                className="px-5 py-3 min-h-[44px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-lg hover:bg-light-surface-container-low transition-colors"
              >
                Kembali ke Daftar
              </button>
            </div>
          </div>
        ) : !eligible ? (
          <div className="py-6 text-center flex flex-col items-center gap-3">
            <p className="font-body text-body-md text-light-on-surface-variant max-w-md">
              Laporan ini saat ini tidak memenuhi syarat untuk klaim kepemilikan. Klaim hanya dapat diajukan pada laporan barang ditemukan yang aktif.
            </p>
            <button
              type="button"
              onClick={onCancel}
              className="px-5 py-2.5 rounded-md border border-light-outline-variant text-light-primary font-body text-label-md hover:bg-light-surface-container-low"
            >
              Kembali ke Laporan
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-3 p-3.5 rounded-md bg-light-surface-container-low border border-light-primary/30 text-light-on-surface-variant">
              <span
                className="material-symbols-outlined text-[20px] text-light-primary shrink-0 mt-0.5"
                aria-hidden="true"
              >
                lock
              </span>
              <div className="font-body text-body-sm">
                <span className="font-semibold text-light-on-surface">Bukti pribadi:</span> Deskripsi klaim Anda disimpan di tabel terbatas yang hanya dapat dilihat oleh Anda dan administrator UNG Find resmi. Mengajukan klaim tidak menjamin pengembalian barang.
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="claim-evidence"
                className="font-body text-label-md text-light-on-surface"
              >
                Detail ciri khusus kepemilikan *
              </label>
              <textarea
                id="claim-evidence"
                rows={4}
                maxLength={BLUEPRINT_LIMITS.MAX_EVIDENCE_LENGTH}
                value={evidence}
                onChange={(e) => setEvidence(e.target.value)}
                placeholder="Jelaskan isi di dalamnya, stiker unik, gantungan kunci, nomor seri, goresan, atau inisial yang hanya diketahui pemilik..."
                className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="claim-when"
                className="font-body text-label-md text-light-on-surface"
              >
                Di mana dan kapan terakhir kali Anda membawanya?
              </label>
              <input
                id="claim-when"
                type="text"
                maxLength={BLUEPRINT_LIMITS.MAX_LAST_SEEN_LENGTH}
                value={lastSeenContext}
                onChange={(e) => setLastSeenContext(e.target.value)}
                placeholder="mis. Meja belajar Perpustakaan Pusat lantai 2, 15 Des sekitar 10.30"
                className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5 min-h-[44px]"
              />
            </div>

            <div className="flex items-start gap-3 pt-1">
              <input
                id="claim-ack"
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
                className="mt-1 w-4 h-4 rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
              />
              <label
                htmlFor="claim-ack"
                className="font-body text-body-sm text-light-on-surface-variant"
              >
                Saya memahami bahwa pengajuan klaim tidak menjamin barang akan dikembalikan, dan setiap klaim harus diverifikasi serta disetujui oleh administrator resmi sebelum serah terima.
              </label>
            </div>

            <div aria-hidden="true" className="hidden">
              <label htmlFor="claim-website-field">Website</label>
              <input
                id="claim-website-field"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={websiteHoneypot}
                onChange={(e) => setWebsiteHoneypot(e.target.value)}
              />
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2 border-t border-light-outline-variant/40">
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center justify-center px-5 py-3 min-h-[44px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-lg hover:bg-light-surface-container-low transition-colors"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center px-6 py-3 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container transition-colors disabled:opacity-60"
              >
                {submitting ? 'Mengirim Klaim...' : 'Kirim Klaim'}
              </button>
            </div>
          </div>
        )}
      </form>
    </main>
  );
};
