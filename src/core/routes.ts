import { greatCircleArc } from "@/core/geo";
import type { LngLat, TripItem, TripType } from "@/types/travel";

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

/**
 * Apple-inspired speed-ordered warm rail palette (HSR > INTERCITY > TRAIN)
 * and cool system blue flight palette.
 */
export function getRoutePalette(type: TripType, dark: boolean): RoutePalette {
  const palettes = TRIP_TYPE_META[type].palette;
  return dark ? palettes.dark : palettes.light;
}

/**
 * Compute heat-graded stroke width, opacity, and soft glow for a trip count.
 */
export function getHeatRouteStyle(
  type: TripType,
  count: number,
  dark: boolean
): HeatRouteStyle {
  const palette = getRoutePalette(type, dark);
  const safeCount = Math.max(1, count);
  const intensity = Math.min(1, Math.log1p(safeCount - 1) / Math.log1p(25));

  const coreWeight = Number((1.65 + intensity * 2.85).toFixed(2));
  const coreOpacity = Number((0.72 + intensity * 0.28).toFixed(2));
  const haloWeight = safeCount >= 2 ? Number((coreWeight + 4.5 + intensity * 4.5).toFixed(2)) : 0;
  const haloOpacity =
    safeCount >= 2
      ? Number(((dark ? 0.14 : 0.11) + intensity * (dark ? 0.18 : 0.14)).toFixed(2))
      : 0;
  const filamentWeight = safeCount >= 5 ? Number((1.0 + intensity * 0.65).toFixed(2)) : 0;
  const filamentOpacity = safeCount >= 5 ? Number((0.38 + intensity * 0.34).toFixed(2)) : 0;

  return {
    color: intensity >= 0.45 ? palette.hot : palette.base,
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

/**
 * Aggregate trips by (type, fromId, toId) so each direction and mode
 * renders as one clean heat-graded lane instead of dozens of stacked lines.
 */
export function groupDirectedRoutes(trips: TripItem[]): DirectedRouteGroup[] {
  const map = new Map<string, DirectedRouteGroup>();

  for (const trip of trips) {
    const key = `${trip.type}::${trip.fromId}::${trip.toId}`;
    let group = map.get(key);
    if (!group) {
      const baseSegments =
        trip.type === "FLIGHT"
          ? greatCircleArc(trip.fromCoord, trip.toCoord)
          : trip.path && trip.path.length >= 2
            ? [trip.path]
            : [[trip.fromCoord, trip.toCoord]];

      group = {
        key,
        type: trip.type,
        fromId: trip.fromId,
        fromName: trip.fromName,
        toId: trip.toId,
        toName: trip.toName,
        trips: [],
        count: 0,
        baseSegments,
      };
      map.set(key, group);
    }
    group.trips.push(trip);
    group.count += 1;
    // Prefer a trip with a fuller rail path if the first one was short
    if (
      trip.type !== "FLIGHT" &&
      trip.path &&
      trip.path.length > (group.baseSegments[0]?.length ?? 0)
    ) {
      group.baseSegments = [trip.path];
    }
  }

  // Draw low-frequency routes first so high-frequency heat arteries sit crisply on top
  const groups = Array.from(map.values());
  groups.sort((a, b) => a.count - b.count);
  return groups;
}

/**
 * Simplify consecutive screen points closer than minDistPx while preserving endpoints.
 */
export function simplifyScreenPoints(
  points: ScreenPoint[],
  minDistPx = 3
): ScreenPoint[] {
  if (points.length <= 2) return points;
  const out: ScreenPoint[] = [points[0]];
  let last = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    if (Math.hypot(p.x - last.x, p.y - last.y) >= minDistPx) {
      out.push(p);
      last = p;
    }
  }
  const end = points[points.length - 1];
  if (Math.hypot(end.x - last.x, end.y - last.y) < 0.5 && out.length > 1) {
    out[out.length - 1] = end;
  } else {
    out.push(end);
  }
  return out;
}

/**
 * Offset a screen-space polyline to its right-hand side by `offsetPx` pixels.
 * In screen coords (x right, y down), right-hand normal of (tx, ty) is (-ty, tx).
 */
export function offsetScreenPolyline(
  rawPoints: ScreenPoint[],
  offsetPx: number
): ScreenPoint[] {
  const pts = simplifyScreenPoints(rawPoints, 3.5);
  if (pts.length < 2 || Math.abs(offsetPx) < 0.05) return pts;

  const segNormals: ScreenPoint[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    const dy = pts[i + 1].y - pts[i].y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) {
      segNormals.push(segNormals[segNormals.length - 1] ?? { x: 0, y: 0 });
    } else {
      segNormals.push({ x: -dy / len, y: dx / len });
    }
  }

  const out: ScreenPoint[] = [];
  for (let i = 0; i < pts.length; i++) {
    let nx: number;
    let ny: number;
    let scale = 1;

    if (i === 0) {
      nx = segNormals[0].x;
      ny = segNormals[0].y;
    } else if (i === pts.length - 1) {
      nx = segNormals[segNormals.length - 1].x;
      ny = segNormals[segNormals.length - 1].y;
    } else {
      const n1 = segNormals[i - 1];
      const n2 = segNormals[i];
      const mx = n1.x + n2.x;
      const my = n1.y + n2.y;
      const mlen = Math.hypot(mx, my);
      if (mlen < 1e-6) {
        nx = n2.x;
        ny = n2.y;
      } else {
        nx = mx / mlen;
        ny = my / mlen;
        const dot = nx * n2.x + ny * n2.y;
        scale = Math.min(1.5, 1 / Math.max(0.5, dot));
      }
    }

    out.push({
      x: pts[i].x + nx * offsetPx * scale,
      y: pts[i].y + ny * offsetPx * scale,
    });
  }

  return out;
}

/**
 * Compute crisp directional chevron arrows `[leftWing, tip, rightWing]` along a screen polyline.
 */
export function computeArrowChevrons(
  pts: ScreenPoint[],
  coreWeight: number
): ScreenPoint[][] {
  if (pts.length < 2) return [];

  const cumLen: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i < pts.length; i++) {
    totalLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    cumLen.push(totalLen);
  }

  if (totalLen < 28) return [];

  let fractions: number[];
  if (totalLen < 120) {
    fractions = [0.52];
  } else if (totalLen < 280) {
    fractions = [0.34, 0.68];
  } else {
    fractions = [0.24, 0.5, 0.76];
  }

  const armLen = Math.min(6.4, Math.max(4.4, 4.0 + coreWeight * 0.45));
  const cosBack = -0.848; // cos(148 deg)
  const sinBack = 0.53; // sin(148 deg)
  const chevrons: ScreenPoint[][] = [];

  for (const frac of fractions) {
    const target = totalLen * frac;
    let segIdx = 0;
    while (segIdx < cumLen.length - 2 && cumLen[segIdx + 1] < target) {
      segIdx++;
    }
    const segStart = cumLen[segIdx];
    const segEnd = cumLen[segIdx + 1];
    const segSpan = segEnd - segStart;
    if (segSpan < 1e-4) continue;

    const t = (target - segStart) / segSpan;
    const p0 = pts[segIdx];
    const p1 = pts[segIdx + 1];
    const px = p0.x + (p1.x - p0.x) * t;
    const py = p0.y + (p1.y - p0.y) * t;

    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) continue;
    const tx = dx / len;
    const ty = dy / len;

    const tip: ScreenPoint = {
      x: px + tx * (armLen * 0.42),
      y: py + ty * (armLen * 0.42),
    };
    const leftWing: ScreenPoint = {
      x: tip.x + (cosBack * tx - sinBack * ty) * armLen,
      y: tip.y + (cosBack * ty + sinBack * tx) * armLen,
    };
    const rightWing: ScreenPoint = {
      x: tip.x + (cosBack * tx + sinBack * ty) * armLen,
      y: tip.y + (cosBack * ty - sinBack * tx) * armLen,
    };

    chevrons.push([leftWing, tip, rightWing]);
  }

  return chevrons;
}

/**
 * Shortest Euclidean distance in pixels from point P to segment AB.
 */
export function pointToSegmentDistPx(
  p: ScreenPoint,
  a: ScreenPoint,
  b: ScreenPoint
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

/**
 * Shortest Euclidean distance in pixels from point P to a screen polyline.
 */
export function pointToPolylineDistPx(
  p: ScreenPoint,
  pts: ScreenPoint[]
): number {
  if (pts.length === 0) return Infinity;
  if (pts.length === 1) return Math.hypot(p.x - pts[0].x, p.y - pts[0].y);
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = pointToSegmentDistPx(p, pts[i], pts[i + 1]);
    if (d < best) best = d;
  }
  return best;
}
