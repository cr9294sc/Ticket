<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import L from "leaflet";
import { Maximize2, Minus, Plus } from "lucide-vue-next";
import CorridorTripPicker from "@/components/CorridorTripPicker.vue";
import {
  CANVAS_PADDING_RATIO,
  COARSE_CANVAS_TOLERANCE_PX,
  COARSE_HIT_THRESHOLD_PX,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  DIMMED_ROUTE_OPACITY_FACTOR,
  FINE_CANVAS_TOLERANCE_PX,
  FINE_HIT_THRESHOLD_PX,
  MAX_MAP_ZOOM,
  MIN_MAP_ZOOM,
  OSM_MAX_ZOOM,
  RAIL_OVERLAY_MAX_ZOOM,
  RAIL_OVERLAY_OPACITY,
  STOP_PAN_DURATION_S,
  applyRouteDimming,
  createHubMarker,
  createRouteGroupEntry,
  findTripsNearPoint,
  getAllTripsFitOptions,
  getSelectionFitOptions,
  getTripBounds,
  renderSelectedTripLayers,
  type RenderedRouteEntry,
} from "@/components/_mapLayers";
import { useTravelStore } from "@/stores/useTravelStore";
import { isValidLngLat, toLeafletLatLng } from "@/core/geo";
import { groupDirectedRoutes } from "@/core/routes";
import {
  isCoarsePointerDevice,
  isDesktopViewport,
  isMobileViewport,
} from "@/core/viewport";
import type { TripItem } from "@/types/travel";

const store = useTravelStore();
const mapEl = ref<HTMLDivElement | null>(null);

let map: L.Map | null = null;
let canvasRenderer: L.Canvas | null = null;
let baseTileLayer: L.TileLayer | null = null;
let railOverlayLayer: L.TileLayer | null = null;

let routesGroup: L.LayerGroup | null = null;
let hubsGroup: L.LayerGroup | null = null;
let selectionGroup: L.LayerGroup | null = null;

const routeEntries: RenderedRouteEntry[] = [];
let hasFittedInitial = false;

const popoverTrips = ref<TripItem[]>([]);
const popoverAnchor = ref<{ x: number; y: number } | null>(null);
const isDesktop = ref(isDesktopViewport());

function closePopover(): void {
  popoverTrips.value = [];
  popoverAnchor.value = null;
}

function handlePickerSelect(tripId: string): void {
  closePopover();
  store.selectTrip(tripId);
}

function syncBasemap(): void {
  if (!map) return;
  if (!baseTileLayer) {
    baseTileLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
      maxZoom: OSM_MAX_ZOOM,
    }).addTo(map);
    baseTileLayer.bringToBack();
  }

  const pane = map.getPane("tilePane");
  if (pane) {
    pane.classList.remove("osm-muted-light", "osm-muted-dark");
    if (store.basemapMode.value === "auto") {
      pane.classList.add(store.isDark.value ? "osm-muted-dark" : "osm-muted-light");
    }
  }
}

function syncRailOverlay(): void {
  if (!map) return;
  if (store.showRailOverlay.value) {
    if (!railOverlayLayer) {
      railOverlayLayer = L.tileLayer(
        "https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png",
        {
          attribution:
            '&copy; <a href="https://www.openrailwaymap.org/" target="_blank">OpenRailwayMap</a>',
          maxZoom: RAIL_OVERLAY_MAX_ZOOM,
          opacity: RAIL_OVERLAY_OPACITY,
        }
      );
    }
    if (!map.hasLayer(railOverlayLayer)) {
      railOverlayLayer.addTo(map);
    }
  } else if (railOverlayLayer && map.hasLayer(railOverlayLayer)) {
    map.removeLayer(railOverlayLayer);
  }
}

function fitAllTrips({ animate = true }: { animate?: boolean } = {}): void {
  if (!map) return;
  const bounds = L.latLngBounds([]);
  for (const trip of store.filteredTrips.value) {
    if (isValidLngLat(trip.fromCoord)) bounds.extend(toLeafletLatLng(trip.fromCoord));
    if (isValidLngLat(trip.toCoord)) bounds.extend(toLeafletLatLng(trip.toCoord));
  }
  if (!bounds.isValid()) {
    map.setView(DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM, { animate });
    return;
  }
  map.fitBounds(bounds, {
    ...getAllTripsFitOptions(isMobileViewport(), store.isTripListOpen.value),
    animate,
  });
}

function renderRoutesAndHubs(): void {
  const leafletMap = map;
  const activeRoutesGroup = routesGroup;
  const activeHubsGroup = hubsGroup;
  const renderer = canvasRenderer;
  if (!leafletMap || !activeRoutesGroup || !activeHubsGroup || !renderer) return;

  activeRoutesGroup.clearLayers();
  activeHubsGroup.clearLayers();
  routeEntries.length = 0;

  const theme = store.colorTheme.value;
  const dimFactor = store.selectedTrip.value ? DIMMED_ROUTE_OPACITY_FACTOR : 1;
  const groups = groupDirectedRoutes(store.filteredTrips.value);

  for (const group of groups) {
    const entry = createRouteGroupEntry({
      group,
      theme,
      dimFactor,
      leafletMap,
      routesGroup: activeRoutesGroup,
      renderer,
      handlers: {
        onHoverStart: (key) => store.setHoveredRouteKey(key),
        onHoverEnd: (key) => {
          if (store.hoveredRouteKey.value === key) {
            store.setHoveredRouteKey(null);
          }
        },
        getDimFactor: () => (store.selectedTrip.value ? DIMMED_ROUTE_OPACITY_FACTOR : 1),
        hasSelection: () => Boolean(store.selectedTrip.value),
      },
    });
    routeEntries.push(entry);
  }

  for (const node of store.activeLocations.value) {
    if (!isValidLngLat(node.coord)) continue;
    createHubMarker(node, theme, renderer).addTo(activeHubsGroup);
  }

  if (!hasFittedInitial && store.filteredTrips.value.length > 0) {
    hasFittedInitial = true;
    fitAllTrips({ animate: false });
  }
}

function renderSelection({ fitBounds = false }: { fitBounds?: boolean } = {}): void {
  const leafletMap = map;
  const activeSelectionGroup = selectionGroup;
  const renderer = canvasRenderer;
  if (!leafletMap || !activeSelectionGroup || !renderer) return;

  activeSelectionGroup.clearLayers();

  const selected = store.selectedTrip.value;
  applyRouteDimming(routeEntries, selected ? DIMMED_ROUTE_OPACITY_FACTOR : 1);

  if (!selected) return;

  renderSelectedTripLayers({
    trip: selected,
    theme: store.colorTheme.value,
    leafletMap,
    selectionGroup: activeSelectionGroup,
    renderer,
  });

  if (fitBounds) {
    const bounds = getTripBounds(selected);
    if (bounds && bounds.isValid()) {
      leafletMap.fitBounds(
        bounds,
        getSelectionFitOptions(isMobileViewport(), store.isTripListOpen.value)
      );
    }
  }
}

function handleMapClick(ev: L.LeafletMouseEvent): void {
  if (!map) return;

  const thresholdPx = isCoarsePointerDevice() ? COARSE_HIT_THRESHOLD_PX : FINE_HIT_THRESHOLD_PX;
  const matchedTrips = findTripsNearPoint(
    routeEntries,
    { x: ev.layerPoint.x, y: ev.layerPoint.y },
    thresholdPx
  );

  if (matchedTrips.length === 0) {
    closePopover();
    if (store.selectedTripId.value) {
      store.selectTrip(null);
    }
    return;
  }

  if (matchedTrips.length === 1) {
    closePopover();
    store.selectTrip(matchedTrips[0].id);
    return;
  }

  popoverTrips.value = matchedTrips;
  popoverAnchor.value = { x: ev.containerPoint.x, y: ev.containerPoint.y };
}

function handleZoomEnd(): void {
  renderRoutesAndHubs();
  renderSelection({ fitBounds: false });
}

function handleKeydown(ev: KeyboardEvent): void {
  if (ev.key !== "Escape") return;
  if (popoverTrips.value.length > 0 && popoverAnchor.value !== null) {
    closePopover();
  } else if (store.selectedTripId.value) {
    store.selectTrip(null);
  } else if (store.isTripListOpen.value) {
    store.setTripListOpen(false);
  }
}

function handleResize(): void {
  isDesktop.value = isDesktopViewport();
}

onMounted(() => {
  if (!mapEl.value) return;

  map = L.map(mapEl.value, {
    preferCanvas: true,
    zoomControl: false,
    attributionControl: false,
    worldCopyJump: true,
    minZoom: MIN_MAP_ZOOM,
    maxZoom: MAX_MAP_ZOOM,
    maxBounds: [
      [-85, -Infinity],
      [85, Infinity],
    ],
    center: DEFAULT_MAP_CENTER,
    zoom: DEFAULT_MAP_ZOOM,
  });

  L.control.attribution({ position: "bottomright", prefix: false }).addTo(map);

  canvasRenderer = L.canvas({
    padding: CANVAS_PADDING_RATIO,
    tolerance: isCoarsePointerDevice() ? COARSE_CANVAS_TOLERANCE_PX : FINE_CANVAS_TOLERANCE_PX,
  });
  routesGroup = L.layerGroup().addTo(map);
  hubsGroup = L.layerGroup().addTo(map);
  selectionGroup = L.layerGroup().addTo(map);

  syncBasemap();
  syncRailOverlay();
  renderRoutesAndHubs();
  renderSelection({ fitBounds: false });

  map.on("click", handleMapClick);
  map.on("zoomstart", closePopover);
  map.on("zoomend", handleZoomEnd);

  window.addEventListener("keydown", handleKeydown);
  window.addEventListener("resize", handleResize);
});

onUnmounted(() => {
  window.removeEventListener("keydown", handleKeydown);
  window.removeEventListener("resize", handleResize);
  routeEntries.length = 0;
  hasFittedInitial = false;
  routesGroup = null;
  hubsGroup = null;
  selectionGroup = null;
  baseTileLayer = null;
  railOverlayLayer = null;
  canvasRenderer = null;
  map?.remove();
  map = null;
});

watch([store.basemapMode, store.isDark], () => {
  syncBasemap();
  renderRoutesAndHubs();
  renderSelection({ fitBounds: false });
});

watch(store.showRailOverlay, () => {
  syncRailOverlay();
});

watch([store.filteredTrips, store.activeLocations], () => {
  closePopover();
  renderRoutesAndHubs();
  renderSelection({ fitBounds: false });
});

watch(store.selectedTrip, (next, prev) => {
  renderSelection({ fitBounds: next !== null && next.id !== prev?.id });
});

watch(store.focusedStopCoord, (coord) => {
  if (!map || !coord || !isValidLngLat(coord)) return;
  map.panTo(toLeafletLatLng(coord), { animate: true, duration: STOP_PAN_DURATION_S });
});
</script>

<template>
  <div class="relative w-full h-full">
    <div ref="mapEl" class="w-full h-full z-0"></div>

    <CorridorTripPicker
      :trips="popoverTrips"
      :anchor="popoverAnchor"
      :is-desktop="isDesktop"
      @select="handlePickerSelect"
      @close="closePopover"
    />

    <!-- Bottom-right compact zoom & reset controls (elevated above map attribution strip) -->
    <div
      class="fixed bottom-[max(2.35rem,calc(env(safe-area-inset-bottom)+1.95rem))] md:bottom-9 right-[max(0.75rem,env(safe-area-inset-right))] md:right-4 z-[450] flex-col gap-0.5 rounded-2xl apple-glass p-1 transition-opacity duration-200"
      :class="store.isTripListOpen.value || store.selectedTrip.value ? 'hidden md:flex' : 'flex'"
    >
      <button
        type="button"
        title="放大"
        aria-label="放大地图"
        class="apple-press w-8 h-8 flex items-center justify-center rounded-xl text-zinc-800 dark:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10"
        @click="map?.zoomIn()"
      >
        <Plus class="w-4 h-4" :stroke-width="1.75" />
      </button>
      <button
        type="button"
        title="缩小"
        aria-label="缩小地图"
        class="apple-press w-8 h-8 flex items-center justify-center rounded-xl text-zinc-800 dark:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10"
        @click="map?.zoomOut()"
      >
        <Minus class="w-4 h-4" :stroke-width="1.75" />
      </button>
      <div class="h-px bg-black/10 dark:bg-white/10 mx-1.5 my-0.5"></div>
      <button
        type="button"
        title="缩放至全部足迹"
        aria-label="缩放至全部足迹"
        class="apple-press w-8 h-8 flex items-center justify-center rounded-xl text-zinc-800 dark:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10"
        @click="fitAllTrips({ animate: true })"
      >
        <Maximize2 class="w-3.5 h-3.5" :stroke-width="1.75" />
      </button>
    </div>
  </div>
</template>
