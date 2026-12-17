import React, { useState } from 'react';
import { formatReadableError } from '../supabase';
import { AppRoute, BLUEPRINT_LIMITS, ClaimItem, ReportItem } from '../types';
import { SafeImage } from '../components/SafeImage';
import { formatDisplayDate } from './HomeDashboard';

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

  const eligible =
    !report.isDemo &&
    report.type === 'Found' &&
    (report.status === 'Active' || report.status === 'Claim Submitted');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eligible) {
      setErrorMsg('Only active found-item reports are eligible for ownership claims.');
      return;
    }
    if (evidence.trim().length < 5) {
      setErrorMsg(
        'Please describe at least one distinctive detail proving ownership (minimum 5 characters).'
      );
      return;
    }
    if (!acknowledged) {
      setErrorMsg(
        'Please confirm that submitting a claim does not guarantee return and requires administrator approval.'
      );
      return;
    }
    setErrorMsg(null);
    try {
      const claim = await onSubmitClaim(report, evidence.trim(), lastSeenContext.trim());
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
          Home
        </button>
        <span aria-hidden="true">/</span>
        <button
          type="button"
          onClick={() => onNavigate('browse')}
          className="hover:text-light-primary"
        >
          Browse Reports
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
        <span className="text-light-on-surface font-semibold">Submit a Claim</span>
      </nav>

      <header className="flex flex-col gap-1">
        <h1 className="font-headline text-display-lg-mobile lg:text-headline-lg text-light-on-surface">
          Submit a Claim
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant">
          Provide private ownership details so an authorized administrator can verify this item belongs to you.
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
              Case #{report.caseCode}
            </span>
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            {report.location} · {report.type} {formatDisplayDate(report.incidentDate)}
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
              Claim submitted for review
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant max-w-md">
              Claim <span className="font-mono text-mono-sm text-light-on-surface">#{createdClaim.claimCode}</span> is now{' '}
              <span className="font-semibold text-light-on-surface">Pending Review</span>. Submitting a claim does not guarantee the item will be returned until an authorized administrator verifies your evidence and approves handover.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('my-claims')}
                className="px-6 py-3 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container transition-colors"
              >
                View My Claims
              </button>
              <button
                type="button"
                onClick={() => onNavigate('browse')}
                className="px-5 py-3 min-h-[44px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-lg hover:bg-light-surface-container-low transition-colors"
              >
                Back to Browse
              </button>
            </div>
          </div>
        ) : !eligible ? (
          <div className="py-6 text-center flex flex-col items-center gap-3">
            <p className="font-body text-body-md text-light-on-surface-variant max-w-md">
              This report is not currently eligible for ownership claims. Claims can only be submitted on active found-item reports.
            </p>
            <button
              type="button"
              onClick={onCancel}
              className="px-5 py-2.5 rounded-md border border-light-outline-variant text-light-primary font-body text-label-md hover:bg-light-surface-container-low"
            >
              Return to Report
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
                <span className="font-semibold text-light-on-surface">Private evidence:</span> Your
                claim description is stored in a restricted table visible only to you and authorized UNG Find administrators. Submitting a claim does not guarantee the item will be returned.
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="claim-evidence"
                className="font-body text-label-md text-light-on-surface"
              >
                Distinctive ownership details *
              </label>
              <textarea
                id="claim-evidence"
                rows={4}
                maxLength={BLUEPRINT_LIMITS.MAX_EVIDENCE_LENGTH}
                value={evidence}
                onChange={(e) => setEvidence(e.target.value)}
                placeholder="Describe items inside, unique stickers, keychains, serial numbers, scratches, or initials that only the owner would know..."
                className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md px-3.5 py-2.5"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="claim-when"
                className="font-body text-label-md text-light-on-surface"
              >
                Where and when did you last have it?
              </label>
              <input
                id="claim-when"
                type="text"
                maxLength={BLUEPRINT_LIMITS.MAX_LAST_SEEN_LENGTH}
                value={lastSeenContext}
                onChange={(e) => setLastSeenContext(e.target.value)}
                placeholder="e.g., Central Library 2nd floor study tables, Dec 15 around 10:30"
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
                I understand that submitting a claim does not guarantee the item will be returned, and every claim must be verified and approved by an authorized administrator before handover.
              </label>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2 border-t border-light-outline-variant/40">
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center justify-center px-5 py-3 min-h-[44px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-lg hover:bg-light-surface-container-low transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center px-6 py-3 min-h-[44px] rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container transition-colors disabled:opacity-60"
              >
                {submitting ? 'Submitting Claim...' : 'Submit Claim'}
              </button>
            </div>
          </div>
        )}
      </form>
    </main>
  );
};
