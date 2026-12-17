import React, { useMemo, useState } from 'react';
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
  ITEM_CATEGORIES,
  ItemCategory,
  ReportItem,
  ReportType,
  UserProfile,
} from '../types';
import { CreateReportInput, generateSafeId } from '../services/supabaseService';

interface ReportItemWizardProps {
  mode: ReportType;
  user: UserProfile;
  submitting: boolean;
  onNavigate: (route: AppRoute) => void;
  onSubmitReport: (input: CreateReportInput) => Promise<ReportItem>;
}

export const ReportItemWizard: React.FC<ReportItemWizardProps> = ({
  mode,
  user,
  submitting,
  onNavigate,
  onSubmitReport,
}) => {
  const [reportType, setReportType] = useState<ReportType>(mode);
  const isFound = reportType === 'Found';

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [createdReport, setCreatedReport] = useState<ReportItem | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory | ''>('');
  const [description, setDescription] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);

  const [campusArea, setCampusArea] = useState<string>(CAMPUS_AREAS[0]);
  const [locationDetail, setLocationDetail] = useState('');
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [incidentDate, setIncidentDate] = useState(todayIso);
  const [incidentTime, setIncidentTime] = useState(isFound ? '11:15' : '14:30');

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
      setValidationError('Please choose a valid image file (JPG, PNG, or WebP).');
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
      setValidationError('Please enter an item name (at least 2 characters).');
      return;
    }
    if (!category) {
      setValidationError('Please select a category for the item.');
      return;
    }
    if (description.trim().length < 5) {
      setValidationError('Please provide a public description (at least 5 characters).');
      return;
    }
    if (isFound && privateNotes.trim().length < 5) {
      setValidationError(
        'For found items, please enter private verification details (at least 5 characters) so staff can confirm ownership.'
      );
      return;
    }
    setValidationError(null);
    setStep(2);
  };

  const handleNextStep2 = () => {
    if (!campusArea) {
      setValidationError('Please select the campus building or area.');
      return;
    }
    if (locationDetail.trim().length < 2) {
      setValidationError('Please enter the specific spot where the item was lost or found.');
      return;
    }
    if (!incidentDate) {
      setValidationError('Please select the date.');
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

    const reportId = generateSafeId('rep');
    let uploadedImagePath: string | undefined;
    let uploadedSignedUrl: string | undefined;

    if (photoFile) {
      if (!isStorageConfigured) {
        setStorageWarning(
          'Optional photo upload is unavailable because Supabase Storage is not configured. Remove the attached photo to submit your report without an image.'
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
            'Photo upload could not be completed. Remove the attached photo to submit your report without an image.'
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
        privateNotes: privateNotes.trim() || 'No extra private verification notes provided.',
        location: fullLocation,
        campusArea,
        incidentDate,
        incidentTime,
        imagePath: uploadedImagePath,
        imageUrl: uploadedSignedUrl,
      });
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
          Home
        </button>
        <span aria-hidden="true">/</span>
        <span className="text-light-on-surface font-semibold">
          {isFound ? 'Report a Found Item' : 'Report a Lost Item'}
        </span>
      </nav>

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-headline text-display-lg-mobile lg:text-headline-lg text-light-on-surface">
            {isFound ? 'Report a Found Item' : 'Report a Lost Item'}
          </h1>
          {!createdReport && (
            <div
              role="group"
              aria-label="Report type"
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
                Lost item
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
                Found item
              </button>
            </div>
          )}
        </div>
        <p className="font-body text-body-md text-light-on-surface-variant">
          {isFound
            ? 'Log an item you found on campus. Distinctive verification details stay private for administrators.'
            : 'Share general details about what you lost so the UNG community and staff can keep an eye out.'}
        </p>
      </header>

      {!createdReport && (
        <ol className="grid grid-cols-3 gap-2.5" aria-label="Form steps">
          <li
            className={`rounded-lg p-3 border font-body text-label-md ${
              step === 1
                ? 'border-light-primary bg-light-surface-container-lowest text-light-primary'
                : 'border-light-outline-variant/60 bg-light-surface-container-low text-light-on-surface-variant'
            }`}
          >
            {isFound ? '1. Item & notes' : '1. Item details'}
          </li>
          <li
            className={`rounded-lg p-3 border font-body text-label-md ${
              step === 2
                ? 'border-light-primary bg-light-surface-container-lowest text-light-primary'
                : 'border-light-outline-variant/60 bg-light-surface-container-low text-light-on-surface-variant'
            }`}
          >
            2. Location &amp; time
          </li>
          <li
            className={`rounded-lg p-3 border font-body text-label-md ${
              step === 3
                ? 'border-light-primary bg-light-surface-container-lowest text-light-primary'
                : 'border-light-outline-variant/60 bg-light-surface-container-low text-light-on-surface-variant'
            }`}
          >
            3. Review &amp; submit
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
                  Remove photo to continue without photo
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
              {isFound ? 'Found-item report submitted' : 'Lost-item report submitted'}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant max-w-md">
              Case <span className="font-mono text-mono-sm text-light-on-surface">#{createdReport.caseCode}</span> has been saved and marked{' '}
              <span className="font-semibold text-light-on-surface">Pending Review</span>. UNG users can see the report while an authorized administrator reviews it. Private verification details stay restricted.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('my-reports')}
                className="px-6 py-3 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container transition-colors"
              >
                View My Reports
              </button>
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="px-5 py-3 min-h-[44px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-lg hover:bg-light-surface-container-low transition-colors"
              >
                Back to Home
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
                  Item name *
                </label>
                <input
                  id="report-item-name"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.MAX_TITLE_LENGTH}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    isFound ? 'e.g., Navy Canvas Backpack' : 'e.g., USB-C Laptop Charger'
                  }
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5 min-h-[44px]"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="report-item-category"
                  className="font-body text-label-md text-light-on-surface"
                >
                  Category *
                </label>
                <select
                  id="report-item-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ItemCategory)}
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5 min-h-[44px]"
                >
                  <option value="">Select a category</option>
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
                {isFound ? 'Public general description *' : 'General description *'}
              </label>
              <textarea
                id="report-item-desc"
                rows={isFound ? 2 : 3}
                maxLength={BLUEPRINT_LIMITS.MAX_DESCRIPTION_LENGTH}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  isFound
                    ? 'Keep this general (e.g., Navy canvas backpack). Save specific contents for the private section below.'
                    : 'Describe color, size, or general appearance without sharing sensitive personal info...'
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
                    Private verification details (Administrators only) *
                  </span>
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  These details never appear publicly. Administrators compare them against ownership claims.
                </p>
                <label htmlFor="report-private-notes" className="sr-only">
                  Distinctive private details
                </label>
                <textarea
                  id="report-private-notes"
                  rows={2}
                  maxLength={BLUEPRINT_LIMITS.MAX_PRIVATE_NOTES_LENGTH}
                  value={privateNotes}
                  onChange={(e) => setPrivateNotes(e.target.value)}
                  placeholder="e.g., Contains a blue scientific calculator, Gorontalo keychain, and notebook with initials..."
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5"
                />
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="report-private-notes-lost"
                  className="font-body text-label-md text-light-on-surface"
                >
                  Private identifying notes (Optional — hidden from public)
                </label>
                <input
                  id="report-private-notes-lost"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.MAX_PRIVATE_NOTES_LENGTH}
                  value={privateNotes}
                  onChange={(e) => setPrivateNotes(e.target.value)}
                  placeholder="Optional serial number, engraving, or hidden mark for staff verification..."
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5 min-h-[44px]"
                />
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <span className="font-body text-label-md text-light-on-surface">
                Optional photo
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
                    Photo upload is unavailable because optional Supabase Storage is not enabled. You can complete and submit your report without a photo.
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
                          Selected: {photoFile.name} (Click to choose another)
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
                          Upload a reference photo (optional)
                        </span>
                        <span className="font-body text-body-sm text-light-on-surface-variant">
                          JPG, PNG, or WebP. Photos are compressed on your device and must fit within 1 MB. Avoid photos revealing IDs or private verification details.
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
                      Remove selected photo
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
                Continue to Location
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
                  Campus building / area *
                </label>
                <select
                  id="report-campus-area"
                  value={campusArea}
                  onChange={(e) => setCampusArea(e.target.value)}
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5 min-h-[44px]"
                >
                  {CAMPUS_AREAS.map((area) => (
                    <option key={area} value={area}>
                      {area}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="report-location-detail"
                  className="font-body text-label-md text-light-on-surface"
                >
                  {isFound ? 'Specific spot found *' : 'Specific spot lost *'}
                </label>
                <input
                  id="report-location-detail"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.MAX_LOCATION_LENGTH}
                  value={locationDetail}
                  onChange={(e) => setLocationDetail(e.target.value)}
                  placeholder={isFound ? 'e.g., 2nd Floor Reading Tables' : 'e.g., Room B204'}
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5 min-h-[44px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="report-date"
                  className="font-body text-label-md text-light-on-surface"
                >
                  {isFound ? 'Date found *' : 'Approximate date lost *'}
                </label>
                <input
                  id="report-date"
                  type="date"
                  value={incidentDate}
                  onChange={(e) => setIncidentDate(e.target.value)}
                  className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5 min-h-[44px]"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="report-time"
                  className="font-body text-label-md text-light-on-surface"
                >
                  Approximate time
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
                Back
              </button>
              <button
                type="button"
                onClick={handleNextStep2}
                className="px-6 py-3 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container transition-colors"
              >
                Review Report
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              {isFound ? 'Review your found-item report' : 'Review your lost-item report'}
            </h2>
            <dl className="rounded-lg bg-light-surface-container-low border border-light-outline-variant/50 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <dt className="font-body text-label-sm text-light-on-surface-variant">
                  Type, Item &amp; Category
                </dt>
                <dd className="font-body text-body-md text-light-on-surface font-semibold">
                  {reportType}: {title} ({category})
                </dd>
              </div>
              <div>
                <dt className="font-body text-label-sm text-light-on-surface-variant">
                  Location, Date &amp; Time
                </dt>
                <dd className="font-body text-body-md text-light-on-surface tabular-nums">
                  {fullLocation} · {incidentDate}
                  {incidentTime ? ` ${incidentTime}` : ''}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="font-body text-label-sm text-light-on-surface-variant">
                  Public description
                </dt>
                <dd className="font-body text-body-md text-light-on-surface-variant">
                  {description}
                </dd>
              </div>
              {privateNotes && (
                <div className="sm:col-span-2">
                  <dt className="font-body text-label-sm text-light-on-surface-variant">
                    Private verification notes (Hidden from public)
                  </dt>
                  <dd className="font-body text-body-md text-light-on-surface-variant">
                    {privateNotes}
                  </dd>
                </div>
              )}
              {photoFile && (
                <div className="sm:col-span-2">
                  <dt className="font-body text-label-sm text-light-on-surface-variant">
                    Attached photo
                  </dt>
                  <dd className="font-body text-body-sm text-light-on-surface mt-1">
                    {photoFile.name} (Uploads to private Supabase Storage on submit)
                  </dd>
                </div>
              )}
            </dl>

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
                Back
              </button>
              <button
                type="submit"
                disabled={isBusy}
                className="px-6 py-3 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container transition-colors disabled:opacity-60"
              >
                {uploadingPhoto
                  ? 'Uploading photo...'
                  : submitting
                  ? 'Submitting...'
                  : isFound
                  ? 'Submit Found Report'
                  : 'Submit Lost Report'}
              </button>
            </div>
          </div>
        )}
      </form>
    </main>
  );
};

