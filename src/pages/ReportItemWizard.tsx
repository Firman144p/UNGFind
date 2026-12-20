import React, { useMemo, useRef, useState } from 'react';
import {
  formatReadableError,
  isStorageConfigured,
  StorageUploadError,
  uploadReportPhoto,
} from '../supabase';
import {
  AppRoute,
  BLUEPRINT_LIMITS,
  CAMPUS_AREAS,
  CAMPUS_AREA_META,
  CampusArea,
  ITEM_CATEGORIES,
  ItemCategory,
  REPORT_TYPE_LABELS,
  ReportItem,
  ReportType,
  UserProfile,
  getCategoryLabel,
} from '../types';
import { CreateReportInput, generateSafeId } from '../services/supabaseService';
import {
  SPAM_LIMITS,
  checkClientRateLimit,
  formatRetryWait,
  isTooFastSubmission,
  recordClientRateLimitEvent,
  validateNoSpamText,
} from '../utils/antiSpam';

function getLocalDateIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLocalTimeValue(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function parsePrefillCampusAndLocation(source: ReportItem): {
  campusArea: string;
  locationDetail: string;
} {
  const matchedArea = CAMPUS_AREAS.find(
    (area) =>
      area === source.campusArea ||
      source.location.startsWith(`${area} — `) ||
      source.location === area
  );
  const resolvedArea = matchedArea || CAMPUS_AREAS[0];
  let detail = (source.location || '').trim();
  const prefix = `${resolvedArea} — `;
  if (detail.startsWith(prefix)) {
    detail = detail.slice(prefix.length).trim();
  } else if (detail === resolvedArea) {
    detail = '';
  }
  return {
    campusArea: resolvedArea,
    locationDetail: detail,
  };
}

interface ReportItemWizardProps {
  mode: ReportType;
  user: UserProfile;
  submitting: boolean;
  prefillFromReport?: ReportItem | null;
  onClearPrefill?: () => void;
  onNavigate: (route: AppRoute) => void;
  onSubmitReport: (input: CreateReportInput) => Promise<ReportItem>;
}

export const ReportItemWizard: React.FC<ReportItemWizardProps> = ({
  mode,
  user,
  submitting,
  prefillFromReport = null,
  onClearPrefill,
  onNavigate,
  onSubmitReport,
}) => {
  const activePrefill = mode === 'Found' ? prefillFromReport : null;
  const parsedPrefillLoc = useMemo(
    () => (activePrefill ? parsePrefillCampusAndLocation(activePrefill) : null),
    [activePrefill]
  );

  const [reportType, setReportType] = useState<ReportType>(mode);
  const isFound = reportType === 'Found';

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [createdReport, setCreatedReport] = useState<ReportItem | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [websiteHoneypot, setWebsiteHoneypot] = useState('');
  const formOpenedAtRef = useRef<number>(Date.now());

  const [title, setTitle] = useState(() => activePrefill?.title || '');
  const [category, setCategory] = useState<ItemCategory | ''>(
    () => activePrefill?.category || ''
  );
  const [description, setDescription] = useState(() => activePrefill?.description || '');
  const [privateNotes, setPrivateNotes] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);

  const [campusArea, setCampusArea] = useState<string>(
    () => parsedPrefillLoc?.campusArea || CAMPUS_AREAS[0]
  );
  const [locationDetail, setLocationDetail] = useState(
    () => parsedPrefillLoc?.locationDetail || ''
  );
  const todayIso = useMemo(() => getLocalDateIso(), []);
  const [incidentDate, setIncidentDate] = useState(todayIso);
  const [incidentTime, setIncidentTime] = useState(() =>
    activePrefill ? getLocalTimeValue() : isFound ? '11:15' : '14:30'
  );

  const handleResetPrefill = () => {
    setTitle('');
    setCategory('');
    setDescription('');
    setPrivateNotes('');
    setCampusArea(CAMPUS_AREAS[0]);
    setLocationDetail('');
    setIncidentDate(todayIso);
    setIncidentTime(isFound ? '11:15' : '14:30');
    setValidationError(null);
    onClearPrefill?.();
  };

  const clearPhoto = () => {
    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
    }
    setPhotoFile(null);
    setPhotoPreviewUrl(null);
    setStorageWarning(null);
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStorageWarning(null);
    setValidationError(null);

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setValidationError('Pilih file gambar yang valid (JPG, PNG, atau WebP).');
      return;
    }

    if (file.size > BLUEPRINT_LIMITS.MAX_SOURCE_PHOTO_BYTES) {
      e.target.value = '';
      setValidationError('Foto yang dipilih lebih dari 5 MB. Pilih JPG, PNG, atau WebP yang lebih kecil.');
      return;
    }

    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
    }
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
  };

  const handleNextStep1 = () => {
    if (title.trim().length < 2) {
      setValidationError('Masukkan nama barang (minimal 2 karakter).');
      return;
    }
    const titleSpamError = validateNoSpamText(title, 'Nama barang');
    if (titleSpamError) {
      setValidationError(titleSpamError);
      return;
    }
    if (!category) {
      setValidationError('Pilih kategori barang.');
      return;
    }
    if (description.trim().length < 5) {
      setValidationError('Masukkan deskripsi publik (minimal 5 karakter).');
      return;
    }
    const descSpamError = validateNoSpamText(description, 'Deskripsi publik');
    if (descSpamError) {
      setValidationError(descSpamError);
      return;
    }
    if (isFound && privateNotes.trim().length < 5) {
      setValidationError(
        'Untuk barang temuan, masukkan detail verifikasi pribadi (minimal 5 karakter) agar petugas dapat memastikan kepemilikan.'
      );
      return;
    }
    const notesSpamError = validateNoSpamText(privateNotes, 'Detail verifikasi pribadi');
    if (notesSpamError) {
      setValidationError(notesSpamError);
      return;
    }
    setValidationError(null);
    setStep(2);
  };

  const handleNextStep2 = () => {
    if (!campusArea) {
      setValidationError('Pilih gedung atau area kampus.');
      return;
    }
    if (locationDetail.trim().length < 2) {
      setValidationError('Masukkan lokasi spesifik tempat barang hilang atau ditemukan.');
      return;
    }
    const locSpamError = validateNoSpamText(locationDetail, 'Lokasi');
    if (locSpamError) {
      setValidationError(locSpamError);
      return;
    }
    if (!incidentDate) {
      setValidationError('Pilih tanggal kejadian.');
      return;
    }
    setValidationError(null);
    setStep(3);
  };

  const fullLocation = locationDetail.includes(campusArea)
    ? locationDetail.trim()
    : `${campusArea} — ${locationDetail.trim()}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!category) return;
    setValidationError(null);
    setStorageWarning(null);

    if (websiteHoneypot.trim() !== '') {
      setValidationError('Pengiriman laporan ditolak oleh perlindungan anti-bot.');
      return;
    }

    if (isTooFastSubmission(formOpenedAtRef.current, SPAM_LIMITS.MIN_REPORT_FILL_MS)) {
      setValidationError(
        'Pengiriman terlalu cepat. Mohon periksa kembali detail laporan Anda sebelum mengirim.'
      );
      return;
    }

    const rateCheck = checkClientRateLimit(
      'report_submit',
      SPAM_LIMITS.MAX_REPORTS_PER_WINDOW,
      SPAM_LIMITS.REPORT_WINDOW_MS
    );
    if (!rateCheck.allowed) {
      setValidationError(
        `Terlalu banyak laporan dalam waktu singkat. Mohon tunggu ${formatRetryWait(rateCheck.retryAfterSec)} sebelum mengirim laporan baru.`
      );
      return;
    }

    const spamError =
      validateNoSpamText(title, 'Nama barang') ||
      validateNoSpamText(description, 'Deskripsi publik') ||
      validateNoSpamText(locationDetail, 'Lokasi') ||
      validateNoSpamText(privateNotes, 'Detail verifikasi pribadi');
    if (spamError) {
      setValidationError(spamError);
      return;
    }

    const reportId = generateSafeId('rep');
    let uploadedImagePath: string | undefined;
    let uploadedSignedUrl: string | undefined;

    if (photoFile) {
      if (!isStorageConfigured) {
        setStorageWarning(
          'Unggah foto opsional tidak tersedia karena Supabase Storage belum dikonfigurasi. Hapus foto untuk mengirim laporan tanpa gambar.'
        );
        return;
      }
      setUploadingPhoto(true);
      try {
        const uploaded = await uploadReportPhoto(photoFile, user.uid, reportId);
        uploadedImagePath = uploaded.path;
        uploadedSignedUrl = uploaded.signedUrl;
      } catch (err) {
        if (err instanceof StorageUploadError) {
          setStorageWarning(err.message);
        } else {
          setStorageWarning(
            'Unggah foto tidak dapat diselesaikan. Hapus foto untuk mengirim laporan tanpa gambar.'
          );
        }
        return;
      } finally {
        setUploadingPhoto(false);
      }
    }

    try {
      const saved = await onSubmitReport({
        reportId,
        type: reportType,
        title: title.trim(),
        category,
        description: description.trim(),
        privateNotes: privateNotes.trim() || 'Tidak ada catatan verifikasi pribadi tambahan.',
        location: fullLocation,
        campusArea,
        incidentDate,
        incidentTime,
        imagePath: uploadedImagePath,
        imageUrl: uploadedSignedUrl,
      });
      recordClientRateLimitEvent('report_submit', SPAM_LIMITS.REPORT_WINDOW_MS);
      setCreatedReport(saved);
    } catch (err) {
      setValidationError(formatReadableError(err));
    }
  };

  const isBusy = submitting || uploadingPhoto;

  return (
    <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6">
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-2 font-body text-body-sm text-light-on-surface-variant"
      >
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="hover:text-light-primary"
        >
          Beranda
        </button>
        <span aria-hidden="true">/</span>
        <span className="text-light-on-surface font-semibold">
          {isFound ? 'Laporkan Barang Ditemukan' : 'Laporkan Barang Hilang'}
        </span>
      </nav>

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-headline text-display-lg-mobile lg:text-headline-lg text-light-on-surface">
            {isFound ? 'Laporkan Barang Ditemukan' : 'Laporkan Barang Hilang'}
          </h1>
          {!createdReport && (
            <div
              role="group"
              aria-label="Jenis laporan"
              className="inline-flex items-center gap-1 p-1 rounded-lg bg-light-surface-container border border-light-outline-variant/60"
            >
              <button
                type="button"
                onClick={() => setReportType('Lost')}
                className={`px-3 py-1.5 rounded-md font-body text-label-sm transition-colors ${
                  reportType === 'Lost'
                    ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Barang hilang
              </button>
              <button
                type="button"
                onClick={() => setReportType('Found')}
                className={`px-3 py-1.5 rounded-md font-body text-label-sm transition-colors ${
                  reportType === 'Found'
                    ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Barang ditemukan
              </button>
            </div>
          )}
        </div>
        <p className="font-body text-body-md text-light-on-surface-variant">
          {isFound
            ? 'Catat barang yang Anda temukan di kampus. Detail verifikasi khusus tetap dirahasiakan hanya untuk administrator.'
            : 'Bagikan informasi umum barang yang hilang agar mahasiswa UNG dan petugas dapat membantu mencari.'}
        </p>
      </header>

      {activePrefill && !createdReport && (
        <div
          role="status"
          className="rounded-lg bg-sky-tint/40 border border-light-primary/30 p-4 flex flex-wrap items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <span
              className="material-symbols-outlined text-[20px] text-light-primary shrink-0 mt-0.5"
              aria-hidden="true"
            >
              auto_awesome
            </span>
            <div className="flex flex-col gap-0.5 font-body text-body-sm text-light-on-surface">
              <span className="font-semibold">
                Data diisi otomatis dari laporan barang hilang{' '}
                <span className="font-mono text-mono-sm">#{activePrefill.caseCode}</span>
              </span>
              <span className="text-light-on-surface-variant">
                Informasi barang <strong>{activePrefill.title}</strong> sudah terisi otomatis. Anda dapat menyesuaikan deskripsi, lokasi, serta <strong>tanggal &amp; waktu ditemukan</strong> pada langkah berikutnya.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetPrefill}
            className="font-body text-label-sm text-light-primary hover:underline whitespace-nowrap shrink-0"
          >
            Kosongkan formulir
          </button>
        </div>
      )}

      {!createdReport && (
        <ol className="grid grid-cols-3 gap-2.5" aria-label="Langkah formulir">
          <li
            className={`rounded-lg p-3 border font-body text-label-md ${
              step === 1
                ? 'border-light-primary bg-light-surface-container-lowest text-light-primary'
                : 'border-light-outline-variant/60 bg-light-surface-container-low text-light-on-surface-variant'
            }`}
          >
            {isFound ? '1. Barang & catatan' : '1. Detail barang'}
          </li>
          <li
            className={`rounded-lg p-3 border font-body text-label-md ${
              step === 2
                ? 'border-light-primary bg-light-surface-container-lowest text-light-primary'
                : 'border-light-outline-variant/60 bg-light-surface-container-low text-light-on-surface-variant'
            }`}
          >
            2. Lokasi &amp; waktu
          </li>
          <li
            className={`rounded-lg p-3 border font-body text-label-md ${
              step === 3
                ? 'border-light-primary bg-light-surface-container-lowest text-light-primary'
                : 'border-light-outline-variant/60 bg-light-surface-container-low text-light-on-surface-variant'
            }`}
          >
            3. Tinjau &amp; kirim
          </li>
        </ol>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-6 sm:p-8 shadow-[0_8px_24px_-12px_rgba(0,67,105,0.08)] flex flex-col gap-6"
      >
        {validationError && (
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
            <span className="font-body text-body-sm">{validationError}</span>
          </div>
        )}

        {storageWarning && (
          <div
            role="alert"
            className="flex flex-col gap-2.5 p-4 rounded-md bg-light-error-container/40 border border-light-error/30 text-light-on-error-container"
          >
            <div className="flex items-start gap-2.5">
              <span
                className="material-symbols-outlined text-[20px] text-light-error shrink-0 mt-0.5"
                aria-hidden="true"
              >
                cloud_off
              </span>
              <span className="font-body text-body-sm">{storageWarning}</span>
            </div>
            {photoFile && (
              <div>
                <button
                  type="button"
                  onClick={clearPhoto}
                  className="px-3.5 py-1.5 rounded-md bg-light-surface-container-lowest border border-light-error/40 text-light-error font-body text-label-sm hover:bg-light-error-container/30"
                >
                  Hapus foto untuk melanjutkan tanpa foto
                </button>
              </div>
            )}
          </div>
        )}

        {createdReport ? (
          <div className="py-6 text-center flex flex-col items-center gap-4">
            <div
              className="w-14 h-14 rounded-full bg-light-secondary-container text-light-primary flex items-center justify-center"
              aria-hidden="true"
            >
              <span className="material-symbols-outlined text-[28px]">check_circle</span>
            </div>
            <h2 className="font-headline text-headline-md text-light-on-surface">
              {isFound ? 'Laporan barang ditemukan terkirim' : 'Laporan barang hilang terkirim'}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant max-w-md">
              Kasus <span className="font-mono text-mono-sm text-light-on-surface">#{createdReport.caseCode}</span> telah disimpan dan ditandai{' '}
              <span className="font-semibold text-light-on-surface">Menunggu Tinjauan</span>. Mahasiswa UNG dapat melihat ringkasan laporan sementara administrator meninjaunya. Detail verifikasi pribadi tetap dirahasiakan.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('my-reports')}
                className="px-6 py-3 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container transition-colors"
              >
                Lihat Laporan Saya
              </button>
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="px-5 py-3 min-h-[44px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-lg hover:bg-light-surface-container-low transition-colors"
              >
                Kembali ke Beranda
              </button>
            </div>
          </div>
        ) : step === 1 ? (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="report-item-name"
                  className="font-body text-label-md text-light-on-surface"
                >
                  Nama barang *
                </label>
                <input
                  id="report-item-name"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.MAX_TITLE_LENGTH}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    isFound ? 'mis. Ransel Kanvas Biru Dongker' : 'mis. Charger Laptop USB-C'
                  }
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5 min-h-[44px]"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="report-item-category"
                  className="font-body text-label-md text-light-on-surface"
                >
                  Kategori *
                </label>
                <select
                  id="report-item-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ItemCategory)}
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5 min-h-[44px]"
                >
                  <option value="">Pilih kategori</option>
                  {ITEM_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="report-item-desc"
                className="font-body text-label-md text-light-on-surface"
              >
                {isFound ? 'Deskripsi umum publik *' : 'Deskripsi umum *'}
              </label>
              <textarea
                id="report-item-desc"
                rows={isFound ? 2 : 3}
                maxLength={BLUEPRINT_LIMITS.MAX_DESCRIPTION_LENGTH}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  isFound
                    ? 'Buat deskripsi umum saja (mis. Ransel kanvas biru dongker). Simpan detail isi khusus pada kolom pribadi di bawah.'
                    : 'Jelaskan warna, ukuran, atau tampilan umum tanpa mencantumkan data pribadi sensitif...'
                }
                className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5"
              />
            </div>

            {isFound ? (
              <div className="rounded-lg bg-light-surface-container-low border border-light-primary/30 p-4 flex flex-col gap-2">
                <div className="flex items-center gap-2 text-light-primary">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    lock
                  </span>
                  <span className="font-body text-label-md">
                    Detail verifikasi pribadi (Khusus administrator) *
                  </span>
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Detail ini tidak pernah ditampilkan ke publik. Administrator akan mencocokkannya dengan klaim kepemilikan.
                </p>
                <label htmlFor="report-private-notes" className="sr-only">
                  Detail ciri khusus pribadi
                </label>
                <textarea
                  id="report-private-notes"
                  rows={2}
                  maxLength={BLUEPRINT_LIMITS.MAX_PRIVATE_NOTES_LENGTH}
                  value={privateNotes}
                  onChange={(e) => setPrivateNotes(e.target.value)}
                  placeholder="mis. Berisi kalkulator ilmiah biru, gantungan kunci Gorontalo, dan buku catatan berinisial..."
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5"
                />
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="report-private-notes-lost"
                  className="font-body text-label-md text-light-on-surface"
                >
                  Catatan pengenal pribadi (Opsional — tersembunyi dari publik)
                </label>
                <input
                  id="report-private-notes-lost"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.MAX_PRIVATE_NOTES_LENGTH}
                  value={privateNotes}
                  onChange={(e) => setPrivateNotes(e.target.value)}
                  placeholder="Nomor seri, ukiran, atau tanda tersembunyi untuk verifikasi petugas..."
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5 min-h-[44px]"
                />
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <span className="font-body text-label-md text-light-on-surface">
                Foto opsional
              </span>
              {!isStorageConfigured ? (
                <div
                  role="note"
                  className="rounded-lg bg-light-surface-container-low border border-light-outline-variant/60 p-4 flex items-start gap-3 text-light-on-surface-variant"
                >
                  <span
                    className="material-symbols-outlined text-[20px] text-light-primary shrink-0 mt-0.5"
                    aria-hidden="true"
                  >
                    cloud_off
                  </span>
                  <span className="font-body text-body-sm">
                    Unggah foto tidak tersedia karena Supabase Storage opsional belum diaktifkan. Anda tetap dapat mengirim laporan tanpa foto.
                  </span>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <label className="rounded-lg border-2 border-dashed border-light-outline-variant bg-light-surface-container-low p-5 text-center cursor-pointer hover:border-light-primary/60 transition-colors flex flex-col items-center gap-2">
                    {photoPreviewUrl && photoFile ? (
                      <>
                        <img
                          src={photoPreviewUrl}
                          alt={photoFile.name}
                          className="w-36 h-24 object-cover rounded-md border border-light-outline-variant/50"
                        />
                        <span className="font-body text-label-md text-light-primary">
                          Dipilih: {photoFile.name} (Klik untuk ganti)
                        </span>
                      </>
                    ) : (
                      <>
                        <span
                          className="material-symbols-outlined text-[28px] text-light-primary"
                          aria-hidden="true"
                        >
                          add_photo_alternate
                        </span>
                        <span className="font-body text-label-md text-light-on-surface">
                          Unggah foto referensi (opsional)
                        </span>
                        <span className="font-body text-body-sm text-light-on-surface-variant">
                          JPG, PNG, atau WebP hingga 5 MB. Foto dikompresi di perangkat Anda menjadi WebP maksimal 1 MB sebelum diunggah. Hindari foto yang menampilkan kartu identitas atau detail verifikasi pribadi.
                        </span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePhotoChange}
                      className="sr-only"
                    />
                  </label>
                  {photoFile && (
                    <button
                      type="button"
                      onClick={clearPhoto}
                      className="self-start font-body text-label-sm text-light-error hover:underline"
                    >
                      Hapus foto terpilih
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={handleNextStep1}
                className="px-6 py-3 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container transition-colors"
              >
                Lanjut ke Lokasi
              </button>
            </div>
          </div>
        ) : step === 2 ? (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="report-campus-area"
                  className="font-body text-label-md text-light-on-surface"
                >
                  Kategori lokasi kampus *
                </label>
                <select
                  id="report-campus-area"
                  value={campusArea}
                  onChange={(e) => setCampusArea(e.target.value)}
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5 min-h-[44px]"
                >
                  {CAMPUS_AREAS.map((area) => (
                    <option key={area} value={area}>
                      {CAMPUS_AREA_META[area].label}
                    </option>
                  ))}
                </select>
                {CAMPUS_AREA_META[campusArea as CampusArea] && (
                  <span className="font-body text-[12px] text-light-on-surface-variant">
                    {CAMPUS_AREA_META[campusArea as CampusArea].address}
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="report-location-detail"
                  className="font-body text-label-md text-light-on-surface"
                >
                  {isFound ? 'Gedung & titik lokasi ditemukan *' : 'Gedung & titik lokasi hilang *'}
                </label>
                <input
                  id="report-location-detail"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.MAX_LOCATION_LENGTH}
                  value={locationDetail}
                  onChange={(e) => setLocationDetail(e.target.value)}
                  placeholder={
                    campusArea === 'Kampus 4'
                      ? 'mis. FT (Fakultas Teknik), Ruang B204'
                      : campusArea === 'Kampus 1'
                      ? 'mis. Perpustakaan Pusat, Lantai 2'
                      : 'mis. Gedung kuliah, kantin, atau area parkir'
                  }
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5 min-h-[44px]"
                />
              </div>
            </div>

            {CAMPUS_AREA_META[campusArea as CampusArea] && (
              <div className="flex flex-col gap-1.5">
                <span className="font-body text-label-sm text-light-on-surface-variant">
                  Pilih cepat lokasi di {campusArea}:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {CAMPUS_AREA_META[campusArea as CampusArea].places.map((place) => {
                    const isSelected = locationDetail.startsWith(place);
                    return (
                      <button
                        key={place}
                        type="button"
                        onClick={() => setLocationDetail(place)}
                        className={`px-2.5 py-1 rounded-md border font-body text-[12px] transition-colors ${
                          isSelected
                            ? 'bg-sky-tint/50 border-light-primary text-light-primary font-semibold'
                            : 'bg-light-surface-container-low border-light-outline-variant/70 text-light-on-surface-variant hover:text-light-primary hover:border-light-primary/50'
                        }`}
                      >
                        {place}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="report-date"
                  className="font-body text-label-md text-light-on-surface"
                >
                  {isFound ? 'Tanggal ditemukan *' : 'Perkiraan tanggal hilang *'}
                </label>
                <input
                  id="report-date"
                  type="date"
                  value={incidentDate}
                  onChange={(e) => setIncidentDate(e.target.value)}
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5 min-h-[44px]"
                />
                {activePrefill && (
                  <span className="font-body text-[12px] text-light-primary">
                    Tanggal otomatis diisi hari ini — silakan ubah sesuai tanggal barang ditemukan.
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="report-time"
                  className="font-body text-label-md text-light-on-surface"
                >
                  Perkiraan waktu
                </label>
                <input
                  id="report-time"
                  type="time"
                  value={incidentTime}
                  onChange={(e) => setIncidentTime(e.target.value)}
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5 min-h-[44px]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setValidationError(null);
                  setStep(1);
                }}
                className="px-5 py-3 min-h-[44px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-lg hover:bg-light-surface-container-low transition-colors"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={handleNextStep2}
                className="px-6 py-3 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container transition-colors"
              >
                Tinjau Laporan
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              {isFound ? 'Tinjau laporan barang ditemukan' : 'Tinjau laporan barang hilang'}
            </h2>
            <dl className="rounded-lg bg-light-surface-container-low border border-light-outline-variant/50 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <dt className="font-body text-label-sm text-light-on-surface-variant">
                  Jenis, Barang &amp; Kategori
                </dt>
                <dd className="font-body text-body-md text-light-on-surface font-semibold">
                  {REPORT_TYPE_LABELS[reportType]}: {title} ({getCategoryLabel(category)})
                </dd>
              </div>
              <div>
                <dt className="font-body text-label-sm text-light-on-surface-variant">
                  Lokasi, Tanggal &amp; Waktu
                </dt>
                <dd className="font-body text-body-md text-light-on-surface tabular-nums">
                  {fullLocation} · {incidentDate}
                  {incidentTime ? ` ${incidentTime}` : ''}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="font-body text-label-sm text-light-on-surface-variant">
                  Deskripsi publik
                </dt>
                <dd className="font-body text-body-md text-light-on-surface-variant">
                  {description}
                </dd>
              </div>
              {privateNotes && (
                <div className="sm:col-span-2">
                  <dt className="font-body text-label-sm text-light-on-surface-variant">
                    Catatan verifikasi pribadi (Tersembunyi dari publik)
                  </dt>
                  <dd className="font-body text-body-md text-light-on-surface-variant">
                    {privateNotes}
                  </dd>
                </div>
              )}
              {photoFile && (
                <div className="sm:col-span-2">
                  <dt className="font-body text-label-sm text-light-on-surface-variant">
                    Foto terlampir
                  </dt>
                  <dd className="font-body text-body-sm text-light-on-surface mt-1">
                    {photoFile.name} (Diunggah ke Supabase Storage privat saat dikirim)
                  </dd>
                </div>
              )}
            </dl>

            <div aria-hidden="true" className="hidden">
              <label htmlFor="report-website-field">Website</label>
              <input
                id="report-website-field"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={websiteHoneypot}
                onChange={(e) => setWebsiteHoneypot(e.target.value)}
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setValidationError(null);
                  setStep(2);
                }}
                disabled={isBusy}
                className="px-5 py-3 min-h-[44px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-lg hover:bg-light-surface-container-low transition-colors disabled:opacity-60"
              >
                Kembali
              </button>
              <button
                type="submit"
                disabled={isBusy}
                className="px-6 py-3 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container transition-colors disabled:opacity-60"
              >
                {uploadingPhoto
                  ? 'Mengunggah foto...'
                  : submitting
                  ? 'Mengirim...'
                  : isFound
                  ? 'Kirim Laporan Temuan'
                  : 'Kirim Laporan Kehilangan'}
              </button>
            </div>
          </div>
        )}
      </form>
    </main>
  );
};

