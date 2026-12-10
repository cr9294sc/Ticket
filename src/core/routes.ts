import { getGreatCircleArc } from "@/core/geo";
import type { LngLat, TripItem, TripType } from "@/types/travel";

export type ColorTheme = "light" | "dark";

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface DirectedRouteGroup {
  key: string;
  type: TripType;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  trips: TripItem[];
  count: number;
  baseSegments: LngLat[][];
}

export interface HeatRouteStyle {
  color: string;
  haloColor: string;
  filamentColor: string;
  coreWeight: number;
  coreOpacity: number;
  haloWeight: number;
  haloOpacity: number;
  filamentWeight: number;
  filamentOpacity: number;
  intensity: number;
}

export interface RoutePalette {
  base: string;
  hot: string;
  halo: string;
  filament: string;
}

export interface TripTypeMeta {
  shortLabel: string;
  fullLabel: string;
  laneOffsetPx: number;
  dashArray?: string;
  palette: {
    light: RoutePalette;
    dark: RoutePalette;
  };
}

const HEAT_SATURATION_COUNT = 25;
const HOT_INTENSITY_THRESHOLD = 0.45;
const CORE_BASE_WEIGHT_PX = 1.65;
const CORE_MAX_DELTA_WEIGHT_PX = 2.85;
const CORE_BASE_OPACITY = 0.72;
const CORE_MAX_DELTA_OPACITY = 0.28;
const HALO_MIN_TRIP_COUNT = 2;
const HALO_BASE_EXTRA_WEIGHT_PX = 4.5;
const HALO_MAX_DELTA_WEIGHT_PX = 4.5;
const FILAMENT_MIN_TRIP_COUNT = 5;
const FILAMENT_BASE_WEIGHT_PX = 1.0;
const FILAMENT_MAX_DELTA_WEIGHT_PX = 0.65;

const DEFAULT_SIMPLIFY_MIN_DIST_PX = 3;
const OFFSET_SIMPLIFY_MIN_DIST_PX = 3.5;
const MIN_ENDPOINT_SPAN_PX = 0.5;
const MIN_OFFSET_PX = 0.05;
const GEOMETRY_EPSILON = 1e-6;
const MITER_SCALE_MAX = 1.5;
const MITER_DOT_MIN = 0.5;

const MIN_ARROW_POLYLINE_PX = 28;
const SINGLE_ARROW_MAX_LEN_PX = 120;
const DOUBLE_ARROW_MAX_LEN_PX = 280;
const MIN_CHEVRON_ARM_PX = 4.4;
const MAX_CHEVRON_ARM_PX = 6.4;
const CHEVRON_BASE_ARM_PX = 4.0;
const CHEVRON_WEIGHT_FACTOR = 0.45;
const CHEVRON_TIP_ADVANCE_RATIO = 0.42;
const CHEVRON_SPAN_EPSILON = 1e-4;
const CHEVRON_WING_ANGLE_RAD = (148 * Math.PI) / 180;
const CHEVRON_COS_BACK = Math.cos(CHEVRON_WING_ANGLE_RAD);
const CHEVRON_SIN_BACK = Math.sin(CHEVRON_WING_ANGLE_RAD);

/**
 * Frozen semantic tokens and geometry rules per transport mode so DOM badges,
 * map lanes, and Canvas palettes share one source of truth.
 */
export const TRIP_TYPE_META: Readonly<Record<TripType, TripTypeMeta>> = Object.freeze({
  FLIGHT: Object.freeze({
    shortLabel: "飞行",
    fullLabel: "飞行航班",
    laneOffsetPx: 3.4,
    dashArray: "6 4",
    palette: Object.freeze({
      light: Object.freeze({
        base: "#007AFF",
        hot: "#005EC4",
        halo: "#38BDF8",
        filament: "#DBEAFE",
      }),
      dark: Object.freeze({
        base: "#38BDF8",
        hot: "#60A5FA",
        halo: "#0EA5E9",
        filament: "#E0F2FE",
      }),
    }),
  }),
  HSR: Object.freeze({
    shortLabel: "高铁",
    fullLabel: "高速铁路",
    laneOffsetPx: 6.2,
    dashArray: undefined,
    palette: Object.freeze({
      light: Object.freeze({
        base: "#F43F5E",
        hot: "#E11D48",
        halo: "#FB7185",
        filament: "#FFE4E6",
      }),
      dark: Object.freeze({
        base: "#FF5449",
        hot: "#FF453A",
        halo: "#FF3B30",
        filament: "#FFE4E6",
      }),
    }),
  }),
  INTERCITY: Object.freeze({
    shortLabel: "城际",
    fullLabel: "城际铁路",
    laneOffsetPx: 2.6,
    dashArray: "12 4",
    palette: Object.freeze({
      light: Object.freeze({
        base: "#F59E0B",
        hot: "#EA580C",
        halo: "#FBBF24",
        filament: "#FEF3C7",
      }),
      dark: Object.freeze({
        base: "#FF9F0A",
        hot: "#FFB340",
        halo: "#FF9500",
        filament: "#FEF3C7",
      }),
    }),
  }),
  TRAIN: Object.freeze({
    shortLabel: "普速",
    fullLabel: "普速列车",
    laneOffsetPx: 9.8,
    dashArray: "3 5",
    palette: Object.freeze({
      light: Object.freeze({
        base: "#CA8A04",
        hot: "#A16207",
        halo: "#EAB308",
        filament: "#FEF9C3",
      }),
      dark: Object.freeze({
        base: "#EAB308",
        hot: "#FACC15",
        halo: "#CA8A04",
        filament: "#FEF9C3",
      }),
    }),
  }),
});

export function getTripShortLabel(type: TripType): string {
  return TRIP_TYPE_META[type].shortLabel;
}

export function getTripFullLabel(type: TripType): string {
  return TRIP_TYPE_META[type].fullLabel;
}

export function getTripBadgeColor(type: TripType, theme: ColorTheme): string {
  return getRoutePalette(type, theme).base;
}

/**
 * Apple-inspired speed-ordered warm rail palette (HSR > INTERCITY > TRAIN)
 * and cool system blue flight palette.
 */
export function getRoutePalette(type: TripType, theme: ColorTheme): RoutePalette {
  const palettes = TRIP_TYPE_META[type].palette;
  return theme === "dark" ? palettes.dark : palettes.light;
}

/**
 * Compute heat-graded stroke width, opacity, and soft glow for a trip count.
 */
export function getHeatRouteStyle(
  type: TripType,
  count: number,
  theme: ColorTheme
): HeatRouteStyle {
  const isDarkTheme = theme === "dark";
  const palette = getRoutePalette(type, theme);
  const safeCount = Math.max(1, count);
  const intensity = Math.min(1, Math.log1p(safeCount - 1) / Math.log1p(HEAT_SATURATION_COUNT));

  const coreWeight = Number((CORE_BASE_WEIGHT_PX + intensity * CORE_MAX_DELTA_WEIGHT_PX).toFixed(2));
  const coreOpacity = Number((CORE_BASE_OPACITY + intensity * CORE_MAX_DELTA_OPACITY).toFixed(2));
  const hasHalo = safeCount >= HALO_MIN_TRIP_COUNT;
  const haloWeight = hasHalo
    ? Number((coreWeight + HALO_BASE_EXTRA_WEIGHT_PX + intensity * HALO_MAX_DELTA_WEIGHT_PX).toFixed(2))
    : 0;
  const haloOpacity = hasHalo
    ? Number(((isDarkTheme ? 0.14 : 0.11) + intensity * (isDarkTheme ? 0.18 : 0.14)).toFixed(2))
    : 0;
  const hasFilament = safeCount >= FILAMENT_MIN_TRIP_COUNT;
  const filamentWeight = hasFilament
    ? Number((FILAMENT_BASE_WEIGHT_PX + intensity * FILAMENT_MAX_DELTA_WEIGHT_PX).toFixed(2))
    : 0;
  const filamentOpacity = hasFilament ? Number((0.38 + intensity * 0.34).toFixed(2)) : 0;

  return {
    color: intensity >= HOT_INTENSITY_THRESHOLD ? palette.hot : palette.base,
    haloColor: palette.halo,
    filamentColor: palette.filament,
    coreWeight,
    coreOpacity,
    haloWeight,
    haloOpacity,
    filamentWeight,
    filamentOpacity,
    intensity,
  };
}

/**
 * Right-hand lane offset in screen pixels so outbound/return (A->B vs B->A)
 * and rail speed tiers never overlap into muddy colors.
 */
export function getLaneOffsetPx(type: TripType): number {
  return TRIP_TYPE_META[type].laneOffsetPx;
}

/**
 * Distinct stroke dash pattern per transport type so rail tiers remain
 * distinguishable without relying solely on warm color hues.
 */
export function getRouteDashArray(type: TripType): string | undefined {
  return TRIP_TYPE_META[type].dashArray;
}

export function getTripBaseSegments(trip: TripItem): LngLat[][] {
  if (trip.type === "FLIGHT") {
    return getGreatCircleArc(trip.fromCoord, trip.toCoord);
  }
  if (trip.path && trip.path.length >= 2) {
    return [trip.path];
  }
  return [[trip.fromCoord, trip.toCoord]];
}

export function compareTripsByTime(
  a: TripItem,
  b: TripItem,
  { direction = "desc" }: { direction?: "asc" | "desc" } = {}
): number {
  const [first, second] = direction === "desc" ? [b, a] : [a, b];
  const dateDiff = first.date.localeCompare(second.date);
  if (dateDiff !== 0) return dateDiff;
  return (first.departTime ?? "").localeCompare(second.departTime ?? "");
}

/**
 * Aggregate trips by (type, fromId, toId) so each direction and mode
 * renders as one clean heat-graded lane instead of dozens of stacked lines.
 */
export function groupDirectedRoutes(trips: TripItem[]): DirectedRouteGroup[] {
  const groupMap = new Map<string, DirectedRouteGroup>();

  for (const trip of trips) {
    const key = `${trip.type}::${trip.fromId}::${trip.toId}`;
    let group = groupMap.get(key);
    if (!group) {
      group = {
        key,
        type: trip.type,
        fromId: trip.fromId,
        fromName: trip.fromName,
        toId: trip.toId,
        toName: trip.toName,
        trips: [],
        count: 0,
        baseSegments: getTripBaseSegments(trip),
      };
      groupMap.set(key, group);
    }
    group.trips.push(trip);
    group.count += 1;
    // Prefer a trip with a fuller rail path if the first one was short.
    if (
      trip.type !== "FLIGHT" &&
      trip.path &&
      trip.path.length > (group.baseSegments[0]?.length ?? 0)
    ) {
      group.baseSegments = [trip.path];
    }
  }

  // Draw low-frequency routes first so high-frequency heat arteries sit crisply on top.
  const groups = Array.from(groupMap.values());
  groups.sort((a, b) => a.count - b.count);
  return groups;
}

/**
 * Simplify consecutive screen points closer than minDistPx while preserving endpoints.
 */
export function simplifyScreenPoints(
  points: ScreenPoint[],
  minDistPx = DEFAULT_SIMPLIFY_MIN_DIST_PX
): ScreenPoint[] {
  if (points.length <= 2) return points;
  const simplified: ScreenPoint[] = [points[0]];
  let lastKept = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const point = points[i];
    if (Math.hypot(point.x - lastKept.x, point.y - lastKept.y) >= minDistPx) {
      simplified.push(point);
      lastKept = point;
    }
  }
  const endPoint = points[points.length - 1];
  if (Math.hypot(endPoint.x - lastKept.x, endPoint.y - lastKept.y) < MIN_ENDPOINT_SPAN_PX && simplified.length > 1) {
    simplified[simplified.length - 1] = endPoint;
  } else {
    simplified.push(endPoint);
  }
  return simplified;
}

function computeSegmentNormals(points: ScreenPoint[]): ScreenPoint[] {
  const normals: ScreenPoint[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    const dy = points[i + 1].y - points[i].y;
    const len = Math.hypot(dx, dy);
    if (len < GEOMETRY_EPSILON) {
      normals.push(normals[normals.length - 1] ?? { x: 0, y: 0 });
    } else {
      normals.push({ x: -dy / len, y: dx / len });
    }
  }
  return normals;
}

/**
 * Offset a screen-space polyline to its right-hand side by `offsetPx` pixels.
 * In screen coords (x right, y down), right-hand normal of (tx, ty) is (-ty, tx).
 */
export function offsetScreenPolyline(
  rawPoints: ScreenPoint[],
  offsetPx: number
): ScreenPoint[] {
  const points = simplifyScreenPoints(rawPoints, OFFSET_SIMPLIFY_MIN_DIST_PX);
  if (points.length < 2 || Math.abs(offsetPx) < MIN_OFFSET_PX) return points;

  const segNormals = computeSegmentNormals(points);
  const offsetPoints: ScreenPoint[] = [];

  for (let i = 0; i < points.length; i++) {
    let nx: number;
    let ny: number;
    let scale = 1;

    if (i === 0) {
      nx = segNormals[0].x;
      ny = segNormals[0].y;
    } else if (i === points.length - 1) {
      nx = segNormals[segNormals.length - 1].x;
      ny = segNormals[segNormals.length - 1].y;
    } else {
      const prevNormal = segNormals[i - 1];
      const nextNormal = segNormals[i];
      const mx = prevNormal.x + nextNormal.x;
      const my = prevNormal.y + nextNormal.y;
      const miterLen = Math.hypot(mx, my);
      if (miterLen < GEOMETRY_EPSILON) {
        nx = nextNormal.x;
        ny = nextNormal.y;
      } else {
        nx = mx / miterLen;
        ny = my / miterLen;
        const dot = nx * nextNormal.x + ny * nextNormal.y;
        scale = Math.min(MITER_SCALE_MAX, 1 / Math.max(MITER_DOT_MIN, dot));
      }
    }

    offsetPoints.push({
      x: points[i].x + nx * offsetPx * scale,
      y: points[i].y + ny * offsetPx * scale,
    });
  }

  return offsetPoints;
}

function getChevronFractions(totalLenPx: number): number[] {
  if (totalLenPx < SINGLE_ARROW_MAX_LEN_PX) return [0.52];
  if (totalLenPx < DOUBLE_ARROW_MAX_LEN_PX) return [0.34, 0.68];
  return [0.24, 0.5, 0.76];
}

/**
 * Compute crisp directional chevron arrows `[leftWing, tip, rightWing]` along a screen polyline.
 */
export function computeArrowChevrons(
  points: ScreenPoint[],
  coreWeight: number
): ScreenPoint[][] {
  if (points.length < 2) return [];

  const cumLen: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i < points.length; i++) {
    totalLen += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    cumLen.push(totalLen);
  }

  if (totalLen < MIN_ARROW_POLYLINE_PX) return [];

  const fractions = getChevronFractions(totalLen);
  const armLen = Math.min(
    MAX_CHEVRON_ARM_PX,
    Math.max(MIN_CHEVRON_ARM_PX, CHEVRON_BASE_ARM_PX + coreWeight * CHEVRON_WEIGHT_FACTOR)
  );
  const chevrons: ScreenPoint[][] = [];

  for (const frac of fractions) {
    const target = totalLen * frac;
    let segIdx = 0;
    while (segIdx < cumLen.length - 2 && cumLen[segIdx + 1] < target) {
      segIdx++;
    }
    const segStart = cumLen[segIdx];
    const segSpan = cumLen[segIdx + 1] - segStart;
    if (segSpan < CHEVRON_SPAN_EPSILON) continue;

    const t = (target - segStart) / segSpan;
    const startPt = points[segIdx];
    const endPt = points[segIdx + 1];
    const px = startPt.x + (endPt.x - startPt.x) * t;
    const py = startPt.y + (endPt.y - startPt.y) * t;

    const dx = endPt.x - startPt.x;
    const dy = endPt.y - startPt.y;
    const segLen = Math.hypot(dx, dy);
    if (segLen < CHEVRON_SPAN_EPSILON) continue;
    const tx = dx / segLen;
    const ty = dy / segLen;

    const tip: ScreenPoint = {
      x: px + tx * (armLen * CHEVRON_TIP_ADVANCE_RATIO),
      y: py + ty * (armLen * CHEVRON_TIP_ADVANCE_RATIO),
    };
    const leftWing: ScreenPoint = {
      x: tip.x + (CHEVRON_COS_BACK * tx - CHEVRON_SIN_BACK * ty) * armLen,
      y: tip.y + (CHEVRON_COS_BACK * ty + CHEVRON_SIN_BACK * tx) * armLen,
    };
    const rightWing: ScreenPoint = {
      x: tip.x + (CHEVRON_COS_BACK * tx + CHEVRON_SIN_BACK * ty) * armLen,
      y: tip.y + (CHEVRON_COS_BACK * ty - CHEVRON_SIN_BACK * tx) * armLen,
    };

    chevrons.push([leftWing, tip, rightWing]);
  }

  return chevrons;
}

/**
 * Shortest Euclidean distance in pixels from point P to segment AB.
 */
export function pointToSegmentDistPx(
  point: ScreenPoint,
  segStart: ScreenPoint,
  segEnd: ScreenPoint
): number {
  const dx = segEnd.x - segStart.x;
  const dy = segEnd.y - segStart.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < GEOMETRY_EPSILON) {
    return Math.hypot(point.x - segStart.x, point.y - segStart.y);
  }
  const t = Math.max(0, Math.min(1, ((point.x - segStart.x) * dx + (point.y - segStart.y) * dy) / lenSq));
  const projX = segStart.x + t * dx;
  const projY = segStart.y + t * dy;
  return Math.hypot(point.x - projX, point.y - projY);
}

/**
 * Shortest Euclidean distance in pixels from point P to a screen polyline.
 */
export function pointToPolylineDistPx(
  point: ScreenPoint,
  points: ScreenPoint[]
): number {
  if (points.length === 0) return Infinity;
  if (points.length === 1) return Math.hypot(point.x - points[0].x, point.y - points[0].y);
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const dist = pointToSegmentDistPx(point, points[i], points[i + 1]);
    if (dist < best) best = dist;
  }
  return best;
}
