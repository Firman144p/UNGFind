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
