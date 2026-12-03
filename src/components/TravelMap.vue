<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import L from "leaflet";
import { Plus, Minus, Maximize2 } from "lucide-vue-next";
import { useTravelStore } from "@/stores/useTravelStore";
import { greatCircleArc, toLeafletLatLng, isValidLngLat } from "@/core/geo";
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

const routeEntries: Array<{
  trip: TripItem;
  polylines: L.Polyline[];
  baseStyle: L.PathOptions;
}> = [];

let hasFittedInitial = false;

function getRouteStyle(type: TripType, dark: boolean): L.PathOptions {
  if (type === "FLIGHT") {
    return {
      color: dark ? "#38bdf8" : "#0284c7",
      weight: 1.8,
      opacity: 0.75,
      dashArray: "5 4",
    };
  }
  if (type === "HSR") {
    return {
      color: dark ? "#fb923c" : "#ea580c",
      weight: 2.6,
      opacity: 0.88,
    };
  }
  if (type === "INTERCITY") {
    return {
      color: dark ? "#8bfaa7" : "#8bfade",
      weight: 2.5,
      opacity: 0.88,
    };
  }
  return {
    color: dark ? "#34d399" : "#059669",
    weight: 2.4,
    opacity: 0.85,
  };
}

function syncBasemap(): void {
  if (!map) return;
  if (!baseTileLayer) {
    baseTileLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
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
          attribution: '&copy; <a href="https://www.openrailwaymap.org/" target="_blank">OpenRailwayMap</a>',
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
    paddingTopLeft: isMobile ? [24, 112] : [48, 76],
    paddingBottomRight: isMobile
      ? [24, 84]
      : [store.isDrawerOpen.value ? 360 : 48, 60],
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
  const selectedId = store.selectedTripId.value;

  for (const trip of store.filteredTrips.value) {
    const baseStyle = getRouteStyle(trip.type, dark);
    const segments =
      trip.type === "FLIGHT"
        ? greatCircleArc(trip.fromCoord, trip.toCoord)
        : trip.path && trip.path.length >= 2
          ? [trip.path]
          : [[trip.fromCoord, trip.toCoord]];

    const polylines: L.Polyline[] = [];
    const tooltipHtml = `<div class="font-semibold">${trip.code} · ${trip.fromName} → ${trip.toName}</div><div class="text-[11px] opacity-75">${trip.date} · ${Math.round(trip.distanceKm).toLocaleString("zh-CN")} km</div>`;

    for (const seg of segments) {
      const latlngs = seg.map(toLeafletLatLng);
      const poly = L.polyline(latlngs, {
        ...baseStyle,
        opacity: selectedId && selectedId !== trip.id ? 0.2 : baseStyle.opacity,
        renderer: canvasRenderer,
        interactive: true,
      });

      poly.bindTooltip(tooltipHtml, {
        sticky: true,
        direction: "top",
        offset: [0, -8],
        className: "travel-tooltip",
      });

      poly.on("mouseover", () => {
        store.hoveredTripId.value = trip.id;
        if (store.selectedTripId.value !== trip.id) {
          for (const p of polylines) {
            p.setStyle({ weight: (baseStyle.weight ?? 2) + 1.4, opacity: 1 });
          }
        }
      });

      poly.on("mouseout", () => {
        if (store.hoveredTripId.value === trip.id) {
          store.hoveredTripId.value = null;
        }
        const activeSelected = store.selectedTripId.value;
        for (const p of polylines) {
          p.setStyle({
            weight: baseStyle.weight,
            opacity: activeSelected && activeSelected !== trip.id ? 0.2 : baseStyle.opacity,
          });
        }
      });

      poly.on("click", (ev) => {
        L.DomEvent.stopPropagation(ev);
        store.selectTrip(trip.id);
      });

      poly.addTo(routesGroup);
      polylines.push(poly);
    }

    routeEntries.push({ trip, polylines, baseStyle });
  }

  for (const node of store.activeLocations.value) {
    if (!isValidLngLat(node.coord)) continue;
    const isAirport = node.kind === "airport";
    const radius = Math.min(7.5, 3.6 + Math.sqrt(node.visitCount) * 0.9);
    const fill = isAirport
      ? dark
        ? "#38bdf8"
        : "#0284c7"
      : dark
        ? "#fb923c"
        : "#ea580c";

    const marker = L.circleMarker(toLeafletLatLng(node.coord), {
      renderer: canvasRenderer,
      radius,
      color: dark ? "#0f172a" : "#ffffff",
      weight: 1.5,
      fillColor: fill,
      fillOpacity: 0.95,
    });

    marker.bindTooltip(
      `<div class="font-semibold">${node.name}</div><div class="text-[11px] opacity-75">${isAirport ? "机场" : "火车站"} · 到访 ${node.visitCount} 次</div>`,
      { direction: "top", offset: [0, -6], className: "travel-tooltip" }
    );
    marker.addTo(hubsGroup);
  }

  if (!hasFittedInitial && store.filteredTrips.value.length > 0) {
    hasFittedInitial = true;
    fitAllTrips(false);
  }
}

function renderSelection(): void {
  if (!map || !selectionGroup || !canvasRenderer) return;
  selectionGroup.clearLayers();

  const selected = store.selectedTrip.value;
  const dark = store.isDark.value;

  // Update dimming on existing polylines without rebuilding routesLayer
  for (const entry of routeEntries) {
    const isSel = selected?.id === entry.trip.id;
    const targetOpacity = selected ? (isSel ? 0 : 0.18) : entry.baseStyle.opacity;
    for (const poly of entry.polylines) {
      poly.setStyle({
        weight: entry.baseStyle.weight,
        opacity: targetOpacity,
      });
    }
  }

  if (!selected) return;

  const baseStyle = getRouteStyle(selected.type, dark);
  const segments =
    selected.type === "FLIGHT"
      ? greatCircleArc(selected.fromCoord, selected.toCoord)
      : selected.path && selected.path.length >= 2
        ? [selected.path]
        : [[selected.fromCoord, selected.toCoord]];

  for (const seg of segments) {
    const latlngs = seg.map(toLeafletLatLng);
    // Soft glow underlay
    L.polyline(latlngs, {
      color: baseStyle.color,
      weight: 8,
      opacity: dark ? 0.28 : 0.22,
      renderer: canvasRenderer,
      interactive: false,
    }).addTo(selectionGroup);

    // Crisp foreground highlight
    L.polyline(latlngs, {
      color: baseStyle.color,
      weight: 4,
      opacity: 1,
      dashArray: selected.type === "FLIGHT" ? "7 5" : undefined,
      renderer: canvasRenderer,
      interactive: false,
    }).addTo(selectionGroup);
  }

  if (selected.type !== "FLIGHT" && selected.stops && selected.stops.length > 0) {
    selected.stops.forEach((stop, idx) => {
      if (!isValidLngLat(stop.coord)) return;
      const isEndpoint = idx === 0 || idx === selected.stops!.length - 1;
      const marker = L.circleMarker(toLeafletLatLng(stop.coord), {
        renderer: canvasRenderer!,
        radius: isEndpoint ? 6.5 : 4.2,
        color: isEndpoint ? (dark ? "#ffffff" : "#0f172a") : (baseStyle.color as string),
        weight: isEndpoint ? 2.2 : 2,
        fillColor: isEndpoint ? (baseStyle.color as string) : (dark ? "#0f172a" : "#ffffff"),
        fillOpacity: 1,
      });

      const timeStr =
        idx === 0
          ? `始发 ${stop.dep}`
          : idx === selected.stops!.length - 1
            ? `终到 ${stop.arr}`
            : `${stop.arr || "-"} / ${stop.dep || "-"}`;
      marker.bindTooltip(
        `<div class="font-semibold">${stop.name}站</div><div class="text-[11px] opacity-75">${timeStr}${stop.km ? ` · ${stop.km} km` : ""}</div>`,
        { direction: "top", offset: [0, -6], className: "travel-tooltip" }
      );
      marker.addTo(selectionGroup!);
    });
  } else {
    // Flight endpoints highlight
    for (const [coord, label] of [
      [selected.fromCoord, selected.fromName],
      [selected.toCoord, selected.toName],
    ] as const) {
      if (!isValidLngLat(coord)) continue;
      L.circleMarker(toLeafletLatLng(coord), {
        renderer: canvasRenderer,
        radius: 6.5,
        color: dark ? "#ffffff" : "#0f172a",
        weight: 2.2,
        fillColor: baseStyle.color,
        fillOpacity: 1,
      })
        .bindTooltip(`<div class="font-semibold">${label}</div>`, {
          direction: "top",
          offset: [0, -6],
          className: "travel-tooltip",
        })
        .addTo(selectionGroup);
    }
  }

  const bounds = tripBounds(selected);
  if (bounds && bounds.isValid()) {
    const isMobile = typeof window !== "undefined" && window.innerWidth < 768;
    const mobileBottomPad = typeof window !== "undefined" ? Math.round(window.innerHeight * 0.48) : 260;
    map.fitBounds(bounds, {
      paddingTopLeft: isMobile ? [28, 112] : [60, 84],
      paddingBottomRight: isMobile
        ? [28, mobileBottomPad]
        : [store.isDrawerOpen.value ? 380 : 60, 180],
      maxZoom: 11,
      animate: true,
      duration: 0.45,
    });
  }
}

onMounted(() => {
  if (!mapEl.value) return;

  map = L.map(mapEl.value, {
    preferCanvas: true,
    zoomControl: false,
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

  const isCoarsePointer =
    typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  canvasRenderer = L.canvas({ padding: 0.5, tolerance: isCoarsePointer ? 14 : 8 });
  routesGroup = L.layerGroup().addTo(map);
  hubsGroup = L.layerGroup().addTo(map);
  selectionGroup = L.layerGroup().addTo(map);

  syncBasemap();
  syncRailOverlay();
  renderRoutesAndHubs();
  renderSelection();

  map.on("click", () => {
    if (store.selectedTripId.value) {
      store.selectTrip(null);
    }
  });
});

onUnmounted(() => {
  map?.remove();
  map = null;
});

watch([store.basemapMode, store.isDark], () => {
  syncBasemap();
  renderRoutesAndHubs();
  renderSelection();
});

watch(store.showRailOverlay, () => {
  syncRailOverlay();
});

watch([store.filteredTrips, store.activeLocations], () => {
  renderRoutesAndHubs();
  renderSelection();
});

watch(store.selectedTrip, () => {
  renderSelection();
});

watch(store.focusedStopCoord, (coord) => {
  if (!map || !coord || !isValidLngLat(coord)) return;
  map.panTo(toLeafletLatLng(coord), { animate: true, duration: 0.35 });
});
</script>

<template>
  <div class="relative w-full h-full">
    <div ref="mapEl" class="w-full h-full z-0"></div>

    <!-- Bottom-right compact zoom & reset controls -->
    <div
      class="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] md:bottom-6 z-[450] flex flex-col gap-1.5 rounded-xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 shadow-lg p-1.5 transition-all duration-200"
      :class="[
        store.isDrawerOpen.value ? 'right-3 md:right-[21.75rem]' : 'right-3 md:right-4',
        store.isDrawerOpen.value || store.selectedTrip.value ? 'hidden md:flex' : 'flex',
      ]"
    >
      <button
        type="button"
        title="放大"
        class="w-8 h-8 flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        @click="map?.zoomIn()"
      >
        <Plus class="w-4 h-4" />
      </button>
      <button
        type="button"
        title="缩小"
        class="w-8 h-8 flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        @click="map?.zoomOut()"
      >
        <Minus class="w-4 h-4" />
      </button>
      <div class="h-px bg-slate-200 dark:bg-slate-700 mx-1"></div>
      <button
        type="button"
        title="缩放至全部足迹"
        class="w-8 h-8 flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        @click="fitAllTrips(true)"
      >
        <Maximize2 class="w-4 h-4" />
      </button>
    </div>
  </div>
</template>
