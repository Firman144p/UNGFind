import React, { useMemo, useState } from 'react';
import {
  AppRoute,
  CAMPUS_AREAS,
  ITEM_CATEGORIES,
  ReportItem,
} from '../types';
import { DEMO_CATALOG_REPORTS } from '../data/seedCatalog';
import { SafeImage } from '../components/SafeImage';
import { DemoTag, ReportStatusTag, ReportTypeTag } from '../components/StatusPill';
import { formatDisplayDate } from './HomeDashboard';

interface BrowseReportsProps {
  reports: ReportItem[];
  loading: boolean;
  initialKeyword?: string;
  onNavigate: (route: AppRoute) => void;
  onOpenReport: (reportId: string, demoItem?: ReportItem) => void;
}

export const BrowseReports: React.FC<BrowseReportsProps> = ({
  reports,
  loading,
  initialKeyword = '',
  onNavigate,
  onOpenReport,
}) => {
  const [keyword, setKeyword] = useState(initialKeyword);
  const [typeFilter, setTypeFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateRange, setDateRange] = useState('');
  const [exactDate, setExactDate] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [showDemoCatalog, setShowDemoCatalog] = useState(false);

  const publicReports = useMemo(
    () =>
      reports.filter(
        (r) =>
          !r.isDemo &&
          (r.status === 'Pending Review' ||
            r.status === 'Active' ||
            r.status === 'Claim Submitted' ||
            r.status === 'Resolved')
      ),
    [reports]
  );

  const hasActiveFilters = Boolean(
    keyword.trim() ||
      typeFilter ||
      categoryFilter ||
      locationFilter ||
      statusFilter ||
      dateRange ||
      exactDate
  );

  const filteredReports = useMemo(() => {
    const source = showDemoCatalog ? DEMO_CATALOG_REPORTS : publicReports;
    const q = keyword.trim().toLowerCase();
    const now = Date.now();

    const result = source.filter((item) => {
      const matchQ =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.caseCode.toLowerCase().includes(q);
      const matchType = !typeFilter || item.type === typeFilter;
      const matchCat = !categoryFilter || item.category === categoryFilter;
      const matchLoc =
        !locationFilter ||
        item.campusArea === locationFilter ||
        item.location.includes(locationFilter);
      const matchStatus = !statusFilter || item.status === statusFilter;

      let matchDate = true;
      if (exactDate) {
        matchDate = item.incidentDate === exactDate;
      } else if (dateRange === '7d' || dateRange === '30d') {
        const parsed = new Date(`${item.incidentDate}T00:00:00`).getTime();
        if (!Number.isNaN(parsed)) {
          const days = dateRange === '7d' ? 7 : 30;
          matchDate = now - parsed <= days * 24 * 60 * 60 * 1000;
        }
      }

      return matchQ && matchType && matchCat && matchLoc && matchStatus && matchDate;
    });

    return result.sort((a, b) => {
      const da = new Date(`${a.incidentDate}T00:00:00`).getTime() || a.createdAtMs;
      const db = new Date(`${b.incidentDate}T00:00:00`).getTime() || b.createdAtMs;
      if (da !== db) return sortOrder === 'newest' ? db - da : da - db;
      return sortOrder === 'newest'
        ? b.createdAtMs - a.createdAtMs
        : a.createdAtMs - b.createdAtMs;
    });
  }, [
    showDemoCatalog,
    publicReports,
    keyword,
    typeFilter,
    categoryFilter,
    locationFilter,
    statusFilter,
    dateRange,
    exactDate,
    sortOrder,
  ]);

  const clearAll = () => {
    setKeyword('');
    setTypeFilter('');
    setCategoryFilter('');
    setLocationFilter('');
    setStatusFilter('');
    setDateRange('');
    setExactDate('');
  };

  return (
    <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6">
      <div className="flex flex-col gap-2">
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
          <span className="text-light-on-surface font-semibold">Browse Reports</span>
        </nav>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-headline text-display-lg-mobile lg:text-headline-lg text-light-on-surface">
                Browse reports
              </h1>
              {showDemoCatalog && <DemoTag />}
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Search lost and found notices shared by verified UNG users across campuses.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="sort-select"
              className="font-body text-label-md text-light-on-surface-variant"
            >
              Sort:
            </label>
            <select
              id="sort-select"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
              className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm py-2 pl-3 pr-8 min-h-[40px]"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </div>
        </div>
      </div>

      <section
        aria-label="Search and filters"
        className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-4 sm:p-6 flex flex-col gap-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-4 relative">
            <span
              className="material-symbols-outlined text-[20px] text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Search item name or description..."
              aria-label="Search by item name and description"
              className="w-full pl-10 pr-3 py-2.5 min-h-[42px] rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Report type"
              className="w-full py-2.5 px-3 min-h-[42px] rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm"
            >
              <option value="">All types</option>
              <option value="Lost">Lost</option>
              <option value="Found">Found</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Item category"
              className="w-full py-2.5 px-3 min-h-[42px] rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm"
            >
              <option value="">All categories</option>
              {ITEM_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              aria-label="Campus location"
              className="w-full py-2.5 px-3 min-h-[42px] rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm"
            >
              <option value="">All locations</option>
              {CAMPUS_AREAS.map((area) => (
                <option key={area} value={area}>
                  {area}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Report status"
              className="w-full py-2.5 px-3 min-h-[42px] rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm"
            >
              <option value="">All statuses</option>
              <option value="Pending Review">Pending Review</option>
              <option value="Active">Active</option>
              <option value="Claim Submitted">Claim Submitted</option>
              <option value="Resolved">Resolved</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-light-outline-variant/40">
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="filter-date"
              className="font-body text-body-sm text-light-on-surface-variant"
            >
              Date:
            </label>
            <select
              id="filter-date"
              value={dateRange}
              onChange={(e) => {
                setDateRange(e.target.value);
                if (e.target.value !== 'exact') setExactDate('');
              }}
              className="py-1.5 px-3 min-h-[38px] rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm"
            >
              <option value="">Any date</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="exact">Specific date</option>
            </select>
            {dateRange === 'exact' && (
              <input
                type="date"
                aria-label="Specific incident date"
                value={exactDate}
                onChange={(e) => setExactDate(e.target.value)}
                className="py-1.5 px-3 min-h-[38px] rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm"
              />
            )}
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              Showing {filteredReports.length}{' '}
              {showDemoCatalog ? 'demo' : 'campus'}{' '}
              {filteredReports.length === 1 ? 'report' : 'reports'}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setShowDemoCatalog((prev) => !prev)}
              className="font-body text-label-md text-light-on-surface-variant hover:text-light-primary underline whitespace-nowrap"
            >
              {showDemoCatalog ? 'Back to real reports' : 'Inspect labeled demo catalog'}
            </button>
            <button
              type="button"
              onClick={clearAll}
              disabled={!hasActiveFilters}
              className="inline-flex items-center gap-1.5 font-body text-label-md text-light-primary hover:underline disabled:opacity-40 whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                filter_alt_off
              </span>
              <span>Clear filters</span>
            </button>
          </div>
        </div>
      </section>

      {showDemoCatalog && (
        <div
          role="note"
          className="rounded-lg bg-light-surface-container-low border border-light-outline-variant/60 px-4 py-3 flex items-center justify-between gap-3"
        >
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Viewing isolated <strong className="text-light-on-surface">Demo Data</strong> examples. Real campus submissions are not mixed with these records.
          </span>
          <button
            type="button"
            onClick={() => setShowDemoCatalog(false)}
            className="font-body text-label-md text-light-primary hover:underline whitespace-nowrap"
          >
            Return to real reports
          </button>
        </div>
      )}

      <section aria-label="Report results">
        {loading && !showDemoCatalog ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((slot) => (
              <div
                key={slot}
                className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 overflow-hidden animate-pulse"
              >
                <div className="w-full h-48 bg-light-surface-container-high" />
                <div className="p-4 flex flex-col gap-2.5">
                  <div className="h-4 w-24 rounded bg-light-surface-container-high" />
                  <div className="h-5 w-44 rounded bg-light-surface-container-high" />
                  <div className="h-3.5 w-36 rounded bg-light-surface-container" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredReports.length === 0 ? (
          <div className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-8 text-center flex flex-col items-center gap-4">
            <div
              className="w-12 h-12 rounded-full bg-light-surface-container-low text-light-primary flex items-center justify-center"
              aria-hidden="true"
            >
              <span className="material-symbols-outlined text-[24px]">search_off</span>
            </div>
            <div className="flex flex-col gap-1 max-w-md">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                {hasActiveFilters
                  ? 'No matching reports found'
                  : 'No reports yet'}
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {hasActiveFilters
                  ? 'Try broadening your search keyword or clearing one or more active filters.'
                  : 'Reports awaiting review are marked Pending Review. Rejected reports and private verification details remain hidden from other users.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearAll}
                  className="px-5 py-2.5 min-h-[40px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container transition-colors"
                >
                  Clear all filters
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate('report-lost')}
                    className="px-5 py-2.5 min-h-[40px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container transition-colors"
                  >
                    Report a Lost Item
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('report-found')}
                    className="px-5 py-2.5 min-h-[40px] rounded-md border border-light-outline-variant text-light-primary font-body text-label-md hover:bg-light-surface-container-low transition-colors"
                  >
                    Report a Found Item
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
            {filteredReports.map((item, idx) => (
              <article
                key={item.id}
                className="h-full rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 overflow-hidden flex flex-col justify-between hover:border-light-primary/50 transition-colors"
              >
                <div>
                  <SafeImage
                    src={item.imageUrl}
                    alt={item.title}
                    className="w-full h-48 object-cover"
                    fallbackIcon={item.type === 'Lost' ? 'search_off' : 'inventory_2'}
                  />
                  <div className="p-4 flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {item.isDemo && <DemoTag />}
                        <ReportTypeTag type={item.type} />
                      </div>
                      <ReportStatusTag status={item.status} />
                    </div>
                    <h2 className="font-headline text-headline-sm text-light-on-surface">
                      {item.title}
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant line-clamp-2">
                      {item.description}
                    </p>
                    <div className="flex flex-col gap-1 text-body-sm text-light-on-surface-variant pt-1">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="material-symbols-outlined text-[16px] shrink-0"
                          aria-hidden="true"
                        >
                          location_on
                        </span>
                        <span>{item.location}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <span
                          className="material-symbols-outlined text-[16px] shrink-0"
                          aria-hidden="true"
                        >
                          calendar_today
                        </span>
                        <span>{formatDisplayDate(item.incidentDate)}</span>
                      </span>
                    </div>
                  </div>
                </div>
                <div className="px-4 pb-4">
                  <button
                    type="button"
                    onClick={() => onOpenReport(item.id, item.isDemo ? item : undefined)}
                    className={`w-full inline-flex items-center justify-center px-4 py-2.5 min-h-[42px] rounded-md font-body text-label-md transition-colors ${
                      idx === 0
                        ? 'bg-light-primary text-light-on-primary hover:bg-light-primary-container'
                        : 'border border-light-outline-variant text-light-primary hover:bg-light-surface-container-low'
                    }`}
                  >
                    View Details
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
};

