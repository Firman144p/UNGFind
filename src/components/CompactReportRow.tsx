import React from 'react';
import { ReportItem } from '../types';
import { SafeImage } from './SafeImage';
import { ReportInlineMeta } from './StatusPill';

interface CompactReportRowProps {
  item: ReportItem;
  dateLabel: string;
  onOpen: (reportId: string, demoItem?: ReportItem) => void;
}

export const CompactReportRow: React.FC<CompactReportRowProps> = ({
  item,
  dateLabel,
  onOpen,
}) => {
  return (
    <button
      type="button"
      onClick={() => onOpen(item.id, item.isDemo ? item : undefined)}
      className="w-full text-left py-3.5 px-1 -mx-1 rounded-lg flex items-center gap-3.5 hover:bg-light-surface-container-low/50 active:bg-light-surface-container-low !translate-y-0 active:!scale-[0.99] transition-colors"
    >
      <SafeImage
        src={item.imageUrl}
        alt={item.title}
        compact
        className="w-[72px] h-[72px] rounded-lg object-cover shrink-0"
        fallbackIcon={item.type === 'Lost' ? 'search_off' : 'inventory_2'}
      />

      <div className="min-w-0 flex-1 flex flex-col gap-1">
        <ReportInlineMeta
          type={item.type}
          status={item.status}
          isDemo={item.isDemo}
        />

        <h3 className="font-headline text-[15px] leading-snug font-semibold text-light-on-surface line-clamp-1">
          {item.title}
        </h3>

        <div className="flex items-center gap-1.5 font-body text-[12px] leading-4 text-light-on-surface-variant min-w-0">
          <span className="inline-flex items-center gap-1 min-w-0 truncate">
            <span
              className="material-symbols-outlined text-[14px] shrink-0 opacity-75"
              aria-hidden="true"
            >
              location_on
            </span>
            <span className="truncate">{item.location}</span>
          </span>
          <span aria-hidden="true" className="text-light-outline shrink-0">
            ·
          </span>
          <span className="shrink-0 tabular-nums">{dateLabel}</span>
        </div>
      </div>

      <span
        className="material-symbols-outlined text-[18px] text-light-outline shrink-0"
        aria-hidden="true"
      >
        chevron_right
      </span>
    </button>
  );
};

export const CompactReportListSkeleton: React.FC<{ count?: number }> = ({
  count = 4,
}) => (
  <div className="sm:hidden flex flex-col divide-y divide-light-outline-variant/40">
    {Array.from({ length: count }).map((_, index) => (
      <div
        key={index}
        className="py-3.5 flex items-center gap-3.5 animate-pulse"
      >
        <div className="w-[72px] h-[72px] rounded-lg bg-light-surface-container-high shrink-0" />
        <div className="min-w-0 flex-1 flex flex-col gap-2">
          <div className="h-3 w-28 rounded bg-light-surface-container-high" />
          <div className="h-4 w-44 max-w-full rounded bg-light-surface-container-high" />
          <div className="h-3 w-36 max-w-full rounded bg-light-surface-container" />
        </div>
      </div>
    ))}
  </div>
);
