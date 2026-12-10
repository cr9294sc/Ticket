import { computed, readonly, ref, shallowRef, watch } from "vue";
import { computeStats } from "@/core/geo";
import type { ColorTheme } from "@/core/routes";
import { parseLocationsMap, parseTripsBundle } from "@/core/validation";
import type {
  BasemapMode,
  LngLat,
  LocationNode,
  TransportFilter,
  TravelMetadata,
  TripItem,
} from "@/types/travel";

function getSystemDark(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

function matchesTransportFilter(trip: TripItem, filter: TransportFilter): boolean {
  if (filter === "FLIGHT") return trip.type === "FLIGHT";
  if (filter === "RAIL") return trip.type !== "FLIGHT";
  return true;
}

const _trips = shallowRef<TripItem[]>([]);
const _locations = shallowRef<Record<string, LocationNode>>({});
const _metadata = shallowRef<TravelMetadata | null>(null);
const _isLoading = ref<boolean>(true);
const _error = ref<string | null>(null);

const _transportFilter = ref<TransportFilter>("ALL");
const _yearFilter = ref<"ALL" | number>("ALL");
const _searchQuery = ref<string>("");

const _selectedTripId = ref<string | null>(null);
const _hoveredRouteKey = ref<string | null>(null);
const _focusedStopCoord = ref<LngLat | null>(null);

const _isTripListOpen = ref<boolean>(false);
const _basemapMode = ref<BasemapMode>("auto");
const _showRailOverlay = ref<boolean>(false);
const _isDark = ref<boolean>(getSystemDark());

let themeInitialized = false;

function initThemeSync(): void {
  if (themeInitialized || typeof document === "undefined") return;
  themeInitialized = true;

  watch(
    _isDark,
    (dark) => {
      document.documentElement.classList.toggle("dark", dark);
    },
    { immediate: true }
  );

  if (typeof window !== "undefined" && window.matchMedia) {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemThemeChange = (ev: MediaQueryListEvent) => {
      _isDark.value = ev.matches;
    };
    media.addEventListener("change", onSystemThemeChange);
  }
}

initThemeSync();

// Shallow-readonly computed views prevent external mutation while preserving nested LngLat tuple types.
const trips = computed<TripItem[]>(() => _trips.value);
const locations = computed<Record<string, LocationNode>>(() => _locations.value);
const metadata = computed<TravelMetadata | null>(() => _metadata.value);
const focusedStopCoord = computed<LngLat | null>(() => _focusedStopCoord.value);

const isLoading = readonly(_isLoading);
const error = readonly(_error);
const transportFilter = readonly(_transportFilter);
const yearFilter = readonly(_yearFilter);
const searchQuery = readonly(_searchQuery);
const selectedTripId = readonly(_selectedTripId);
const hoveredRouteKey = readonly(_hoveredRouteKey);
const isTripListOpen = readonly(_isTripListOpen);
const basemapMode = readonly(_basemapMode);
const showRailOverlay = readonly(_showRailOverlay);
const isDark = readonly(_isDark);
const colorTheme = computed<ColorTheme>(() => (_isDark.value ? "dark" : "light"));

const availableYears = computed<number[]>(() => {
  const yearSet = new Set<number>();
  for (const trip of _trips.value) yearSet.add(trip.year);
  return Array.from(yearSet).sort((a, b) => a - b);
});

const yearTripCounts = computed<Record<number, number>>(() => {
  const counts: Record<number, number> = {};
  for (const trip of _trips.value) {
    if (!matchesTransportFilter(trip, _transportFilter.value)) continue;
    counts[trip.year] = (counts[trip.year] ?? 0) + 1;
  }
  return counts;
});

const filteredTrips = computed<TripItem[]>(() => {
  const normalizedQuery = _searchQuery.value.trim().toLowerCase();
  return _trips.value.filter((trip) => {
    if (!matchesTransportFilter(trip, _transportFilter.value)) return false;
    if (_yearFilter.value !== "ALL" && trip.year !== _yearFilter.value) return false;
    if (normalizedQuery) {
      const searchableText =
        `${trip.code} ${trip.fromId} ${trip.fromName} ${trip.toId} ${trip.toName} ${trip.model ?? ""} ${trip.seat ?? ""} ${trip.notes}`.toLowerCase();
      if (!searchableText.includes(normalizedQuery)) return false;
    }
    return true;
  });
});

const selectedTrip = computed<TripItem | null>(() => {
  if (!_selectedTripId.value) return null;
  return filteredTrips.value.find((trip) => trip.id === _selectedTripId.value) ?? null;
});

const filteredStats = computed(() => computeStats(filteredTrips.value));

const activeLocations = computed<LocationNode[]>(() => {
  const counts = new Map<string, number>();
  for (const trip of filteredTrips.value) {
    counts.set(trip.fromId, (counts.get(trip.fromId) ?? 0) + 1);
    counts.set(trip.toId, (counts.get(trip.toId) ?? 0) + 1);
  }
  const nodes: LocationNode[] = [];
  for (const [id, visitCount] of counts.entries()) {
    const locationNode = _locations.value[id];
    if (locationNode) {
      nodes.push({ ...locationNode, visitCount });
    }
  }
  return nodes;
});

let loadedOnce = false;
let activeController: AbortController | null = null;
let requestSeq = 0;

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

async function fetchData({ force = false }: { force?: boolean } = {}): Promise<void> {
  if (loadedOnce && !force) return;

  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;
  const seq = ++requestSeq;

  try {
    _isLoading.value = true;
    _error.value = null;

    const [tripsRes, locsRes] = await Promise.all([
      fetch("./data/trips.json", { signal: controller.signal }),
      fetch("./data/locations.json", { signal: controller.signal }),
    ]);
    if (seq !== requestSeq) return;

    if (!tripsRes.ok || !locsRes.ok) {
      throw new Error(`数据加载失败 (${tripsRes.status} / ${locsRes.status})`);
    }
    const [rawBundle, rawLocations]: [unknown, unknown] = await Promise.all([
      tripsRes.json(),
      locsRes.json(),
    ]);
    if (seq !== requestSeq) return;

    const bundle = parseTripsBundle(rawBundle);
    const locsMap = parseLocationsMap(rawLocations);

    _trips.value = bundle.trips;
    _metadata.value = bundle.metadata;
    _locations.value = locsMap;
    loadedOnce = true;
  } catch (err: unknown) {
    if (seq !== requestSeq || isAbortError(err)) return;
    _error.value = err instanceof Error ? err.message : "加载旅行足迹数据失败";
  } finally {
    if (seq === requestSeq) {
      if (activeController === controller) {
        activeController = null;
      }
      _isLoading.value = false;
    }
  }
}

function selectTrip(id: string | null): void {
  _selectedTripId.value = id;
  _focusedStopCoord.value = null;
}

function focusStop(coord: LngLat): void {
  _focusedStopCoord.value = coord;
}

function setTransportFilter(filter: TransportFilter): void {
  _transportFilter.value = filter;
}

function setYearFilter(year: "ALL" | number): void {
  _yearFilter.value = year;
}

function setSearchQuery(query: string): void {
  _searchQuery.value = query;
}

function setHoveredRouteKey(key: string | null): void {
  _hoveredRouteKey.value = key;
}

function setTripListOpen(open: boolean): void {
  _isTripListOpen.value = open;
}

function clearError(): void {
  _error.value = null;
}

function resetFilters(): void {
  _transportFilter.value = "ALL";
  _yearFilter.value = "ALL";
  _searchQuery.value = "";
}

function toggleBasemap(): void {
  _basemapMode.value = _basemapMode.value === "auto" ? "osm" : "auto";
}

function toggleRailOverlay(): void {
  _showRailOverlay.value = !_showRailOverlay.value;
}

function toggleTripList(): void {
  _isTripListOpen.value = !_isTripListOpen.value;
}

export function useTravelStore() {
  return {
    trips,
    locations,
    metadata,
    isLoading,
    error,
    transportFilter,
    yearFilter,
    searchQuery,
    selectedTripId,
    hoveredRouteKey,
    focusedStopCoord,
    isTripListOpen,
    basemapMode,
    showRailOverlay,
    isDark,
    colorTheme,
    availableYears,
    yearTripCounts,
    filteredTrips,
    selectedTrip,
    filteredStats,
    activeLocations,
    fetchData,
    selectTrip,
    focusStop,
    setTransportFilter,
    setYearFilter,
    setSearchQuery,
    setHoveredRouteKey,
    setTripListOpen,
    clearError,
    resetFilters,
    toggleBasemap,
    toggleRailOverlay,
    toggleTripList,
  };
}
