import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import GlassSegmented from '../Glass/GlassSegmented'
import GlassSlider from '../Glass/GlassSlider'
import Icon from '../Icon/Icon'
import Modal from '../Modal/Modal'
import { AddOrQuantity } from '../QuantityControls/QuantityControls'
import CustomFoodForm from './CustomFoodForm'
import MyFoodsList from './MyFoodsList'
import { previewHandlers } from './preview'
import { getLocations, getStations, searchMenus } from '../../api/menus'
import { formatMoney, formatNumber, loadDietDefaults, saveDietDefaults } from '../../lib/plan'
import { play, timing } from '../../lib/motion'
import { ALLERGEN_LABELS, ALLERGENS, DIET_LABELS } from '../../lib/tags'
import './AddFoodModal.css'

// "Add food", in three tabs:
//   Search menus: search every dining hall by keyword, or pick a dining hall
//     and browse its menu by station (from the backend). Filters start from
//     the ones saved in Settings, and are listed under the search box, each
//     with a × to remove it.
//   Custom item: enter a food that isn't on a menu.
//   My foods: the custom items entered before, to add again.
// Opened again, it's where it was left: the tab, search, hall, filters and
// place in the list (`saved`, from `onLeave`).

const PAGE_SIZE = 30

const SORTS = [
  { id: 'relevance', label: 'Best match' },
  { id: 'price', label: 'Lowest price' },
  { id: 'calories', label: 'Fewest cal' },
  { id: 'name', label: 'Name' },
]

const DIETS = [
  { id: '', label: 'Any' },
  { id: 'vegetarian', label: 'Vegetarian' },
  { id: 'vegan', label: 'Vegan' },
]

const KINDS = [
  { id: 'all', label: 'All' },
  { id: 'food', label: 'Food' },
  { id: 'drinks', label: 'Drinks' },
]

// The filter sliders' top ends; at 0 they mean "any".
const MAX_PRICE_TOP = 25 // dollars
const MAX_CALORIES_TOP = 1500

// Waits until typing pauses before searching.
function useDebounced(value, delay) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

function openLabel(location) {
  if (location.isOpenNow === true) return 'Open now'
  if (location.isOpenNow === false) return 'Closed'
  return null
}

// A dining hall's icon, name and size: a row in the list, and the header of
// its menu once it's picked.
function HallSummary({ hall }) {
  return (
    <>
      <span className="hall-icon">
        <ForkIcon />
      </span>
      <span className="hall-text">
        <span className="hall-name">{hall.name}</span>
        <span className="hall-detail">
          {hall.stationCount} {hall.stationCount === 1 ? 'station' : 'stations'} · {formatNumber(hall.itemCount)} items
        </span>
      </span>
      {openLabel(hall) && <span className={`hall-open${hall.isOpenNow ? ' is-open' : ''}`}>{openLabel(hall)}</span>}
    </>
  )
}

function ForkIcon() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
      <path
        d="M6 2v5a2 2 0 0 0 4 0V2M8 9v9M14 2c-1.5 1-2 3-2 5s.5 3 2 3v8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        vectorEffect="non-scaling-stroke"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

// Once an item is planned, its button turns into − / count / + / remove.
// Steps are whole servings, like "+ Add".
function FoodRow({ item, planned, onAdd, onDecrease, onRemove, onPreview }) {
  const diet = item.vegan ? 'Vegan' : item.vegetarian ? 'Vegetarian' : null
  const { nutrition } = item
  return (
    <RowWithNotice
      matchedName={item.matchedName}
      {...previewHandlers(onPreview, {
        id: `item:${item.id}`,
        calories: nutrition.calories,
        priceCents: item.priceCents,
        proteinG: nutrition.proteinG,
        carbsG: nutrition.carbsG,
        fatG: nutrition.fatG,
      })}
    >
      <div className="food-main">
        <span className="food-name">{item.name}</span>
        <span className="food-where">
          {item.locationName}
          {item.stationName ? ` · ${item.stationName}` : ''}
        </span>
        <span className="food-tags">
          {diet && <span className="food-tag food-tag-diet">{diet}</span>}
          {item.beverage && <span className="food-tag">Drink</span>}
          {!item.allergensKnown ? (
            <span className="food-tag food-tag-warn">Allergens unknown</span>
          ) : item.allergens.length ? (
            <span className="food-allergens">Contains {item.allergens.map((a) => ALLERGEN_LABELS[a]).join(', ')}</span>
          ) : (
            <span className="food-allergens">No listed allergens</span>
          )}
        </span>
      </div>
      <div className="food-side">
        <span className="food-price">{item.priceCents === null ? 'price unknown' : formatMoney(item.priceCents)}</span>
        <span className="food-cal">
          {item.nutrition.calories === null ? 'cal unknown' : `${formatNumber(item.nutrition.calories)} cal`}
        </span>
      </div>
      <AddOrQuantity
        name={item.name}
        planned={planned}
        onAdd={() => onAdd(item)}
        onDecrease={() => onDecrease(item.id)}
        onRemove={() => onRemove(item.id)}
        increaseLabel={`Add another ${item.name}`}
        addLabel={`Add ${item.name}`}
      />
    </RowWithNotice>
  )
}

// A result found by the HDH website's name (matchedName): the app shows the
// mobile ordering app's name, which is how students order it, so a one-line
// strip across the top of the card says which name the search matched. The
// strip and the row are separate parts of one card, so the row keeps its own
// layout. Other results are just the row.
function RowWithNotice({ matchedName, children, ...handlers }) {
  if (!matchedName)
    return (
      <li className="food-row" {...handlers}>
        {children}
      </li>
    )
  return (
    <li className="food-card" {...handlers}>
      <p className="food-did-you-mean" role="note">
        <Icon name="search" size={14} />
        <span>
          <strong>Did you mean this?</strong> Also called “{matchedName}”
        </span>
      </p>
      <div className="food-row">{children}</div>
    </li>
  )
}

function LoadFailed({ message, onRetry }) {
  return (
    <span className="load-failed">
      <span className="add-food-error">{message}</span>
      <button type="button" className="retry" onClick={onRetry}>
        Retry
      </button>
    </span>
  )
}

const TABS = [
  ['search', 'Search menus'],
  ['custom', 'Custom item'],
  ['mine', 'My foods'],
]

const sameFilters = (a, b) => a.diet === b.diet && [...a.exclude].sort().join() === [...b.exclude].sort().join()

const words = new Intl.ListFormat('en-US', { type: 'disjunction' })

function AddFoodModal({
  saved,
  onLeave,
  dayLabel,
  isToday,
  signedIn,
  plannedServings,
  myFoods,
  onAdd,
  onAddCustom,
  onAddSaved,
  onForgetFood,
  onDecrease,
  onRemove,
  onPreview,
  frame,
  onClosing,
  onClose,
}) {
  const [tab, setTab] = useState(saved?.tab ?? 'search')
  const [defaults, setDefaults] = useState(loadDietDefaults)
  const [locations, setLocations] = useState(null)
  const [locationsError, setLocationsError] = useState('')

  const [text, setText] = useState(saved?.text ?? '')
  const keywords = useDebounced(text.trim(), 250)
  const [location, setLocation] = useState(saved?.location ?? null)
  const [stations, setStations] = useState([])
  const [station, setStation] = useState(saved?.station ?? '')

  const [showFilters, setShowFilters] = useState(false)
  const [diet, setDiet] = useState(saved?.diet ?? defaults.diet)
  const [kind, setKind] = useState(saved?.kind ?? 'all')
  const [maxPrice, setMaxPrice] = useState(saved?.maxPrice ?? 0) // dollars; 0 = any
  const [maxCalories, setMaxCalories] = useState(saved?.maxCalories ?? 0) // 0 = any
  const [exclude, setExclude] = useState(saved?.exclude ?? defaults.exclude)
  const [sort, setSort] = useState(saved?.sort ?? 'relevance')

  // Results and failures remember which search they belong to (`key`), so an
  // answer to an older search is never shown as the answer to the current one.
  const [results, setResults] = useState(saved?.results ?? { key: '', hall: '', items: [], total: 0 })
  const [failure, setFailure] = useState({ key: '', message: '' })
  const [loadingMore, setLoadingMore] = useState(false)
  const request = useRef(null)
  const [attempt, setAttempt] = useState(0) // counts Retry presses

  const body = useRef(null)
  const scroll = useRef(saved?.scroll ?? 0)
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = scroll.current
  }, [])
  const leave = useRef(null)
  useEffect(() => {
    leave.current = () => onLeave({ tab, text, location, station, diet, kind, maxPrice, maxCalories, exclude, sort, results, scroll: scroll.current })
  })
  useEffect(() => () => leave.current(), [])

  useEffect(() => {
    const controller = new AbortController()
    getLocations(controller.signal)
      .then(setLocations)
      .catch((e) => e.name !== 'AbortError' && setLocationsError(e.message))
    return () => controller.abort()
  }, [attempt])

  useEffect(() => {
    if (!location) return undefined
    const controller = new AbortController()
    getStations(location.id, controller.signal)
      .then(setStations)
      .catch(() => {})
    return () => controller.abort()
  }, [location])

  const maxPriceCents = maxPrice > 0 ? Math.round(maxPrice * 100) : ''
  const filterCount = (diet ? 1 : 0) + (kind !== 'all' ? 1 : 0) + (maxPriceCents ? 1 : 0) + (maxCalories ? 1 : 0) + exclude.length
  const searching = Boolean(keywords || location || filterCount)
  const wholeHall = location && !keywords && !station && !filterCount

  const params = useMemo(
    () => ({
      q: keywords,
      location: location?.id ?? '',
      station,
      diet,
      exclude: exclude.join(','),
      beverage: kind === 'drinks' ? 'true' : kind === 'food' ? 'false' : '',
      maxPriceCents,
      maxCalories: maxCalories || '',
      // "Best match" only means something with keywords; otherwise list by name.
      sort: sort === 'relevance' && !keywords ? 'name' : sort,
      limit: PAGE_SIZE,
    }),
    [keywords, location, station, diet, exclude, kind, maxPriceCents, maxCalories, sort],
  )

  const key = JSON.stringify(params)

  const have = useRef(saved?.results.key) // restored results need no new search
  useEffect(() => {
    if (!searching || have.current === key) return undefined
    have.current = null
    const controller = new AbortController()
    request.current = controller
    searchMenus({ ...params, offset: 0 }, controller.signal)
      .then((data) => setResults({ key, hall: params.location, items: data.items, total: data.total }))
      .catch((e) => e.name !== 'AbortError' && setFailure({ key, message: e.message }))
      .finally(() => setLoadingMore(false))
    return () => controller.abort()
  }, [params, key, searching, attempt])

  function retry() {
    setLocationsError('')
    setFailure({ key: '', message: '' })
    setAttempt(attempt + 1)
  }

  function loadMore() {
    const controller = new AbortController()
    request.current?.abort()
    request.current = controller
    setLoadingMore(true)
    searchMenus({ ...params, offset: results.items.length }, controller.signal)
      .then((data) =>
        setResults((current) =>
          current.key === key ? { ...current, items: [...current.items, ...data.items], total: data.total } : current,
        ),
      )
      .catch((e) => e.name !== 'AbortError' && setFailure({ key, message: e.message }))
      .finally(() => setLoadingMore(false))
  }

  // idle | loading | more | error
  const status = failure.key === key ? 'error' : results.key !== key ? 'loading' : loadingMore ? 'more' : 'idle'
  const error = failure.message

  // Picking a dining hall: its row glides up to become the header of its menu.
  const hallHeader = useRef(null)
  const pickedFrom = useRef(null) // where the clicked row was
  useLayoutEffect(() => {
    const from = pickedFrom.current
    pickedFrom.current = null
    if (!from || !hallHeader.current) return
    const to = hallHeader.current.getBoundingClientRect()
    play(
      hallHeader.current,
      [{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: 'none' }],
      timing('sheet'),
    )
  }, [location])

  function pickLocation(next, row = null) {
    pickedFrom.current = row?.getBoundingClientRect() ?? null
    setLocation(next)
    setStation('')
    setStations([])
  }

  function toggleAllergen(key) {
    setExclude((current) => (current.includes(key) ? current.filter((k) => k !== key) : [...current, key]))
  }

  function clearFilters() {
    setDiet('')
    setKind('all')
    setMaxPrice(0)
    setMaxCalories(0)
    setExclude([])
  }

  // The filters that are on, as chips under the search box.
  const active = [
    diet && { id: 'diet', label: DIET_LABELS[diet], remove: () => setDiet('') },
    kind !== 'all' && { id: 'kind', label: kind === 'food' ? 'Food only' : 'Drinks only', remove: () => setKind('all') },
    maxPrice > 0 && { id: 'price', label: `Up to ${formatMoney(maxPrice * 100)}`, remove: () => setMaxPrice(0) },
    maxCalories > 0 && { id: 'calories', label: `Up to ${formatNumber(maxCalories)} cal`, remove: () => setMaxCalories(0) },
    ...exclude.map((key) => ({ id: key, label: `No ${ALLERGEN_LABELS[key].toLowerCase()}`, remove: () => toggleAllergen(key) })),
  ].filter(Boolean)
  // An item is left out when the menu doesn't say what a filter asks about.
  const hidden = [maxPrice > 0 && 'price', maxCalories > 0 && 'calories', exclude.length > 0 && 'allergens', diet && 'diet'].filter(Boolean)
  const current = { diet, exclude }

  function saveAsDefaults() {
    const next = { diet, exclude }
    saveDietDefaults(next)
    setDefaults(next)
  }

  return (
    <Modal title="Add food" className="modal-add-food" placement="side" frame={frame} onClosing={onClosing} onClose={onClose}>
      <div className="add-food-context">
        <span className="add-food-day">{isToday ? `Adding to today · ${dayLabel}` : `Planning ${dayLabel}`}</span>

        <GlassSegmented
          className="add-food-tabs"
          role="tab"
          label="How to add food"
          options={TABS.map(([id, label]) => ({ id, label: id === 'mine' && myFoods.length > 0 ? `${label} (${myFoods.length})` : label }))}
          value={tab}
          onChange={setTab}
        />
      </div>

      {tab === 'custom' && (
        <CustomFoodForm dayLabel={isToday ? 'today' : dayLabel} signedIn={signedIn} onAdd={onAddCustom} onShowMine={() => setTab('mine')} />
      )}

      {tab === 'mine' && (
        <MyFoodsList
          foods={myFoods}
          signedIn={signedIn}
          plannedServings={plannedServings}
          onAdd={onAddSaved}
          onDecrease={onDecrease}
          onRemove={onRemove}
          onPreview={onPreview}
          onForget={onForgetFood}
          onNew={() => setTab('custom')}
        />
      )}

      {tab === 'search' && (
      <>
      <div className="add-food-search">
        <label className="visually-hidden" htmlFor="add-food-q">
          Search every dining hall
        </label>
        <input
          id="add-food-q"
          type="search"
          autoFocus
          autoComplete="off"
          placeholder={location ? `Search ${location.name}` : 'Search every dining hall, e.g. chicken bowl'}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button
          type="button"
          className={`add-food-filter-toggle${showFilters ? ' is-open' : ''}`}
          aria-expanded={showFilters}
          onClick={() => setShowFilters((open) => !open)}
        >
          Filters{filterCount ? ` (${filterCount})` : ''}
        </button>
      </div>

      {showFilters && (
        <div className="add-food-filters" data-scroll-edge>
          <div className="add-food-filter-grid">
            <div className="add-food-filter-item">
              <span className="add-food-filter-name">Diet</span>
              <GlassSegmented label="Diet" options={DIETS} value={diet} onChange={setDiet} />
            </div>
            <div className="add-food-filter-item">
              <span className="add-food-filter-name">Show</span>
              <GlassSegmented label="Show" options={KINDS} value={kind} onChange={setKind} />
            </div>
            <div className="add-food-filter-item">
              <span className="add-food-filter-name">
                Max price <strong>{maxPrice ? formatMoney(maxPrice * 100) : 'Any'}</strong>
              </span>
              <GlassSlider
                value={maxPrice}
                min={0}
                max={MAX_PRICE_TOP}
                step={0.5}
                color="var(--budget)"
                label="Max price in dollars (0 for any)"
                valueText={maxPrice ? formatMoney(maxPrice * 100) : 'Any price'}
                onChange={setMaxPrice}
              />
            </div>
            <div className="add-food-filter-item">
              <span className="add-food-filter-name">
                Max calories <strong>{maxCalories ? `${formatNumber(maxCalories)} cal` : 'Any'}</strong>
              </span>
              <GlassSlider
                value={maxCalories}
                min={0}
                max={MAX_CALORIES_TOP}
                step={50}
                color="var(--cal)"
                label="Max calories (0 for any)"
                valueText={maxCalories ? `${formatNumber(maxCalories)} calories` : 'Any calories'}
                onChange={setMaxCalories}
              />
            </div>
            <div className="add-food-filter-item add-food-filter-wide">
              <span className="add-food-filter-name">Sort by</span>
              <GlassSegmented label="Sort by" options={SORTS} value={sort} onChange={setSort} />
            </div>
          </div>
          <div>
            <p className="add-food-label">Leave out food with</p>
            <div className="add-food-chips">
              {ALLERGENS.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`add-food-chip${exclude.includes(key) ? ' is-on' : ''}`}
                  aria-pressed={exclude.includes(key)}
                  onClick={() => toggleAllergen(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="add-food-filter-links">
            {filterCount > 0 && (
              <button type="button" className="add-food-link" onClick={clearFilters}>
                Clear filters
              </button>
            )}
            {!sameFilters(current, defaults) && (
              <button type="button" className="add-food-link" onClick={saveAsDefaults}>
                Start with these diet and allergen filters next time
              </button>
            )}
          </div>
        </div>
      )}

      {active.length > 0 && !showFilters && (
        <div className="add-food-active" role="group" aria-label="Filters that are on" data-scroll-edge="x">
          {active.map(({ id, label, remove }) => (
            <button key={id} type="button" className="add-food-chip is-on" onClick={remove} aria-label={`Remove filter: ${label}`}>
              {label}
              <Icon name="close" size={12} />
            </button>
          ))}
          {active.length > 1 && (
            <button type="button" className="add-food-link" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      )}

      {location && (
        <div className="add-food-location">
          <div className="hall-header" ref={hallHeader}>
            <HallSummary hall={location} />
            <button type="button" className="add-food-link" onClick={() => pickLocation(null)}>
              ‹ All dining halls
            </button>
          </div>
          <GlassSegmented
            className="is-loose"
            label={`Stations at ${location.name}`}
            options={[
              { id: '', label: `All stations (${location.itemCount})` },
              ...stations.map((s) => ({ id: s.id, label: `${s.name} (${s.itemCount})` })),
            ]}
            value={station}
            onChange={setStation}
          />
        </div>
      )}

      <div className="add-food-body" data-scroll-edge ref={body} onScroll={(event) => (scroll.current = event.currentTarget.scrollTop)}>
        {!searching && (
          <>
            <p className="add-food-label">Where do you want to eat?</p>
            {locationsError && <LoadFailed message={locationsError} onRetry={retry} />}
            {!locations && !locationsError && (
              // Placeholder rows shaped like the dining halls, while they load.
              <ul className="add-food-list skeleton-delayed" aria-busy="true" aria-label="Loading dining halls">
                {[0, 1, 2, 3, 4].map((i) => (
                  <li key={i} className="hall-row hall-skeleton">
                    <span className="skeleton hall-skeleton-icon" style={{ '--i': i }} />
                    <span className="hall-text">
                      <span className="skeleton hall-skeleton-name" style={{ '--i': i }} />
                      <span className="skeleton hall-skeleton-detail" style={{ '--i': i }} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <ul className={`add-food-list${locations ? ' reveal' : ''}`}>
              {(locations ?? []).map((item) => (
                <li key={item.id}>
                  <button type="button" className="hall-row" onClick={(event) => pickLocation(item, event.currentTarget)}>
                    <HallSummary hall={item} />
                    <span className="hall-chevron" aria-hidden="true">
                      ›
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {searching && (
          <>
            {/* A whole hall's count is already in its header (still read out). */}
            <p className={`add-food-status${wholeHall && status === 'idle' ? ' visually-hidden' : ''}`} role="status">
              {status === 'loading' && <span className="shimmer-text">Searching…</span>}
              {status === 'error' && <LoadFailed message={error} onRetry={retry} />}
              {(status === 'idle' || status === 'more') &&
                `${formatNumber(results.total)} ${results.total === 1 ? 'item' : 'items'}${keywords ? ` for “${keywords}”` : ''}${
                  location ? ` at ${location.name}` : ' across all dining halls'
                }`}
            </p>
            {hidden.length > 0 && status !== 'error' && (
              <p className="add-food-note">Items with unknown {words.format(hidden)} are hidden while {active.length > 1 ? 'these filters are' : 'this filter is'} on.</p>
            )}
            {/* Never one hall's food under another's name while the new menu loads. */}
            <ul className={`add-food-list ${location ? 'is-arriving' : 'reveal'}`} key={location?.id ?? 'all'}>
              {(results.hall === (location?.id ?? '') ? results.items : []).map((item) => (
                <FoodRow
                  key={item.id}
                  item={item}
                  planned={plannedServings.get(item.id)}
                  onAdd={onAdd}
                  onDecrease={onDecrease}
                  onRemove={onRemove}
                  onPreview={onPreview}
                />
              ))}
            </ul>
            {status === 'idle' && results.total === 0 && (
              <p className="add-food-empty">
                Nothing matches. Try a different keyword{active.length > 0 ? ' or fewer filters.' : '.'}
                {active.length > 0 && (
                  <button type="button" className="retry" onClick={clearFilters}>
                    Clear filters
                  </button>
                )}
              </p>
            )}
            {results.items.length < results.total && status !== 'loading' && (
              <button type="button" className="add-food-more" onClick={loadMore} disabled={status === 'more'}>
                {status === 'more' ? 'Loading more…' : `Show more (${results.items.length} of ${results.total})`}
              </button>
            )}
          </>
        )}
      </div>
      </>
      )}
    </Modal>
  )
}

export default AddFoodModal
