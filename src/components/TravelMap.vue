<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import L from "leaflet";
import { Maximize2, Minus, Plus, X } from "lucide-vue-next";
import { useTravelStore } from "@/stores/useTravelStore";
import { useSheetDismiss } from "@/composables/useSheetDismiss";
import { formatDistance, greatCircleArc, isValidLngLat, toLeafletLatLng } from "@/core/geo";
import {
  computeArrowChevrons,
  getHeatRouteStyle,
  getLaneOffsetPx,
  getRouteDashArray,
  getRoutePalette,
  getTripShortLabel,
  groupDirectedRoutes,
  offsetScreenPolyline,
  pointToPolylineDistPx,
  type DirectedRouteGroup,
  type HeatRouteStyle,
  type ScreenPoint,
} from "@/core/routes";
import type { TripItem, TripType } from "@/types/travel";

const store = useTravelStore();
const mapEl = ref<HTMLDivElement | null>(null);

let map: L.Map | null = null;
let canvasRenderer: L.Canvas | null = null;
let baseTileLayer: L.TileLayer | null = null;
let railOverlayLayer: L.TileLayer | null = null;

let routesGroup: L.LayerGroup | null = null;
let hubsGroup: L.LayerGroup | null = null;
let selectionGroup: L.LayerGroup | null = null;

interface RenderedRouteEntry {
  group: DirectedRouteGroup;
  style: HeatRouteStyle;
  haloPolylines: L.Polyline[];
  corePolylines: L.Polyline[];
  filamentPolylines: L.Polyline[];
  arrowPolylines: L.Polyline[];
  offsetScreenSegments: ScreenPoint[][];
}

const routeEntries: RenderedRouteEntry[] = [];
let hasFittedInitial = false;

// Corridor click popover (desktop) / sheet (mobile) state
const popoverTrips = ref<TripItem[]>([]);
const popoverAnchor = ref<{ x: number; y: number } | null>(null);
const popoverModeFilter = ref<"ALL" | TripType>("ALL");
const isDesktop = ref(typeof window !== "undefined" ? window.innerWidth >= 768 : true);

const isPopoverOpen = computed(() => popoverTrips.value.length > 0 && popoverAnchor.value !== null);

const {
  sheetStyle: pickerSheetStyle,
  onTouchStart: onPickerTouchStart,
  onTouchMove: onPickerTouchMove,
  onTouchEnd: onPickerTouchEnd,
} = useSheetDismiss(closePopover);

const popoverAvailableTypes = computed<TripType[]>(() => {
  const seen = new Set<TripType>();
  for (const t of popoverTrips.value) seen.add(t.type);
  const order: TripType[] = ["HSR", "INTERCITY", "TRAIN", "FLIGHT"];
  return order.filter((t) => seen.has(t));
});

const visiblePopoverTrips = computed<TripItem[]>(() => {
  if (popoverModeFilter.value === "ALL") return popoverTrips.value;
  return popoverTrips.value.filter((t) => t.type === popoverModeFilter.value);
});

const popoverPositionStyle = computed<Record<string, string>>(() => {
  if (!popoverAnchor.value || typeof window === "undefined") {
    const empty: Record<string, string> = {};
    return empty;
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const panelW = Math.min(320, vw - 24);
  const panelMaxH = 340;
  let left = popoverAnchor.value.x + 14;
  if (left + panelW > vw - 12) {
    left = Math.max(12, popoverAnchor.value.x - panelW - 14);
  }
  let top = popoverAnchor.value.y - 36;
  if (top + panelMaxH > vh - 16) {
    top = Math.max(16, vh - panelMaxH - 16);
  }
  top = Math.max(16, top);
  return {
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
    width: `${panelW}px`,
  };
});

const pickerContainerStyle = computed<Record<string, string>>(() => {
  if (!isDesktop.value) {
    return pickerSheetStyle.value;
  }
  return popoverPositionStyle.value;
});

function closePopover(): void {
  popoverTrips.value = [];
  popoverAnchor.value = null;
  popoverModeFilter.value = "ALL";
}

function pickPopoverTrip(trip: TripItem): void {
  closePopover();
  store.selectTrip(trip.id);
}

function createTooltipElement(title: string, subtitle?: string): HTMLDivElement {
  const container = document.createElement("div");
  const titleEl = document.createElement("div");
  titleEl.className = "font-semibold";
  titleEl.textContent = title;
  container.appendChild(titleEl);

  if (subtitle) {
    const subEl = document.createElement("div");
    subEl.className = "text-[11px] opacity-75";
    subEl.textContent = subtitle;
    container.appendChild(subEl);
  }
  return container;
}

function typeDotColor(type: TripType): string {
  return getRoutePalette(type, store.isDark.value).base;
}

function syncBasemap(): void {
  if (!map) return;
  if (!baseTileLayer) {
    baseTileLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
      maxZoom: 19,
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
          maxZoom: 18,
          opacity: 0.72,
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

function tripBounds(trip: TripItem): L.LatLngBounds | null {
  const pts: [number, number][] = [];
  if (trip.type === "FLIGHT") {
    const parts = greatCircleArc(trip.fromCoord, trip.toCoord);
    for (const part of parts) {
      for (const c of part) pts.push(toLeafletLatLng(c));
    }
  } else if (trip.path && trip.path.length >= 2) {
    for (const c of trip.path) pts.push(toLeafletLatLng(c));
  } else {
    pts.push(toLeafletLatLng(trip.fromCoord), toLeafletLatLng(trip.toCoord));
  }
  return pts.length ? L.latLngBounds(pts) : null;
}

function fitAllTrips(animate = true): void {
  if (!map) return;
  const bounds = L.latLngBounds([]);
  for (const t of store.filteredTrips.value) {
    if (isValidLngLat(t.fromCoord)) bounds.extend(toLeafletLatLng(t.fromCoord));
    if (isValidLngLat(t.toCoord)) bounds.extend(toLeafletLatLng(t.toCoord));
  }
  if (!bounds.isValid()) {
    map.setView([35.0, 105.0], 4, { animate });
    return;
  }
  const isMobile = typeof window !== "undefined" && window.innerWidth < 768;
  map.fitBounds(bounds, {
    paddingTopLeft: isMobile ? [24, 96] : [320, 72],
    paddingBottomRight: isMobile
      ? [24, 150]
      : [store.isTripListOpen.value ? 344 : 52, 86],
    maxZoom: 7,
    animate,
  });
}

function renderRoutesAndHubs(): void {
  if (!map || !routesGroup || !hubsGroup || !canvasRenderer) return;
  routesGroup.clearLayers();
  hubsGroup.clearLayers();
  routeEntries.length = 0;

  const dark = store.isDark.value;
  const hasSelection = Boolean(store.selectedTrip.value);
  const dimFactor = hasSelection ? 0.2 : 1;
  const groups = groupDirectedRoutes(store.filteredTrips.value);

  for (const group of groups) {
    const style = getHeatRouteStyle(group.type, group.count, dark);
    const laneOffset = getLaneOffsetPx(group.type);
    const haloPolylines: L.Polyline[] = [];
    const corePolylines: L.Polyline[] = [];
    const filamentPolylines: L.Polyline[] = [];
    const arrowPolylines: L.Polyline[] = [];
    const offsetScreenSegments: ScreenPoint[][] = [];

    const latestTrip = [...group.trips].sort((a, b) => b.date.localeCompare(a.date))[0];
    const tooltipEl = createTooltipElement(
      `${getTripShortLabel(group.type)} · ${group.fromName} → ${group.toName}`,
      `共 ${group.count} 次行程 · 最近 ${latestTrip?.date ?? ""} · ${Math.round(latestTrip?.distanceKm ?? 0).toLocaleString("zh-CN")} km`
    );

    for (const seg of group.baseSegments) {
      const screenPts: ScreenPoint[] = seg.map((c) => {
        const pt = map!.latLngToLayerPoint(toLeafletLatLng(c));
        return { x: pt.x, y: pt.y };
      });
      const offsetPts = offsetScreenPolyline(screenPts, laneOffset);
      offsetScreenSegments.push(offsetPts);

      const latlngs = offsetPts.map((p) => map!.layerPointToLatLng(L.point(p.x, p.y)));

      if (style.haloWeight > 0) {
        const halo = L.polyline(latlngs, {
          color: style.haloColor,
          weight: style.haloWeight,
          opacity: style.haloOpacity * dimFactor,
          renderer: canvasRenderer,
          interactive: false,
          lineCap: "round",
          lineJoin: "round",
        }).addTo(routesGroup);
        haloPolylines.push(halo);
      }

      const core = L.polyline(latlngs, {
        color: style.color,
        weight: style.coreWeight,
        opacity: style.coreOpacity * dimFactor,
        dashArray: getRouteDashArray(group.type),
        renderer: canvasRenderer,
        interactive: true,
        lineCap: "round",
        lineJoin: "round",
      });

      core.bindTooltip(tooltipEl, {
        sticky: true,
        direction: "top",
        offset: [0, -8],
        className: "travel-tooltip",
      });

      core.on("mouseover", () => {
        store.setHoveredRouteKey(group.key);
        if (!store.selectedTrip.value) {
          for (const p of corePolylines) {
            p.setStyle({ weight: style.coreWeight + 1.3, opacity: 1 });
          }
        }
      });

      core.on("mouseout", () => {
        if (store.hoveredRouteKey.value === group.key) {
          store.setHoveredRouteKey(null);
        }
        const activeDim = store.selectedTrip.value ? 0.2 : 1;
        for (const p of corePolylines) {
          p.setStyle({
            weight: style.coreWeight,
            opacity: style.coreOpacity * activeDim,
          });
        }
      });

      core.addTo(routesGroup);
      corePolylines.push(core);

      if (style.filamentWeight > 0) {
        const filament = L.polyline(latlngs, {
          color: style.filamentColor,
          weight: style.filamentWeight,
          opacity: style.filamentOpacity * dimFactor,
          renderer: canvasRenderer,
          interactive: false,
          lineCap: "round",
          lineJoin: "round",
        }).addTo(routesGroup);
        filamentPolylines.push(filament);
      }

      // Directional chevron arrows along offset lane
      const chevrons = computeArrowChevrons(offsetPts, style.coreWeight);
      for (const chev of chevrons) {
        const chevLatLngs = chev.map((p) => map!.layerPointToLatLng(L.point(p.x, p.y)));
        const arrow = L.polyline(chevLatLngs, {
          color: style.filamentWeight > 0 ? style.filamentColor : style.color,
          weight: Math.max(1.5, Math.min(2.3, style.coreWeight * 0.58)),
          opacity: Math.min(1, (style.coreOpacity + 0.1) * dimFactor),
          renderer: canvasRenderer,
          interactive: false,
          lineCap: "round",
          lineJoin: "round",
        }).addTo(routesGroup);
        arrowPolylines.push(arrow);
      }
    }

    routeEntries.push({
      group,
      style,
      haloPolylines,
      corePolylines,
      filamentPolylines,
      arrowPolylines,
      offsetScreenSegments,
    });
  }

  for (const node of store.activeLocations.value) {
    if (!isValidLngLat(node.coord)) continue;
    const isAirport = node.kind === "airport";
    const radius = Math.min(7.2, 3.4 + Math.sqrt(node.visitCount) * 0.85);
    const fill = isAirport
      ? dark
        ? "#38BDF8"
        : "#007AFF"
      : dark
        ? "#FF9F0A"
        : "#F97316";

    const marker = L.circleMarker(toLeafletLatLng(node.coord), {
      renderer: canvasRenderer,
      radius,
      color: dark ? "#18181b" : "#ffffff",
      weight: 1.5,
      fillColor: fill,
      fillOpacity: 0.94,
    });

    marker.bindTooltip(
      createTooltipElement(
        node.name,
        `${isAirport ? "机场" : "火车站"} · 到访 ${node.visitCount} 次`
      ),
      { direction: "top", offset: [0, -6], className: "travel-tooltip" }
    );
    marker.addTo(hubsGroup);
  }

  if (!hasFittedInitial && store.filteredTrips.value.length > 0) {
    hasFittedInitial = true;
    fitAllTrips(false);
  }
}

function renderSelection(shouldFitBounds = false): void {
  if (!map || !selectionGroup || !canvasRenderer) return;
  selectionGroup.clearLayers();

  const selected = store.selectedTrip.value;
  const dark = store.isDark.value;
  const dimFactor = selected ? 0.18 : 1;

  for (const entry of routeEntries) {
    for (const poly of entry.haloPolylines) {
      poly.setStyle({ opacity: entry.style.haloOpacity * dimFactor });
    }
    for (const poly of entry.corePolylines) {
      poly.setStyle({
        weight: entry.style.coreWeight,
        opacity: entry.style.coreOpacity * dimFactor,
      });
    }
    for (const poly of entry.filamentPolylines) {
      poly.setStyle({ opacity: entry.style.filamentOpacity * dimFactor });
    }
    for (const poly of entry.arrowPolylines) {
      poly.setStyle({
        opacity: Math.min(1, (entry.style.coreOpacity + 0.1) * dimFactor),
      });
    }
  }

  if (!selected) return;

  const palette = getRoutePalette(selected.type, dark);
  const laneOffset = getLaneOffsetPx(selected.type);
  const segments =
    selected.type === "FLIGHT"
      ? greatCircleArc(selected.fromCoord, selected.toCoord)
      : selected.path && selected.path.length >= 2
        ? [selected.path]
        : [[selected.fromCoord, selected.toCoord]];

  for (const seg of segments) {
    const screenPts: ScreenPoint[] = seg.map((c) => {
      const pt = map!.latLngToLayerPoint(toLeafletLatLng(c));
      return { x: pt.x, y: pt.y };
    });
    const offsetPts = offsetScreenPolyline(screenPts, laneOffset);
    const latlngs = offsetPts.map((p) => map!.layerPointToLatLng(L.point(p.x, p.y)));

    // Soft glow underlay
    L.polyline(latlngs, {
      color: palette.halo,
      weight: 10,
      opacity: dark ? 0.34 : 0.25,
      renderer: canvasRenderer,
      interactive: false,
      lineCap: "round",
      lineJoin: "round",
    }).addTo(selectionGroup);

    // Crisp foreground highlight
    L.polyline(latlngs, {
      color: palette.hot,
      weight: 4.2,
      opacity: 1,
      dashArray: getRouteDashArray(selected.type),
      renderer: canvasRenderer,
      interactive: false,
      lineCap: "round",
      lineJoin: "round",
    }).addTo(selectionGroup);

    // Bright directional arrows
    const chevrons = computeArrowChevrons(offsetPts, 4.5);
    for (const chev of chevrons) {
      const chevLatLngs = chev.map((p) => map!.layerPointToLatLng(L.point(p.x, p.y)));
      L.polyline(chevLatLngs, {
        color: palette.filament,
        weight: 2.2,
        opacity: 0.95,
        renderer: canvasRenderer,
        interactive: false,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(selectionGroup);
    }
  }

  if (selected.type !== "FLIGHT" && selected.stops && selected.stops.length > 0) {
    selected.stops.forEach((stop, idx) => {
      if (!isValidLngLat(stop.coord)) return;
      const isEndpoint = idx === 0 || idx === selected.stops!.length - 1;
      const marker = L.circleMarker(toLeafletLatLng(stop.coord), {
        renderer: canvasRenderer!,
        radius: isEndpoint ? 6.5 : 4,
        color: isEndpoint ? (dark ? "#ffffff" : "#18181b") : palette.hot,
        weight: isEndpoint ? 2.2 : 2,
        fillColor: isEndpoint ? palette.hot : dark ? "#18181b" : "#ffffff",
        fillOpacity: 1,
      });

      const timeStr =
        idx === 0
          ? `始发 ${stop.dep}`
          : idx === selected.stops!.length - 1
            ? `终到 ${stop.arr}`
            : `${stop.arr || "-"} / ${stop.dep || "-"}`;
      const stationLabel = stop.name.endsWith("站") ? stop.name : `${stop.name}站`;
      marker.bindTooltip(
        createTooltipElement(
          stationLabel,
          `${timeStr}${stop.km ? ` · ${stop.km} km` : ""}`
        ),
        { direction: "top", offset: [0, -6], className: "travel-tooltip" }
      );
      marker.addTo(selectionGroup!);
    });
  } else {
    for (const [coord, label] of [
      [selected.fromCoord, selected.fromName],
      [selected.toCoord, selected.toName],
    ] as const) {
      if (!isValidLngLat(coord)) continue;
      L.circleMarker(toLeafletLatLng(coord), {
        renderer: canvasRenderer,
        radius: 6.5,
        color: dark ? "#ffffff" : "#18181b",
        weight: 2.2,
        fillColor: palette.hot,
        fillOpacity: 1,
      })
        .bindTooltip(createTooltipElement(label), {
          direction: "top",
          offset: [0, -6],
          className: "travel-tooltip",
        })
        .addTo(selectionGroup);
    }
  }

  if (shouldFitBounds) {
    const bounds = tripBounds(selected);
    if (bounds && bounds.isValid()) {
      const isMobile = typeof window !== "undefined" && window.innerWidth < 768;
      const mobileBottomPad =
        typeof window !== "undefined" ? Math.round(window.innerHeight * 0.46) : 250;
      map.fitBounds(bounds, {
        paddingTopLeft: isMobile ? [28, 96] : [320, 80],
        paddingBottomRight: isMobile
          ? [28, mobileBottomPad]
          : [store.isTripListOpen.value ? 344 : 64, 108],
        maxZoom: 11,
        animate: true,
        duration: 0.45,
      });
    }
  }
}

function handleMapClick(ev: L.LeafletMouseEvent): void {
  if (!map) return;

  const isCoarsePointer =
    typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  const thresholdPx = isCoarsePointer ? 20 : 14;
  const clickPt: ScreenPoint = { x: ev.layerPoint.x, y: ev.layerPoint.y };

  const matchedEntries: Array<{ entry: RenderedRouteEntry; dist: number }> = [];
  for (const entry of routeEntries) {
    let bestDist = Infinity;
    for (const seg of entry.offsetScreenSegments) {
      const d = pointToPolylineDistPx(clickPt, seg);
      if (d < bestDist) bestDist = d;
    }
    if (bestDist <= thresholdPx) {
      matchedEntries.push({ entry, dist: bestDist });
    }
  }

  if (matchedEntries.length === 0) {
    closePopover();
    if (store.selectedTripId.value) {
      store.selectTrip(null);
    }
    return;
  }

  // Sort matched entries by proximity first, then trip frequency
  matchedEntries.sort((a, b) => a.dist - b.dist || b.entry.group.count - a.entry.group.count);

  const uniqueTripsMap = new Map<string, TripItem>();
  for (const { entry } of matchedEntries) {
    for (const trip of entry.group.trips) {
      if (!uniqueTripsMap.has(trip.id)) {
        uniqueTripsMap.set(trip.id, trip);
      }
    }
  }

  const matchedTrips = Array.from(uniqueTripsMap.values()).sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    if (cmp !== 0) return cmp;
    return (b.departTime ?? "").localeCompare(a.departTime ?? "");
  });

  if (matchedTrips.length === 1) {
    closePopover();
    store.selectTrip(matchedTrips[0].id);
    return;
  }

  popoverModeFilter.value = "ALL";
  popoverTrips.value = matchedTrips;
  popoverAnchor.value = { x: ev.containerPoint.x, y: ev.containerPoint.y };
}

function handleKeydown(ev: KeyboardEvent): void {
  if (ev.key !== "Escape") return;
  if (isPopoverOpen.value) {
    closePopover();
  } else if (store.selectedTripId.value) {
    store.selectTrip(null);
  } else if (store.isTripListOpen.value) {
    store.setTripListOpen(false);
  }
}

function handleResize(): void {
  if (typeof window !== "undefined") {
    isDesktop.value = window.innerWidth >= 768;
  }
}

onMounted(() => {
  if (!mapEl.value) return;

  map = L.map(mapEl.value, {
    preferCanvas: true,
    zoomControl: false,
    attributionControl: false,
    worldCopyJump: true,
    minZoom: 2,
    maxZoom: 18,
    maxBounds: [
      [-85, -Infinity],
      [85, Infinity],
    ],
    center: [35.0, 105.0],
    zoom: 4,
  });

  L.control.attribution({ position: "bottomright", prefix: false }).addTo(map);

  const isCoarsePointer =
    typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  canvasRenderer = L.canvas({ padding: 0.5, tolerance: isCoarsePointer ? 14 : 8 });
  routesGroup = L.layerGroup().addTo(map);
  hubsGroup = L.layerGroup().addTo(map);
  selectionGroup = L.layerGroup().addTo(map);

  syncBasemap();
  syncRailOverlay();
  renderRoutesAndHubs();
  renderSelection(false);

  map.on("click", handleMapClick);
  map.on("zoomstart", closePopover);
  map.on("zoomend", () => {
    renderRoutesAndHubs();
    renderSelection(false);
  });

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
  renderSelection(false);
});

watch(store.showRailOverlay, () => {
  syncRailOverlay();
});

watch([store.filteredTrips, store.activeLocations], () => {
  closePopover();
  renderRoutesAndHubs();
  renderSelection(false);
});

watch(store.selectedTrip, (next, prev) => {
  renderSelection(next !== null && next.id !== prev?.id);
});

watch(store.focusedStopCoord, (coord) => {
  if (!map || !coord || !isValidLngLat(coord)) return;
  map.panTo(toLeafletLatLng(coord), { animate: true, duration: 0.35 });
});
</script>

<template>
  <div class="relative w-full h-full">
    <div ref="mapEl" class="w-full h-full z-0"></div>

    <!-- Mobile backdrop scrim for corridor sheet -->
    <div
      v-if="isPopoverOpen"
      class="fixed inset-0 z-[475] bg-black/25 backdrop-blur-[1px] md:hidden"
      @click="closePopover"
    />

    <!-- Corridor trip picker: bottom sheet on compact screens, anchored popover on desktop -->
    <Transition name="popover-pop">
      <div
        v-if="isPopoverOpen"
        class="fixed inset-x-0 bottom-0 max-h-[58dvh] rounded-t-[26px] pb-[env(safe-area-inset-bottom)] md:inset-x-auto md:bottom-auto md:max-h-none md:rounded-[24px] md:pb-0 z-[480] apple-glass-elevated overflow-hidden text-zinc-950 dark:text-zinc-50 flex flex-col"
        :style="pickerContainerStyle"
        role="dialog"
        aria-label="附近线路行程"
      >
        <div
          class="shrink-0"
          @touchstart.passive="onPickerTouchStart"
          @touchmove.passive="onPickerTouchMove"
          @touchend="onPickerTouchEnd"
          @touchcancel="onPickerTouchEnd"
        >
          <div class="md:hidden flex justify-center pt-2 pb-0.5">
            <button
              type="button"
              aria-label="关闭附近线路行程"
              class="px-6 py-1.5 -my-1 rounded-full flex items-center justify-center"
              @click="closePopover"
            >
              <span class="w-9 h-1 rounded-full bg-zinc-400/70 dark:bg-zinc-500/70" />
            </button>
          </div>

          <div class="px-3.5 py-2.5 border-b apple-divider flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="text-xs font-semibold tracking-tight truncate">
                经过此处的行程
              </div>
              <div class="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
                共 {{ popoverTrips.length }} 次记录 · 点选查看详情
              </div>
            </div>
            <button
              type="button"
              title="关闭"
              aria-label="关闭附近线路行程"
              class="apple-press p-1.5 -mr-1 rounded-full text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-50 hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
              @click="closePopover"
            >
              <X class="w-4 h-4" :stroke-width="1.75" />
            </button>
          </div>
        </div>

        <!-- Mode filter pills when multiple types share this corridor -->
        <div
          v-if="popoverAvailableTypes.length > 1"
          class="px-3 py-1.5 border-b apple-divider flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0"
        >
          <button
            type="button"
            class="apple-press px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors"
            :class="
              popoverModeFilter === 'ALL'
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 font-semibold'
                : 'text-zinc-700 dark:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10'
            "
            @click="popoverModeFilter = 'ALL'"
          >
            全部 ({{ popoverTrips.length }})
          </button>
          <button
            v-for="t in popoverAvailableTypes"
            :key="t"
            type="button"
            class="apple-press inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap"
            :class="
              popoverModeFilter === t
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 font-semibold'
                : 'text-zinc-700 dark:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10'
            "
            @click="popoverModeFilter = t"
          >
            <span
              class="w-1.5 h-1.5 rounded-full shrink-0"
              :style="{ backgroundColor: typeDotColor(t) }"
            />
            {{ getTripShortLabel(t) }}
          </button>
        </div>

        <div class="max-h-60 overflow-y-auto thin-scroll divide-y apple-divider">
          <button
            v-for="t in visiblePopoverTrips"
            :key="t.id"
            type="button"
            class="apple-press w-full text-left px-3.5 py-2.5 hover:bg-black/[0.035] dark:hover:bg-white/[0.06] transition-colors flex items-center justify-between gap-2.5"
            @click="pickPopoverTrip(t)"
          >
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5">
                <span
                  class="w-2 h-2 rounded-full shrink-0"
                  :style="{ backgroundColor: typeDotColor(t.type) }"
                />
                <span class="text-xs font-semibold tabular-nums truncate">
                  {{ t.code }}
                </span>
                <span class="text-[11px] text-zinc-600 dark:text-zinc-300 truncate">
                  {{ t.fromName }} → {{ t.toName }}
                </span>
              </div>
              <div class="mt-0.5 pl-3.5 text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums truncate">
                {{ t.date }}<span v-if="t.departTime" class="ml-1">{{ t.departTime }}</span>
                <span class="mx-1">·</span>
                {{ formatDistance(t.distanceKm) }} km
              </div>
            </div>
            <span
              v-if="t.price !== undefined"
              class="text-[11px] font-medium tabular-nums text-zinc-700 dark:text-zinc-200 shrink-0"
            >
              ¥{{ t.price.toFixed(0) }}
            </span>
          </button>
        </div>
      </div>
    </Transition>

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
        @click="fitAllTrips(true)"
      >
        <Maximize2 class="w-3.5 h-3.5" :stroke-width="1.75" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.popover-pop-enter-active,
.popover-pop-leave-active {
  transition: opacity 150ms ease-out, transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}
.popover-pop-enter-from,
.popover-pop-leave-to {
  opacity: 0;
  transform: scale(0.94) translateY(4px);
}

@media (prefers-reduced-motion: reduce) {
  .popover-pop-enter-active,
  .popover-pop-leave-active {
    transition: opacity 140ms ease;
  }
  .popover-pop-enter-from,
  .popover-pop-leave-to {
    transform: none;
  }
}
</style>
