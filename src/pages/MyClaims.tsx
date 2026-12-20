import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { formatReadableError } from '../supabase';
import { AppRoute, BLUEPRINT_LIMITS, ClaimItem } from '../types';
import { ClaimStatusTag } from '../components/StatusPill';

interface MyClaimsProps {
  claims: ClaimItem[];
  loading: boolean;
  error?: string | null;
  previewMode?: boolean;
  onRetry?: () => void;
  onNavigate: (route: AppRoute) => void;
  onOpenReport: (reportId: string) => void;
  onResubmitEvidence: (
    claimId: string,
    evidence: string,
    lastSeenContext: string
  ) => Promise<void>;
}

function formatMs(ms: number): string {
  return new Date(ms).toLocaleDateString('id-ID', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const MyClaims: React.FC<MyClaimsProps> = ({
  claims,
  loading,
  error,
  previewMode = false,
  onRetry,
  onNavigate,
  onOpenReport,
  onResubmitEvidence,
}) => {
  const [editingClaimId, setEditingClaimId] = useState<string | null>(null);
  const [additionalEvidence, setAdditionalEvidence] = useState('');
  const [additionalContext, setAdditionalContext] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [resubmitError, setResubmitError] = useState<string | null>(null);
  const [copiedClaimId, setCopiedClaimId] = useState<string | null>(null);

  const handleCopyPickupCode = async (claimId: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedClaimId(claimId);
      window.setTimeout(() => {
        setCopiedClaimId((curr) => (curr === claimId ? null : curr));
      }, 2200);
    } catch {
      // Fallback if clipboard blocked
    }
  };

  const handleSaveAdditional = async (claim: ClaimItem) => {
    if (additionalEvidence.trim().length < 5) {
      setResubmitError('Berikan setidaknya 5 karakter bukti kepemilikan.');
      return;
    }
    setSavingId(claim.id);
    setResubmitError(null);
    try {
      await onResubmitEvidence(
        claim.id,
        additionalEvidence.trim(),
        additionalContext.trim() || claim.lastSeenContext || ''
      );
      setEditingClaimId(null);
      setAdditionalEvidence('');
      setAdditionalContext('');
    } catch (err) {
      setResubmitError(formatReadableError(err));
    } finally {
      setSavingId(null);
    }
  };

  return (
    <main className="flex-1 w-full max-w-5xl mx-auto px-5 sm:px-6 py-7 sm:py-10 flex flex-col gap-7 sm:gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-[24px] leading-tight sm:text-headline-lg text-light-on-surface">
            Klaim Saya
          </h1>
          <p className="font-body text-body-sm sm:text-body-md text-light-on-surface-variant mt-1">
            Pantau klaim kepemilikan pribadi Anda. Setiap klaim harus ditinjau dan disetujui administrator resmi sebelum serah terima dijadwalkan.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('browse')}
          className="px-4 py-2 min-h-[40px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-md hover:bg-light-surface-container-low whitespace-nowrap"
        >
          Jelajahi Barang Temuan
        </button>
      </div>

      {loading ? (
        <section className="flex flex-col gap-4" aria-label="Memuat klaim">
          {[1, 2].map((slot) => (
            <div
              key={slot}
              className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 animate-pulse flex flex-col gap-3"
            >
              <div className="h-4 w-44 rounded bg-light-surface-container-high" />
              <div className="h-5 w-64 rounded bg-light-surface-container-high" />
              <div className="h-4 w-full rounded bg-light-surface-container" />
            </div>
          ))}
        </section>
      ) : error && claims.length === 0 ? (
        <section
          role="alert"
          className="rounded-xl bg-light-error-container/40 border border-light-error/30 p-8 text-center flex flex-col items-center gap-4"
        >
          <span className="material-symbols-outlined text-[28px] text-light-error" aria-hidden="true">
            error_outline
          </span>
          <div className="flex flex-col gap-1 max-w-md">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Gagal memuat klaim Anda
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
      ) : claims.length === 0 ? (
        <section className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-8 text-center flex flex-col items-center gap-4">
          <div
            className="w-12 h-12 rounded-full bg-light-surface-container-low text-light-primary flex items-center justify-center"
            aria-hidden="true"
          >
            <span className="material-symbols-outlined text-[24px]">fact_check</span>
          </div>
          <div className="flex flex-col gap-1 max-w-md">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Belum ada klaim yang diajukan
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Jika Anda mengenali barang di halaman Jelajahi Laporan, buka laporan barang ditemukan tersebut lalu pilih “Ajukan Klaim”. Klaim harus ditinjau dan disetujui sebelum serah terima.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('browse')}
            className="px-5 py-2.5 min-h-[40px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container transition-colors"
          >
            Jelajahi Barang Temuan
          </button>
        </section>
      ) : (
        <section className="flex flex-col gap-4">
          {claims.map((claim) => (
            <article
              key={claim.id}
              className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 flex flex-col gap-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-mono-sm text-light-on-surface-variant">
                    Klaim #{claim.claimCode}
                  </span>
                  <ClaimStatusTag status={claim.status} />
                </div>
                <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {claim.status === 'Completed' && claim.handoverDate
                    ? `Diserahkan ${claim.handoverDate}`
                    : `Diajukan ${formatMs(claim.createdAtMs)}`}
                </span>
              </div>

              <h2 className="font-headline text-headline-sm text-light-on-surface">
                {claim.reportTitle}
              </h2>

              <p className="font-body text-body-sm text-light-on-surface-variant">
                {claim.adminNote
                  ? claim.adminNote
                  : claim.status === 'Pending Review'
                  ? 'Administrator sedang meninjau deskripsi kepemilikan pribadi Anda. Serah terima dilakukan hanya setelah verifikasi dan persetujuan.'
                  : claim.status === 'More Information Needed'
                  ? 'Petugas meminta detail tambahan sebelum menyetujui serah terima.'
                  : claim.status === 'Approved'
                  ? 'Klaim kepemilikan Anda telah disetujui. Bawa kartu identitas UNG Anda untuk koordinasi serah terima.'
                  : claim.status === 'Rejected'
                  ? 'Detail yang diajukan tidak cocok dengan catatan verifikasi pribadi yang tersimpan.'
                  : 'Telah diverifikasi petugas dan diserahterimakan.'}
              </p>

              <div className="rounded-md bg-light-surface-container-low border border-light-outline-variant/50 p-3 font-body text-body-sm text-light-on-surface-variant">
                <span className="font-semibold text-light-on-surface">
                  Bukti pribadi Anda:
                </span>{' '}
                {claim.evidence}
              </div>

              {claim.status === 'Approved' && claim.pickupCode && (
                <div className="rounded-xl bg-sky-tint/30 border border-light-primary/35 p-4 flex flex-col sm:flex-row items-center gap-4">
                  <div className="p-2.5 rounded-lg bg-white border border-light-outline-variant/60 shrink-0 shadow-sm">
                    <QRCodeSVG
                      value={claim.pickupCode}
                      size={112}
                      level="M"
                      includeMargin={false}
                    />
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col items-center sm:items-start gap-2 text-center sm:text-left">
                    <span className="inline-flex items-center gap-1.5 font-body text-label-sm text-light-primary">
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        qr_code_2
                      </span>
                      Kartu Pengambilan Barang (Pickup Pass)
                    </span>
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                      <span className="font-mono text-headline-sm font-bold tracking-wider text-light-on-surface bg-light-surface-container-lowest border border-light-outline-variant px-3 py-1 rounded-md">
                        {claim.pickupCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyPickupCode(claim.id, claim.pickupCode!)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-body text-label-sm hover:bg-light-surface-container-low"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          {copiedClaimId === claim.id ? 'check' : 'content_copy'}
                        </span>
                        <span>{copiedClaimId === claim.id ? 'Tersalin' : 'Salin Kode'}</span>
                      </button>
                    </div>
                    <p className="font-body text-[13px] text-light-on-surface-variant">
                      Tunjukkan kode QR atau kode ambil ini beserta kartu identitas UNG Anda kepada administrator saat serah terima barang.
                    </p>
                  </div>
                </div>
              )}

              {claim.status === 'More Information Needed' && (
                <div className="pt-2">
                  {editingClaimId === claim.id ? (
                    <div className="rounded-lg bg-light-surface-container-low border border-light-outline-variant/60 p-4 flex flex-col gap-3">
                      {resubmitError && (
                        <div role="alert" className="font-body text-body-sm text-light-error">
                          {resubmitError}
                        </div>
                      )}
                      <label
                        htmlFor={`extra-ev-${claim.id}`}
                        className="font-body text-label-md text-light-on-surface"
                      >
                        Berikan pembaruan detail kepemilikan
                      </label>
                      <textarea
                        id={`extra-ev-${claim.id}`}
                        rows={3}
                        maxLength={BLUEPRINT_LIMITS.MAX_EVIDENCE_LENGTH}
                        value={additionalEvidence}
                        onChange={(e) => setAdditionalEvidence(e.target.value)}
                        className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2"
                        placeholder="Tambahkan nomor seri, ukiran, atau detail khusus yang diminta..."
                      />
                      <label
                        htmlFor={`extra-ctx-${claim.id}`}
                        className="font-body text-label-sm text-light-on-surface"
                      >
                        Konteks terakhir terlihat (opsional)
                      </label>
                      <input
                        id={`extra-ctx-${claim.id}`}
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.MAX_LAST_SEEN_LENGTH}
                        value={additionalContext}
                        onChange={(e) => setAdditionalContext(e.target.value)}
                        className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2"
                      />
                      <div className="flex items-center gap-2 justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingClaimId(null);
                            setAdditionalEvidence('');
                            setResubmitError(null);
                          }}
                          className="px-3.5 py-2 rounded-md border border-light-outline-variant text-light-primary font-body text-label-sm"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={previewMode || savingId === claim.id}
                          onClick={() => handleSaveAdditional(claim)}
                          className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary font-body text-label-sm disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          {savingId === claim.id ? 'Mengirim...' : 'Kirim Pembaruan Bukti'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={previewMode}
                      title={
                        previewMode
                          ? 'Dinonaktifkan dalam mode pratinjau (hanya lihat).'
                          : undefined
                      }
                      onClick={() => {
                        setEditingClaimId(claim.id);
                        setAdditionalEvidence(claim.evidence);
                        setAdditionalContext(claim.lastSeenContext || '');
                        setResubmitError(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-md bg-light-primary text-light-on-primary font-body text-label-sm hover:bg-light-primary-container disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <span>Berikan Detail Tambahan</span>
                    </button>
                  )}
                </div>
              )}

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => onOpenReport(claim.reportId)}
                  className="font-body text-label-md text-light-primary hover:underline"
                >
                  Lihat laporan barang →
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
};
