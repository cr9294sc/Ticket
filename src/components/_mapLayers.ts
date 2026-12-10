import L from "leaflet";
import { isValidLngLat, toLeafletLatLng } from "@/core/geo";
import {
  compareTripsByTime,
  computeArrowChevrons,
  getHeatRouteStyle,
  getLaneOffsetPx,
  getRouteDashArray,
  getRoutePalette,
  getTripBaseSegments,
  getTripShortLabel,
  offsetScreenPolyline,
  pointToPolylineDistPx,
  type ColorTheme,
  type DirectedRouteGroup,
  type HeatRouteStyle,
  type ScreenPoint,
} from "@/core/routes";
import type { LngLat, LocationNode, TripItem } from "@/types/travel";

export const DEFAULT_MAP_CENTER: [number, number] = [35.0, 105.0];
export const DEFAULT_MAP_ZOOM = 4;
export const MIN_MAP_ZOOM = 2;
export const MAX_MAP_ZOOM = 18;
export const OSM_MAX_ZOOM = 19;
export const RAIL_OVERLAY_MAX_ZOOM = 18;
export const RAIL_OVERLAY_OPACITY = 0.72;
export const CANVAS_PADDING_RATIO = 0.5;
export const COARSE_CANVAS_TOLERANCE_PX = 14;
export const FINE_CANVAS_TOLERANCE_PX = 8;
export const COARSE_HIT_THRESHOLD_PX = 20;
export const FINE_HIT_THRESHOLD_PX = 14;
export const DIMMED_ROUTE_OPACITY_FACTOR = 0.2;
export const HOVER_CORE_EXTRA_WEIGHT_PX = 1.3;
export const STOP_PAN_DURATION_S = 0.35;
export const SELECTION_FIT_DURATION_S = 0.45;
export const FIT_ALL_MAX_ZOOM = 7;
export const SELECTION_FIT_MAX_ZOOM = 11;

const ARROW_EXTRA_OPACITY = 0.1;
const MIN_ARROW_WEIGHT_PX = 1.5;
const MAX_ARROW_WEIGHT_PX = 2.3;
const ARROW_WEIGHT_RATIO = 0.58;
const SELECTED_HALO_WEIGHT_PX = 10;
const SELECTED_CORE_WEIGHT_PX = 4.2;
const SELECTED_ARROW_WEIGHT_PX = 2.2;
const SELECTED_ARROW_CHEVRON_WEIGHT_PX = 4.5;
const SELECTED_ARROW_OPACITY = 0.95;
const HUB_MIN_RADIUS_PX = 3.4;
const HUB_MAX_RADIUS_PX = 7.2;
const HUB_RADIUS_VISIT_SCALE = 0.85;
const ENDPOINT_MARKER_RADIUS_PX = 6.5;
const INTERMEDIATE_STOP_RADIUS_PX = 4;
const MOBILE_BOTTOM_SELECTION_RATIO = 0.46;
const FALLBACK_MOBILE_BOTTOM_PAD_PX = 250;

const HUB_COLORS: Readonly<Record<ColorTheme, { airport: string; station: string; border: string }>> = {
  light: {
    airport: "#007AFF",
    station: "#F97316",
    border: "#ffffff",
  },
  dark: {
    airport: "#38BDF8",
    station: "#FF9F0A",
    border: "#18181b",
  },
};

export interface RenderedRouteEntry {
  group: DirectedRouteGroup;
  style: HeatRouteStyle;
  haloPolylines: L.Polyline[];
  corePolylines: L.Polyline[];
  filamentPolylines: L.Polyline[];
  arrowPolylines: L.Polyline[];
  offsetScreenSegments: ScreenPoint[][];
}

export interface RouteInteractionHandlers {
  onHoverStart: (groupKey: string) => void;
  onHoverEnd: (groupKey: string) => void;
  getDimFactor: () => number;
  hasSelection: () => boolean;
}

export function createTooltipElement(title: string, subtitle?: string): HTMLDivElement {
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

export function getTripBounds(trip: TripItem): L.LatLngBounds | null {
  const latLngs: [number, number][] = [];
  for (const segment of getTripBaseSegments(trip)) {
    for (const coord of segment) {
      if (isValidLngLat(coord)) {
        latLngs.push(toLeafletLatLng(coord));
      }
    }
  }
  return latLngs.length > 0 ? L.latLngBounds(latLngs) : null;
}

export function getAllTripsFitOptions(isMobile: boolean, isTripListOpen: boolean): L.FitBoundsOptions {
  return {
    paddingTopLeft: isMobile ? [24, 96] : [320, 72],
    paddingBottomRight: isMobile ? [24, 150] : [isTripListOpen ? 344 : 52, 86],
    maxZoom: FIT_ALL_MAX_ZOOM,
  };
}

export function getSelectionFitOptions(isMobile: boolean, isTripListOpen: boolean): L.FitBoundsOptions {
  const mobileBottomPad =
    typeof window !== "undefined"
      ? Math.round(window.innerHeight * MOBILE_BOTTOM_SELECTION_RATIO)
      : FALLBACK_MOBILE_BOTTOM_PAD_PX;

  return {
    paddingTopLeft: isMobile ? [28, 96] : [320, 80],
    paddingBottomRight: isMobile ? [28, mobileBottomPad] : [isTripListOpen ? 344 : 64, 108],
    maxZoom: SELECTION_FIT_MAX_ZOOM,
    animate: true,
    duration: SELECTION_FIT_DURATION_S,
  };
}

function projectOffsetLatLngs(
  leafletMap: L.Map,
  segment: LngLat[],
  laneOffsetPx: number
): { offsetPts: ScreenPoint[]; latlngs: L.LatLng[] } {
  const screenPts: ScreenPoint[] = segment.map((coord) => {
    const pt = leafletMap.latLngToLayerPoint(toLeafletLatLng(coord));
    return { x: pt.x, y: pt.y };
  });
  const offsetPts = offsetScreenPolyline(screenPts, laneOffsetPx);
  const latlngs = offsetPts.map((point) => leafletMap.layerPointToLatLng(L.point(point.x, point.y)));
  return { offsetPts, latlngs };
}

export function createRouteGroupEntry(params: {
  group: DirectedRouteGroup;
  theme: ColorTheme;
  dimFactor: number;
  leafletMap: L.Map;
  routesGroup: L.LayerGroup;
  renderer: L.Canvas;
  handlers: RouteInteractionHandlers;
}): RenderedRouteEntry {
  const { group, theme, dimFactor, leafletMap, routesGroup, renderer, handlers } = params;
  const style = getHeatRouteStyle(group.type, group.count, theme);
  const laneOffset = getLaneOffsetPx(group.type);
  const haloPolylines: L.Polyline[] = [];
  const corePolylines: L.Polyline[] = [];
  const filamentPolylines: L.Polyline[] = [];
  const arrowPolylines: L.Polyline[] = [];
  const offsetScreenSegments: ScreenPoint[][] = [];

  const latestTrip = [...group.trips].sort((a, b) => compareTripsByTime(a, b))[0];
  const tooltipEl = createTooltipElement(
    `${getTripShortLabel(group.type)} · ${group.fromName} → ${group.toName}`,
    `共 ${group.count} 次行程 · 最近 ${latestTrip?.date ?? ""} · ${Math.round(latestTrip?.distanceKm ?? 0).toLocaleString("zh-CN")} km`
  );

  for (const segment of group.baseSegments) {
    const { offsetPts, latlngs } = projectOffsetLatLngs(leafletMap, segment, laneOffset);
    offsetScreenSegments.push(offsetPts);

    if (style.haloWeight > 0) {
      const halo = L.polyline(latlngs, {
        color: style.haloColor,
        weight: style.haloWeight,
        opacity: style.haloOpacity * dimFactor,
        renderer,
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
      renderer,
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
      handlers.onHoverStart(group.key);
      if (!handlers.hasSelection()) {
        for (const poly of corePolylines) {
          poly.setStyle({ weight: style.coreWeight + HOVER_CORE_EXTRA_WEIGHT_PX, opacity: 1 });
        }
      }
    });

    core.on("mouseout", () => {
      handlers.onHoverEnd(group.key);
      const activeDim = handlers.getDimFactor();
      for (const poly of corePolylines) {
        poly.setStyle({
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
        renderer,
        interactive: false,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(routesGroup);
      filamentPolylines.push(filament);
    }

    const chevrons = computeArrowChevrons(offsetPts, style.coreWeight);
    for (const chevron of chevrons) {
      const chevronLatLngs = chevron.map((point) =>
        leafletMap.layerPointToLatLng(L.point(point.x, point.y))
      );
      const arrow = L.polyline(chevronLatLngs, {
        color: style.filamentWeight > 0 ? style.filamentColor : style.color,
        weight: Math.max(
          MIN_ARROW_WEIGHT_PX,
          Math.min(MAX_ARROW_WEIGHT_PX, style.coreWeight * ARROW_WEIGHT_RATIO)
        ),
        opacity: Math.min(1, (style.coreOpacity + ARROW_EXTRA_OPACITY) * dimFactor),
        renderer,
        interactive: false,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(routesGroup);
      arrowPolylines.push(arrow);
    }
  }

  return {
    group,
    style,
    haloPolylines,
    corePolylines,
    filamentPolylines,
    arrowPolylines,
    offsetScreenSegments,
  };
}

export function createHubMarker(
  node: LocationNode,
  theme: ColorTheme,
  renderer: L.Canvas
): L.CircleMarker {
  const isAirport = node.kind === "airport";
  const hubPalette = HUB_COLORS[theme];
  const radius = Math.min(
    HUB_MAX_RADIUS_PX,
    HUB_MIN_RADIUS_PX + Math.sqrt(node.visitCount) * HUB_RADIUS_VISIT_SCALE
  );

  const marker = L.circleMarker(toLeafletLatLng(node.coord), {
    renderer,
    radius,
    color: hubPalette.border,
    weight: 1.5,
    fillColor: isAirport ? hubPalette.airport : hubPalette.station,
    fillOpacity: 0.94,
  });

  marker.bindTooltip(
    createTooltipElement(
      node.name,
      `${isAirport ? "机场" : "火车站"} · 到访 ${node.visitCount} 次`
    ),
    { direction: "top", offset: [0, -6], className: "travel-tooltip" }
  );
  return marker;
}

export function applyRouteDimming(entries: RenderedRouteEntry[], dimFactor: number): void {
  for (const entry of entries) {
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
        opacity: Math.min(1, (entry.style.coreOpacity + ARROW_EXTRA_OPACITY) * dimFactor),
      });
    }
  }
}

function renderSelectedRouteHighlight(params: {
  trip: TripItem;
  theme: ColorTheme;
  leafletMap: L.Map;
  selectionGroup: L.LayerGroup;
  renderer: L.Canvas;
}): void {
  const { trip, theme, leafletMap, selectionGroup, renderer } = params;
  const palette = getRoutePalette(trip.type, theme);
  const laneOffset = getLaneOffsetPx(trip.type);
  const segments = getTripBaseSegments(trip);

  for (const segment of segments) {
    const { offsetPts, latlngs } = projectOffsetLatLngs(leafletMap, segment, laneOffset);

    L.polyline(latlngs, {
      color: palette.halo,
      weight: SELECTED_HALO_WEIGHT_PX,
      opacity: theme === "dark" ? 0.34 : 0.25,
      renderer,
      interactive: false,
      lineCap: "round",
      lineJoin: "round",
    }).addTo(selectionGroup);

    L.polyline(latlngs, {
      color: palette.hot,
      weight: SELECTED_CORE_WEIGHT_PX,
      opacity: 1,
      dashArray: getRouteDashArray(trip.type),
      renderer,
      interactive: false,
      lineCap: "round",
      lineJoin: "round",
    }).addTo(selectionGroup);

    const chevrons = computeArrowChevrons(offsetPts, SELECTED_ARROW_CHEVRON_WEIGHT_PX);
    for (const chevron of chevrons) {
      const chevronLatLngs = chevron.map((point) =>
        leafletMap.layerPointToLatLng(L.point(point.x, point.y))
      );
      L.polyline(chevronLatLngs, {
        color: palette.filament,
        weight: SELECTED_ARROW_WEIGHT_PX,
        opacity: SELECTED_ARROW_OPACITY,
        renderer,
        interactive: false,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(selectionGroup);
    }
  }
}

function renderSelectedRailStops(params: {
  trip: TripItem;
  theme: ColorTheme;
  selectionGroup: L.LayerGroup;
  renderer: L.Canvas;
}): void {
  const { trip, theme, selectionGroup, renderer } = params;
  const stops = trip.stops;
  if (!stops || stops.length === 0) return;

  const palette = getRoutePalette(trip.type, theme);
  const isDarkTheme = theme === "dark";

  stops.forEach((stop, idx) => {
    if (!isValidLngLat(stop.coord)) return;
    const isEndpoint = idx === 0 || idx === stops.length - 1;
    const marker = L.circleMarker(toLeafletLatLng(stop.coord), {
      renderer,
      radius: isEndpoint ? ENDPOINT_MARKER_RADIUS_PX : INTERMEDIATE_STOP_RADIUS_PX,
      color: isEndpoint ? (isDarkTheme ? "#ffffff" : "#18181b") : palette.hot,
      weight: isEndpoint ? 2.2 : 2,
      fillColor: isEndpoint ? palette.hot : isDarkTheme ? "#18181b" : "#ffffff",
      fillOpacity: 1,
    });

    const timeLabel =
      idx === 0
        ? `始发 ${stop.dep}`
        : idx === stops.length - 1
          ? `终到 ${stop.arr}`
          : `${stop.arr || "-"} / ${stop.dep || "-"}`;
    const stationLabel = stop.name.endsWith("站") ? stop.name : `${stop.name}站`;
    marker.bindTooltip(
      createTooltipElement(stationLabel, `${timeLabel}${stop.km ? ` · ${stop.km} km` : ""}`),
      { direction: "top", offset: [0, -6], className: "travel-tooltip" }
    );
    marker.addTo(selectionGroup);
  });
}

function renderSelectedEndpoints(params: {
  trip: TripItem;
  theme: ColorTheme;
  selectionGroup: L.LayerGroup;
  renderer: L.Canvas;
}): void {
  const { trip, theme, selectionGroup, renderer } = params;
  const palette = getRoutePalette(trip.type, theme);
  const endpoints: ReadonlyArray<readonly [LngLat, string]> = [
    [trip.fromCoord, trip.fromName],
    [trip.toCoord, trip.toName],
  ];

  for (const [coord, label] of endpoints) {
    if (!isValidLngLat(coord)) continue;
    L.circleMarker(toLeafletLatLng(coord), {
      renderer,
      radius: ENDPOINT_MARKER_RADIUS_PX,
      color: theme === "dark" ? "#ffffff" : "#18181b",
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

export function renderSelectedTripLayers(params: {
  trip: TripItem;
  theme: ColorTheme;
  leafletMap: L.Map;
  selectionGroup: L.LayerGroup;
  renderer: L.Canvas;
}): void {
  renderSelectedRouteHighlight(params);
  if (params.trip.type !== "FLIGHT" && params.trip.stops && params.trip.stops.length > 0) {
    renderSelectedRailStops(params);
  } else {
    renderSelectedEndpoints(params);
  }
}

export function findTripsNearPoint(
  entries: RenderedRouteEntry[],
  clickPoint: ScreenPoint,
  thresholdPx: number
): TripItem[] {
  const matchedEntries: Array<{ entry: RenderedRouteEntry; dist: number }> = [];
  for (const entry of entries) {
    let bestDist = Infinity;
    for (const seg of entry.offsetScreenSegments) {
      const dist = pointToPolylineDistPx(clickPoint, seg);
      if (dist < bestDist) bestDist = dist;
    }
    if (bestDist <= thresholdPx) {
      matchedEntries.push({ entry, dist: bestDist });
    }
  }

  if (matchedEntries.length === 0) return [];

  matchedEntries.sort((a, b) => a.dist - b.dist || b.entry.group.count - a.entry.group.count);

  const uniqueTripsMap = new Map<string, TripItem>();
  for (const { entry } of matchedEntries) {
    for (const trip of entry.group.trips) {
      if (!uniqueTripsMap.has(trip.id)) {
        uniqueTripsMap.set(trip.id, trip);
      }
    }
  }

  return Array.from(uniqueTripsMap.values()).sort((a, b) => compareTripsByTime(a, b));
}
