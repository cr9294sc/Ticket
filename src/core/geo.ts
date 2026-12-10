import type { LngLat, TripItem } from "@/types/travel";

export const EARTH_RADIUS_KM = 6371.0088;
export const EARTH_CIRCUMFERENCE_KM = 40075.017;

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function isValidLngLat(coord: unknown): coord is LngLat {
  if (!Array.isArray(coord) || coord.length < 2) return false;
  const [lng, lat] = coord;
  return (
    typeof lng === "number" &&
    typeof lat === "number" &&
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    lng >= -180 &&
    lng <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

/**
 * Convert WGS-84 [lng, lat] to Leaflet [lat, lng].
 */
export function toLeafletLatLng(coord: LngLat): [number, number] {
  return [coord[1], coord[0]];
}

/**
 * Compute exact spherical Haversine distance in kilometers.
 */
export function haversineKm(a: LngLat, b: LngLat): number {
  if (!isValidLngLat(a) || !isValidLngLat(b)) return 0;
  const lng1 = a[0] * DEG_TO_RAD;
  const lat1 = a[1] * DEG_TO_RAD;
  const lng2 = b[0] * DEG_TO_RAD;
  const lat2 = b[1] * DEG_TO_RAD;

  const dlat = lat2 - lat1;
  const dlng = lng2 - lng1;
  const sinDlat = Math.sin(dlat / 2);
  const sinDlng = Math.sin(dlng / 2);
  const h =
    sinDlat * sinDlat +
    Math.cos(lat1) * Math.cos(lat2) * sinDlng * sinDlng;
  const clamped = Math.min(1, Math.max(0, h));
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(clamped));
}

function toUnitVec(lngDeg: number, latDeg: number): [number, number, number] {
  const lng = lngDeg * DEG_TO_RAD;
  const lat = latDeg * DEG_TO_RAD;
  const cosLat = Math.cos(lat);
  return [cosLat * Math.cos(lng), cosLat * Math.sin(lng), Math.sin(lat)];
}

function toLngLat(x: number, y: number, z: number): LngLat {
  const hyp = Math.hypot(x, y);
  const lat = Math.atan2(z, hyp) * RAD_TO_DEG;
  const lng = Math.atan2(y, x) * RAD_TO_DEG;
  return [lng, lat];
}

/**
 * Generate spherical linear interpolation (Slerp) great-circle arc segments.
 * Splits into multiple segments when crossing the +-180 deg antimeridian so
 * Leaflet renders trans-Pacific routes without horizontal wrap artifacts.
 */
export function greatCircleArc(
  start: LngLat,
  end: LngLat,
  numSegments?: number
): LngLat[][] {
  if (!isValidLngLat(start) || !isValidLngLat(end)) return [];

  const distKm = haversineKm(start, end);
  if (distKm < 0.05) {
    return [[start, end]];
  }

  const segments =
    numSegments && numSegments >= 2
      ? Math.round(numSegments)
      : Math.min(96, Math.max(16, Math.ceil(distKm / 80)));

  const v1 = toUnitVec(start[0], start[1]);
  const v2 = toUnitVec(end[0], end[1]);
  const dot = Math.min(1, Math.max(-1, v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]));
  const omega = Math.acos(dot);
  const sinOmega = Math.sin(omega);

  const rawPoints: LngLat[] = [start];
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    let x: number;
    let y: number;
    let z: number;
    if (sinOmega < 1e-6) {
      x = v1[0] * (1 - t) + v2[0] * t;
      y = v1[1] * (1 - t) + v2[1] * t;
      z = v1[2] * (1 - t) + v2[2] * t;
    } else {
      const w1 = Math.sin((1 - t) * omega) / sinOmega;
      const w2 = Math.sin(t * omega) / sinOmega;
      x = w1 * v1[0] + w2 * v2[0];
      y = w1 * v1[1] + w2 * v2[1];
      z = w1 * v1[2] + w2 * v2[2];
    }
    rawPoints.push(toLngLat(x, y, z));
  }
  rawPoints.push(end);

  // Split at antimeridian (+-180 deg longitude jump > 180)
  const parts: LngLat[][] = [[]];
  for (let i = 0; i < rawPoints.length; i++) {
    const curr = rawPoints[i];
    const currentPart = parts[parts.length - 1];
    if (currentPart.length > 0) {
      const prev = currentPart[currentPart.length - 1];
      const dlng = curr[0] - prev[0];
      if (Math.abs(dlng) > 180) {
        // Interpolate crossing latitude at +/-180
        const sign = dlng > 0 ? -1 : 1; // If jumped -179 -> +179, prev went across -180
        const prevUnwrapped = prev[0];
        const currUnwrapped = curr[0] + sign * 360;
        const borderLng = sign > 0 ? 180 : -180;
        const denom = currUnwrapped - prevUnwrapped;
        const ratio = Math.abs(denom) > 1e-9 ? (borderLng - prevUnwrapped) / denom : 0.5;
        const crossLat = prev[1] + ratio * (curr[1] - prev[1]);

        currentPart.push([borderLng, crossLat]);
        parts.push([[-borderLng, crossLat], curr]);
        continue;
      }
    }
    currentPart.push(curr);
  }

  return parts.filter((p) => p.length >= 2);
}

export function formatDistance(km: number): string {
  if (!Number.isFinite(km)) return "0";
  return Math.round(km).toLocaleString("zh-CN");
}

export function formatCurrency(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "¥0";
  const rounded = Math.round(amount * 10) / 10;
  const hasDecimal = Math.abs(rounded - Math.round(rounded)) > 1e-6;
  return `¥${rounded.toLocaleString("zh-CN", {
    minimumFractionDigits: hasDecimal ? 1 : 0,
    maximumFractionDigits: hasDecimal ? 1 : 0,
  })}`;
}

export interface ComputedStats {
  totalKm: number;
  flightKm: number;
  hsrKm: number;
  intercityKm: number;
  trainKm: number;
  railKm: number;
  totalCount: number;
  flightCount: number;
  hsrCount: number;
  intercityCount: number;
  trainCount: number;
  railCount: number;
  airportCount: number;
  stationCount: number;
  earthLaps: number;
  totalSpend: number;
  flightSpend: number;
  railSpend: number;
  hsrSpend: number;
  intercitySpend: number;
  trainSpend: number;
}

export function computeStats(trips: TripItem[]): ComputedStats {
  let flightKm = 0;
  let hsrKm = 0;
  let intercityKm = 0;
  let trainKm = 0;
  let flightSpend = 0;
  let hsrSpend = 0;
  let intercitySpend = 0;
  let trainSpend = 0;
  let flightCount = 0;
  let hsrCount = 0;
  let intercityCount = 0;
  let trainCount = 0;
  const airports = new Set<string>();
  const stations = new Set<string>();

  for (const t of trips) {
    const fare = Number.isFinite(t.price) ? (t.price as number) : 0;
    if (t.type === "FLIGHT") {
      flightKm += t.distanceKm;
      flightSpend += fare;
      flightCount += 1;
      airports.add(t.fromId);
      airports.add(t.toId);
    } else if (t.type === "HSR") {
      hsrKm += t.distanceKm;
      hsrSpend += fare;
      hsrCount += 1;
      stations.add(t.fromId);
      stations.add(t.toId);
    } else if (t.type === "INTERCITY") {
      intercityKm += t.distanceKm;
      intercitySpend += fare;
      intercityCount += 1;
      stations.add(t.fromId);
      stations.add(t.toId);
    } else {
      trainKm += t.distanceKm;
      trainSpend += fare;
      trainCount += 1;
      stations.add(t.fromId);
      stations.add(t.toId);
    }
  }

  const railKm = hsrKm + intercityKm + trainKm;
  const totalKm = flightKm + railKm;
  const railSpend = hsrSpend + intercitySpend + trainSpend;
  const totalSpend = flightSpend + railSpend;
  return {
    totalKm: Math.round(totalKm * 10) / 10,
    flightKm: Math.round(flightKm * 10) / 10,
    hsrKm: Math.round(hsrKm * 10) / 10,
    intercityKm: Math.round(intercityKm * 10) / 10,
    trainKm: Math.round(trainKm * 10) / 10,
    railKm: Math.round(railKm * 10) / 10,
    totalCount: trips.length,
    flightCount,
    hsrCount,
    intercityCount,
    trainCount,
    railCount: hsrCount + intercityCount + trainCount,
    airportCount: airports.size,
    stationCount: stations.size,
    earthLaps: Math.round((totalKm / EARTH_CIRCUMFERENCE_KM) * 100) / 100,
    totalSpend: Math.round(totalSpend * 10) / 10,
    flightSpend: Math.round(flightSpend * 10) / 10,
    railSpend: Math.round(railSpend * 10) / 10,
    hsrSpend: Math.round(hsrSpend * 10) / 10,
    intercitySpend: Math.round(intercitySpend * 10) / 10,
    trainSpend: Math.round(trainSpend * 10) / 10,
  };
}
