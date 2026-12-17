import React from 'react';
import { ClaimStatus, ReportStatus, ReportType } from '../types';

export const DemoTag: React.FC = () => (
  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-light-surface-container border border-light-outline-variant/70 text-light-on-surface-variant font-mono text-mono-sm whitespace-nowrap shrink-0">
    Demo data
  </span>
);

export const ReportTypeTag: React.FC<{ type: ReportType; verbose?: boolean }> = ({
  type,
  verbose = false,
}) => {
  const label = verbose ? `${type} Item` : type;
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
  if (status === 'Active') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-body text-label-sm whitespace-nowrap shrink-0">
        Active
      </span>
    );
  }
  if (status === 'Pending Review') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-tertiary-container/15 text-light-tertiary font-body text-label-sm whitespace-nowrap shrink-0">
        Pending Review
      </span>
    );
  }
  if (status === 'More Information Needed') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-primary font-body text-label-sm whitespace-nowrap shrink-0">
        More Info Needed
      </span>
    );
  }
  if (status === 'Claim Submitted') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-sky-tint text-light-primary font-body text-label-sm whitespace-nowrap shrink-0">
        Claim Submitted
      </span>
    );
  }
  if (status === 'Rejected') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-body text-label-sm whitespace-nowrap shrink-0">
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-variant text-light-on-surface-variant font-body text-label-sm whitespace-nowrap shrink-0">
      Resolved
    </span>
  );
};

export const ClaimStatusTag: React.FC<{ status: ClaimStatus }> = ({ status }) => {
  if (status === 'Pending Review') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-body text-label-sm whitespace-nowrap shrink-0">
        Pending Review
      </span>
    );
  }
  if (status === 'More Information Needed') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-primary font-body text-label-sm whitespace-nowrap shrink-0">
        More Information Needed
      </span>
    );
  }
  if (status === 'Approved') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-sky-tint text-light-primary font-body text-label-sm whitespace-nowrap shrink-0">
        Approved
      </span>
    );
  }
  if (status === 'Rejected') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-body text-label-sm whitespace-nowrap shrink-0">
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-variant text-light-on-surface-variant font-body text-label-sm whitespace-nowrap shrink-0">
      Completed
    </span>
  );
};
