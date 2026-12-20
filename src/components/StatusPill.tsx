import React from 'react';
import {
  CLAIM_STATUS_LABELS,
  ClaimStatus,
  REPORT_STATUS_LABELS,
  REPORT_TYPE_LABELS,
  ReportStatus,
  ReportType,
} from '../types';

export const DemoTag: React.FC = () => (
  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-light-surface-container border border-light-outline-variant/70 text-light-on-surface-variant font-mono text-mono-sm whitespace-nowrap shrink-0">
    Data demo
  </span>
);

export const ReportTypeTag: React.FC<{ type: ReportType; verbose?: boolean }> = ({
  type,
  verbose = false,
}) => {
  const baseLabel = REPORT_TYPE_LABELS[type];
  const label = verbose ? `Barang ${baseLabel}` : baseLabel;
  if (type === 'Lost') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-error-container/60 text-light-on-error-container font-body text-label-sm whitespace-nowrap shrink-0">
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container-low text-light-primary font-body text-label-sm whitespace-nowrap shrink-0">
      {label}
    </span>
  );
};

export const ReportStatusTag: React.FC<{ status: ReportStatus }> = ({ status }) => {
  const label = REPORT_STATUS_LABELS[status] || status;
  if (status === 'Active') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-body text-label-sm whitespace-nowrap shrink-0">
        {label}
      </span>
    );
  }
  if (status === 'Pending Review') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-tertiary-container/15 text-light-tertiary font-body text-label-sm whitespace-nowrap shrink-0">
        {label}
      </span>
    );
  }
  if (status === 'More Information Needed') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-primary font-body text-label-sm whitespace-nowrap shrink-0">
        {label}
      </span>
    );
  }
  if (status === 'Claim Submitted') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-sky-tint text-light-primary font-body text-label-sm whitespace-nowrap shrink-0">
        {label}
      </span>
    );
  }
  if (status === 'Rejected') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-body text-label-sm whitespace-nowrap shrink-0">
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-variant text-light-on-surface-variant font-body text-label-sm whitespace-nowrap shrink-0">
      {label}
    </span>
  );
};

export const ClaimStatusTag: React.FC<{ status: ClaimStatus }> = ({ status }) => {
  const label = CLAIM_STATUS_LABELS[status] || status;
  if (status === 'Pending Review') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-body text-label-sm whitespace-nowrap shrink-0">
        {label}
      </span>
    );
  }
  if (status === 'More Information Needed') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-primary font-body text-label-sm whitespace-nowrap shrink-0">
        {label}
      </span>
    );
  }
  if (status === 'Approved') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-sky-tint text-light-primary font-body text-label-sm whitespace-nowrap shrink-0">
        {label}
      </span>
    );
  }
  if (status === 'Rejected') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-body text-label-sm whitespace-nowrap shrink-0">
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-variant text-light-on-surface-variant font-body text-label-sm whitespace-nowrap shrink-0">
      {label}
    </span>
  );
};

export const ReportInlineMeta: React.FC<{
  type: ReportType;
  status: ReportStatus;
  isDemo?: boolean;
  suffix?: string;
}> = ({ type, status, isDemo = false, suffix }) => {
  const typeLabel = REPORT_TYPE_LABELS[type];
  const statusLabel = REPORT_STATUS_LABELS[status] || status;

  const typeColorClass = type === 'Lost' ? 'text-light-error' : 'text-light-primary';

  const statusColorClass =
    status === 'Active'
      ? 'text-emerald-700 dark:text-emerald-400'
      : status === 'Pending Review'
      ? 'text-amber-700 dark:text-amber-400'
      : status === 'More Information Needed'
      ? 'text-light-primary'
      : status === 'Claim Submitted'
      ? 'text-sky-700 dark:text-sky-400'
      : status === 'Rejected'
      ? 'text-light-error'
      : 'text-light-on-surface-variant';

  return (
    <div className="flex flex-wrap items-center gap-1.5 font-body text-[11px] leading-4 font-semibold tracking-tight">
      <span className={`${typeColorClass} whitespace-nowrap`}>{typeLabel}</span>
      <span aria-hidden="true" className="text-light-outline-variant font-normal">
        ·
      </span>
      <span className={`${statusColorClass} whitespace-nowrap`}>{statusLabel}</span>
      {isDemo && (
        <>
          <span aria-hidden="true" className="text-light-outline-variant font-normal">
            ·
          </span>
          <span className="font-mono text-[10px] font-medium text-light-on-surface-variant whitespace-nowrap">
            Demo
          </span>
        </>
      )}
      {suffix && (
        <>
          <span aria-hidden="true" className="text-light-outline-variant font-normal">
            ·
          </span>
          <span className="font-mono text-[10px] font-medium text-light-on-surface-variant whitespace-nowrap">
            {suffix}
          </span>
        </>
      )}
    </div>
  );
};

