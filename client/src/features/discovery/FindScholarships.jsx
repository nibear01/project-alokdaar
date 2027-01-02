/*
 * WHERE THE TASKS ARE IN THIS FILE
 * Ctrl+G, type the number, Enter = go to that line.
 *
 * DRILL 13
 *   "On the Find scholarships page, show the student how many scholarships they have
 *   saved. The number must come from a new API."
 *   lines   124, 241
 *   before  discovery/routes.js
 *   after   discovery/locales: en.json + bn.json
 *
 * If I add lines, these numbers move. Then search for the name, like:  DRILL 13 (1
 */

/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ① Scholarship Discovery & Application
 * FR: FR-DA-01 (search/filter), FR-DA-02 (eligibility per card), FR-DA-07 (states, bn/en)
 * FIGMA: R1-1 Find scholarships (EN), 1.1 Bangla, 1.2 loading + empty
 * API: GET /api/discovery/programs
 * PURPOSE: Search open programmes with filter chips, sort, grid/list view and a
 *          per-card eligibility badge that names the exact failed criterion.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * params                      the filters, kept in the page address
 * filters                     the same filters as sent to the server (district, min_amount, sort ...)
 * searchText                  what is typed in the search box
 * items                       the scholarships shown
 * page                        which page of the list
 * view                        how the cards are laid out (starts as grid)
 * providers                   the list for the provider filter
 * hasFilters                  true = at least one filter is on
 * setParam(), toggleFilter()  change one filter
 * clearAll()                  removes every filter
 */

import { useEffect, useId, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useApi } from '../../common/api/useApi.js';
import { Button, Chip, PageHeader, SearchInput, Select, cx } from '../../common/components/ui.jsx';
import { EmptyState, ErrorState, SkeletonCards } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import Switch from '../../common/components/Switch.jsx';
import SegmentedControl from '../../common/components/SegmentedControl.jsx';
import SkeletonHandoff from '../../common/components/SkeletonHandoff.jsx';
import { formatNumber, formatTaka } from '../../common/lib/format.js';
import { DISTRICTS, districtLabel } from '../../common/lib/districts.js';
import { ProgrammeCard } from './shared.jsx';










// ============================================================================
// SEARCH PAGE WITH FILTERS
// ============================================================================
const PAGE = 12;
const LEVELS = ['hsc', 'diploma', 'undergraduate'];










// CODE SEGMENT 25 - a search page: filters live in the URL, useApi loads again when they change.
export default function FindScholarships() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const eligibleId = useId();
  const [view, setView] = useState('grid');
  const urlSearch = params.get('search') || '';



  // Remembered while the page is open (changing one redraws it): searchText.
  const [searchText, setSearchText] = useState(urlSearch);
  const filterKey = params.toString();
  const [paging, setPaging] = useState({ key: filterKey, page: 1 });
  const page = paging.key === filterKey ? paging.page : 1;
  const [pages, setPages] = useState({ key: filterKey, items: [] });



  // Runs when the page opens and when urlSearch changes.
  useEffect(() => {
    setSearchText(urlSearch);
  }, [urlSearch]);



  // CODE SEGMENT 26 - a new filter: read it from the URL here, add an input below, then the zod schema and
  //          buildOpenProgramsQuery() on the server.
  const filters = {
    search: params.get('search') || undefined,
    eligible: params.get('eligible') || undefined,
    district: params.get('district') || undefined,
    provider_id: params.get('provider_id') || undefined,
    education_level: params.get('education_level') || undefined,
    min_amount: params.get('min_amount') || undefined,
    deadline_within_days: params.get('deadline_within_days') || undefined,
    sort: params.get('sort') || 'deadline',
  };



  // Load the data from the server: GET /api/discovery/programs
  const { data, error, loading, reload } = useApi('/discovery/programs', { ...filters, page, limit: PAGE });




  // DRILL 13 (4 of 5): ask the new API for the number. Uncomment the line below.
  // const { data: savedCount } = useApi('/discovery/bookmarks/count');






  // Runs when the page opens and when data, page, filterKey changes.
  useEffect(() => {
    if (!data?.items || data.page !== page) return;



    setPages((prev) => {
      if (page === 1 || prev.key !== filterKey) {
        return { key: filterKey, items: data.items };
      }
      const seen = new Set(prev.items.map((p) => p.id));
      return { key: filterKey, items: [...prev.items, ...data.items.filter((p) => !seen.has(p.id))] };
    });
  }, [data, page, filterKey]);



  // ==========================================================================
  // CHANGE A FILTER
  // ==========================================================================
  const setParam = (key, value) => {
    const next = new URLSearchParams(params);
    if (value === undefined || value === null || value === '') next.delete(key);
    else next.set(key, String(value));
    setParams(next, { replace: true });
  };



  const toggleFilter = (key, value) => {
    const next = new URLSearchParams(params);
    if (value === undefined || value === null || value === '' || next.get(key) === String(value)) next.delete(key);
    else next.set(key, String(value));
    setParams(next, { replace: true });
  };



  const clearAll = () => { setSearchText(''); setParams({}, { replace: true }); };
  const active = (key, value) => params.get(key) === String(value);
  const hasFilters = ['search', 'eligible', 'district', 'provider_id', 'education_level', 'min_amount', 'deadline_within_days'].some((k) => params.get(k));



  const onSearch = (e) => {
    e.preventDefault();
    setParam('search', searchText.trim() || undefined);
  };



  const items = pages.key === filterKey ? pages.items : [];



  // Keep the last provider list while a new page loads so the dropdown doesn't flicker.
  const [providers, setProviders] = useState([]);



  // Runs when the page opens and when data changes.
  useEffect(() => { if (data?.providers) setProviders(data.providers); }, [data]);



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Find scholarships". */}
      <PageHeader
        title={t('discovery:find.title')}
        subtitle={data ? t('discovery:find.subtitle', { total: formatNumber(data.total), match: formatNumber(data.matching_profile) }) : ' '}
        actions={(
          <>
            {/* Dropdown "Sort": its value is kept in `filters.sort`. */}
            <Select aria-label={t('discovery:find.sort')} value={filters.sort} onChange={(e) => setParam('sort', e.target.value === 'deadline' ? undefined : e.target.value)} className="w-auto rounded-full py-1.5 text-xs">
              <option value="deadline">{t('discovery:find.sortDeadline')}</option>
              <option value="amount">{t('discovery:find.sortAmount')}</option>
              <option value="newest">{t('discovery:find.sortNewest')}</option>
            </Select>



            {/* Tabs: the chosen one is kept in `view`. */}
            <SegmentedControl
              value={view}
              onChange={setView}
              ariaLabel={t('discovery:find.view')}
              options={[['grid', 'grid'], ['list', 'list']].map(([v, icon]) => ({
                value: v,
                label: (
                  <span className="inline-flex items-center gap-1">
                    <Icon name={icon} className="h-3.5 w-3.5" />
                    {t(`discovery:find.${v}`)}
                  </span>
                ),
              }))}
            />
          </>
        )}
      />






      {/* DRILL 13 (5 of 5): show the number. The words are find.savedCount in en.json and bn.json.
          To switch it on: delete these two lines and the last line of this comment.
      {savedCount && (
        <p className="mb-4 text-sm text-muted">
          {t('discovery:find.savedCount', { total: formatNumber(savedCount.total) })}
        </p>
      )}
      */}


      {/* Form. Sending it runs onSearch(). */}
      <form onSubmit={onSearch} className="mb-4 max-w-lg">
        <SearchInput value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder={t('discovery:find.searchPlaceholder')} aria-label={t('discovery:find.searchPlaceholder')} />
      </form>



      {/* CODE SEGMENT 27 - (filters) Filter buttons: "…+", "Closing in 30 days", and a dropdown. */}
      {/* Also copy from this page: active, setParam, eligibleId, toggleFilter, filters, providers. */}
      <div className="mb-3 grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap sm:gap-3">
        <div className="inline-flex items-center gap-2 rounded-full border border-control/40 bg-surface px-3 py-1.5">
          <Switch
            checked={active('eligible', 'true')}
            onChange={(next) => setParam('eligible', next ? 'true' : undefined)}
            labelledBy={eligibleId}
          />
          <span id={eligibleId} className="cursor-pointer text-xs font-semibold text-forest" onClick={() => toggleFilter('eligible', 'true')}>
            {t('discovery:find.eligibleForMe')}
          </span>
        </div>



        <label className="sr-only" htmlFor="district-filter">{t('discovery:find.district')}</label>



        {/* Dropdown. */}
        <select
          id="district-filter"
          value={filters.district || ''}
          onChange={(e) => setParam('district', e.target.value || undefined)}
          className={cx('min-h-[36px] w-full min-w-0 rounded-full border sm:w-auto px-3 py-1.5 text-xs font-medium', filters.district ? 'border-leaf/40 bg-sage-soft' : 'border-control/60 bg-surface')}
        >
          <option value="">{t('discovery:find.anyDistrict')}</option>



          {/* One option for every item in `DISTRICTS`. */}
          {DISTRICTS.map((d) => <option key={d.name} value={d.name}>{districtLabel(d.name, i18n.language)}</option>)}
        </select>



        <label className="sr-only" htmlFor="provider-filter">{t('discovery:find.provider')}</label>



        <select
          id="provider-filter"
          value={filters.provider_id || ''}
          onChange={(e) => setParam('provider_id', e.target.value || undefined)}
          className={cx('min-h-[36px] w-full min-w-0 rounded-full border sm:w-auto px-3 py-1.5 text-xs font-medium', filters.provider_id ? 'border-leaf/40 bg-sage-soft' : 'border-control/60 bg-surface')}
        >
          <option value="">{t('discovery:find.anyProvider')}</option>



          {/* One option for every item in `providers`. */}
          {providers.map((p) => <option key={p.id} value={p.id}>{p.name} ({formatNumber(p.open_programs)})</option>)}
        </select>



        <label className="sr-only" htmlFor="level-filter">{t('discovery:records.level')}</label>



        <select
          id="level-filter"
          value={filters.education_level || ''}
          onChange={(e) => setParam('education_level', e.target.value || undefined)}
          className={cx('min-h-[36px] w-full min-w-0 rounded-full border sm:w-auto px-3 py-1.5 text-xs font-medium', filters.education_level ? 'border-leaf/40 bg-sage-soft' : 'border-control/60 bg-surface')}
        >
          <option value="">{t('discovery:find.anyLevel')}</option>



          {/* One option for every item in `LEVELS`. */}
          {LEVELS.map((lvl) => <option key={lvl} value={lvl}>{t(`discovery:level.${lvl}`)}</option>)}
        </select>



        <Chip className="justify-center" active={active('min_amount', 10000)} onClick={() => toggleFilter('min_amount', 10000)}>{t('discovery:find.minAmount', { amount: formatTaka(10000) })}</Chip>
        <Chip className="justify-center" active={active('deadline_within_days', 30)} onClick={() => toggleFilter('deadline_within_days', 30)}>{t('discovery:find.closing30')}</Chip>
      </div>
      {/* END OF COPY (filters) */}



      {/* Filter buttons: "Eligible for me", "…+", "Closing in 30 days", "Clear all". Only if `hasFilters`. */}
      {hasFilters && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {filters.search && <Chip active onClick={() => { setSearchText(''); setParam('search', undefined); }}>{filters.search} <Icon name="x" className="h-3 w-3" /></Chip>}
          {filters.eligible && <Chip active onClick={() => setParam('eligible', undefined)}>{t('discovery:find.eligibleForMe')} <Icon name="x" className="h-3 w-3" /></Chip>}
          {filters.district && <Chip active onClick={() => setParam('district', undefined)}>{districtLabel(filters.district, i18n.language)} <Icon name="x" className="h-3 w-3" /></Chip>}
          {filters.provider_id && <Chip active onClick={() => setParam('provider_id', undefined)}>{providers.find((p) => String(p.id) === String(filters.provider_id))?.name || filters.provider_id} <Icon name="x" className="h-3 w-3" /></Chip>}
          {filters.education_level && <Chip active onClick={() => setParam('education_level', undefined)}>{t(`discovery:level.${filters.education_level}`)} <Icon name="x" className="h-3 w-3" /></Chip>}
          {filters.min_amount && <Chip active onClick={() => setParam('min_amount', undefined)}>{t('discovery:find.minAmount', { amount: formatTaka(Number(filters.min_amount)) })} <Icon name="x" className="h-3 w-3" /></Chip>}
          {filters.deadline_within_days && <Chip active onClick={() => setParam('deadline_within_days', undefined)}>{t('discovery:find.closing30')} <Icon name="x" className="h-3 w-3" /></Chip>}
          <Chip onClick={clearAll}>{t('actions.clearAll')} <Icon name="x" className="h-3 w-3" /></Chip>
        </div>
      )}



      {/* Loading failed: show the error and a "try again" button. */}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && !loading && data && items.length === 0 && (
        <EmptyState
          title={t('discovery:find.emptyTitle')}
          body={t('discovery:find.emptyBody')}
          action={<Button variant="outline" onClick={clearAll}>{t('discovery:find.resetFilters')}</Button>}
        />
      )}



      {/* Still loading: show grey placeholders. */}
      {!error && (items.length > 0 || loading) && (
        <SkeletonHandoff loading={loading && items.length === 0} skeleton={<SkeletonCards count={6} variant="scholarship" />}>
          <div className={view === 'grid' ? 'grid gap-5 sm:grid-cols-2 xl:grid-cols-3' : 'space-y-3'}>
            {items.map((p) => <ProgrammeCard key={p.id} program={p} view={view} />)}
          </div>



          {/* Button "Show more (… of …)". Only if `data && data.total > items.length`. */}
          {data && data.total > items.length && (
            <div className="mt-8 text-center">
              <Button variant="outline" loading={loading} onClick={() => setPaging({ key: filterKey, page: page + 1 })}>
                {t('discovery:find.loadMore', { shown: formatNumber(items.length), total: formatNumber(data.total) })}
              </Button>
            </div>
          )}
        </SkeletonHandoff>
      )}
    </>
  );
}
