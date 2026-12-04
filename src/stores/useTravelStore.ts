import { computed, ref, watch } from "vue";
import { computeStats } from "@/core/geo";
import type {
  BasemapMode,
  LngLat,
  LocationNode,
  TransportFilter,
  TravelMetadata,
  TripItem,
  TripsBundle,
} from "@/types/travel";

const THEME_STORAGE_KEY = "travel_traces_theme";

function getInitialDark(): boolean {
  if (typeof window === "undefined") return false;
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === "dark") return true;
  if (saved === "light") return false;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

const trips = ref<TripItem[]>([]);
const locations = ref<Record<string, LocationNode>>({});
const metadata = ref<TravelMetadata | null>(null);
const isLoading = ref<boolean>(true);
const error = ref<string | null>(null);

const transportFilter = ref<TransportFilter>("ALL");
const yearFilter = ref<"ALL" | number>("ALL");
const searchQuery = ref<string>("");

const selectedTripId = ref<string | null>(null);
const hoveredRouteKey = ref<string | null>(null);
const focusedStopCoord = ref<LngLat | null>(null);

const isPanelCollapsed = ref<boolean>(false);
const isMobileSheetOpen = ref<boolean>(false);
const basemapMode = ref<BasemapMode>("auto");
const showRailOverlay = ref<boolean>(false);
const isDark = ref<boolean>(getInitialDark());

if (typeof document !== "undefined") {
  watch(
    isDark,
    (dark) => {
      document.documentElement.classList.toggle("dark", dark);
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, dark ? "dark" : "light");
      } catch {
        // Ignore storage errors in restricted environments
      }
    },
    { immediate: true }
  );
}

const availableYears = computed<number[]>(() => {
  const set = new Set<number>();
  for (const t of trips.value) set.add(t.year);
  return Array.from(set).sort((a, b) => a - b);
});

const yearTripCounts = computed<Record<number, number>>(() => {
  const counts: Record<number, number> = {};
  for (const t of trips.value) {
    if (transportFilter.value === "FLIGHT" && t.type !== "FLIGHT") continue;
    if (transportFilter.value === "RAIL" && t.type === "FLIGHT") continue;
    counts[t.year] = (counts[t.year] ?? 0) + 1;
  }
  return counts;
});

const filteredTrips = computed<TripItem[]>(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return trips.value.filter((t) => {
    if (transportFilter.value === "FLIGHT" && t.type !== "FLIGHT") return false;
    if (transportFilter.value === "RAIL" && t.type === "FLIGHT") return false;
    if (yearFilter.value !== "ALL" && t.year !== yearFilter.value) return false;
    if (q) {
      const hay =
        `${t.code} ${t.fromId} ${t.fromName} ${t.toId} ${t.toName} ${t.model ?? ""} ${t.seat ?? ""} ${t.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
});

const selectedTrip = computed<TripItem | null>(() => {
  if (!selectedTripId.value) return null;
  return filteredTrips.value.find((t) => t.id === selectedTripId.value) ?? null;
});

const filteredStats = computed(() => computeStats(filteredTrips.value));

const activeLocations = computed<LocationNode[]>(() => {
  const counts = new Map<string, number>();
  for (const t of filteredTrips.value) {
    counts.set(t.fromId, (counts.get(t.fromId) ?? 0) + 1);
    counts.set(t.toId, (counts.get(t.toId) ?? 0) + 1);
  }
  const nodes: LocationNode[] = [];
  for (const [id, visitCount] of counts.entries()) {
    const base = locations.value[id];
    if (base) {
      nodes.push({ ...base, visitCount });
    }
  }
  return nodes;
});

let loadedOnce = false;

async function fetchData(force = false): Promise<void> {
  if (loadedOnce && !force) return;
  try {
    isLoading.value = true;
    error.value = null;

    const [tripsRes, locsRes] = await Promise.all([
      fetch("./data/trips.json"),
      fetch("./data/locations.json"),
    ]);
    if (!tripsRes.ok || !locsRes.ok) {
      throw new Error(`数据加载失败 (${tripsRes.status} / ${locsRes.status})`);
    }
    const bundle: TripsBundle = await tripsRes.json();
    const locsMap: Record<string, LocationNode> = await locsRes.json();

    trips.value = bundle.trips ?? [];
    metadata.value = bundle.metadata ?? null;
    locations.value = locsMap ?? {};
    loadedOnce = true;
  } catch (err: unknown) {
    error.value = err instanceof Error ? err.message : "加载旅行足迹数据失败";
  } finally {
    isLoading.value = false;
  }
}

function selectTrip(id: string | null): void {
  selectedTripId.value = id;
  focusedStopCoord.value = null;
  if (id) {
    isPanelCollapsed.value = false;
  }
}

function focusStop(coord: LngLat): void {
  focusedStopCoord.value = coord;
}

function toggleTheme(): void {
  isDark.value = !isDark.value;
}

function toggleBasemap(): void {
  basemapMode.value = basemapMode.value === "auto" ? "osm" : "auto";
}

function toggleRailOverlay(): void {
  showRailOverlay.value = !showRailOverlay.value;
}

function togglePanelCollapsed(): void {
  isPanelCollapsed.value = !isPanelCollapsed.value;
}

function toggleMobileSheet(): void {
  isMobileSheetOpen.value = !isMobileSheetOpen.value;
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
    isPanelCollapsed,
    isMobileSheetOpen,
    basemapMode,
    showRailOverlay,
    isDark,
    availableYears,
    yearTripCounts,
    filteredTrips,
    selectedTrip,
    filteredStats,
    activeLocations,
    fetchData,
    selectTrip,
    focusStop,
    toggleTheme,
    toggleBasemap,
    toggleRailOverlay,
    togglePanelCollapsed,
    toggleMobileSheet,
  };
}
