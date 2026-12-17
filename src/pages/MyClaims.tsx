import React, { useState } from 'react';
import { formatReadableError } from '../supabase';
import { AppRoute, BLUEPRINT_LIMITS, ClaimItem } from '../types';
import { ClaimStatusTag } from '../components/StatusPill';

interface MyClaimsProps {
  claims: ClaimItem[];
  loading: boolean;
  error?: string | null;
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
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const MyClaims: React.FC<MyClaimsProps> = ({
  claims,
  loading,
  error,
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

  const handleSaveAdditional = async (claim: ClaimItem) => {
    if (additionalEvidence.trim().length < 5) {
      setResubmitError('Please provide at least 5 characters of ownership evidence.');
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
    <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-display-lg-mobile lg:text-headline-lg text-light-on-surface">
            My Claims
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Track your private ownership claims. Every claim must be reviewed and approved by an authorized administrator before a handover is scheduled.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('browse')}
          className="px-4 py-2 min-h-[40px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-md hover:bg-light-surface-container-low whitespace-nowrap"
        >
          Browse Found Items
        </button>
      </div>

      {loading ? (
        <section className="flex flex-col gap-4" aria-label="Loading claims">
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
              Unable to load your claims
            </h2>
            <p className="font-body text-body-sm text-light-on-error-container">{error}</p>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="px-5 py-2.5 min-h-[40px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container transition-colors"
            >
              Retry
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
              No claims submitted yet
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              If you recognize an item in Browse Reports, open the found-item report and select “Submit a Claim”. Claims must be reviewed and approved before handover.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('browse')}
            className="px-5 py-2.5 min-h-[40px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container transition-colors"
          >
            Browse Found Items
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
                    Claim #{claim.claimCode}
                  </span>
                  <ClaimStatusTag status={claim.status} />
                </div>
                <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {claim.status === 'Completed' && claim.handoverDate
                    ? `Handed over ${claim.handoverDate}`
                    : `Submitted ${formatMs(claim.createdAtMs)}`}
                </span>
              </div>

              <h2 className="font-headline text-headline-sm text-light-on-surface">
                {claim.reportTitle}
              </h2>

              <p className="font-body text-body-sm text-light-on-surface-variant">
                {claim.adminNote
                  ? claim.adminNote
                  : claim.status === 'Pending Review'
                  ? 'An administrator is reviewing your private ownership description. Handover occurs only after verification and approval.'
                  : claim.status === 'More Information Needed'
                  ? 'Staff requested an additional detail before approving handover.'
                  : claim.status === 'Approved'
                  ? 'Your ownership claim has been approved. Bring your UNG ID card to coordinate handover.'
                  : claim.status === 'Rejected'
                  ? 'The submitted details did not match the private verification notes on record.'
                  : 'Verified by staff and handed over.'}
              </p>

              <div className="rounded-md bg-light-surface-container-low border border-light-outline-variant/50 p-3 font-body text-body-sm text-light-on-surface-variant">
                <span className="font-semibold text-light-on-surface">
                  Your private evidence:
                </span>{' '}
                {claim.evidence}
              </div>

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
                        Provide updated ownership details
                      </label>
                      <textarea
                        id={`extra-ev-${claim.id}`}
                        rows={3}
                        maxLength={BLUEPRINT_LIMITS.MAX_EVIDENCE_LENGTH}
                        value={additionalEvidence}
                        onChange={(e) => setAdditionalEvidence(e.target.value)}
                        className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2"
                        placeholder="Add the requested serial number, engraving, or pairing name..."
                      />
                      <label
                        htmlFor={`extra-ctx-${claim.id}`}
                        className="font-body text-label-sm text-light-on-surface"
                      >
                        Last seen context (optional)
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
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingId === claim.id}
                          onClick={() => handleSaveAdditional(claim)}
                          className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary font-body text-label-sm disabled:opacity-60"
                        >
                          {savingId === claim.id ? 'Sending...' : 'Submit Updated Evidence'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingClaimId(claim.id);
                        setAdditionalEvidence(claim.evidence);
                        setAdditionalContext(claim.lastSeenContext || '');
                        setResubmitError(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-md bg-light-primary text-light-on-primary font-body text-label-sm hover:bg-light-primary-container"
                    >
                      <span>Provide Additional Details</span>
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
                  View item report →
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
};
