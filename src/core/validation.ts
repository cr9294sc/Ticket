import { isValidLngLat } from "@/core/geo";
import type {
  LocationNode,
  TrainStop,
  TravelMetadata,
  TripItem,
  TripsBundle,
  TripType,
} from "@/types/travel";

const VALID_TRIP_TYPES = new Set<TripType>(["FLIGHT", "HSR", "INTERCITY", "TRAIN"]);

const REQUIRED_METADATA_NUMBERS: ReadonlyArray<keyof TravelMetadata> = [
  "totalKm",
  "flightKm",
  "hsrKm",
  "trainKm",
  "totalCount",
  "flightCount",
  "hsrCount",
  "trainCount",
  "airportCount",
  "stationCount",
  "earthLaps",
];

const OPTIONAL_METADATA_NUMBERS: ReadonlyArray<keyof TravelMetadata> = [
  "intercityKm",
  "intercityCount",
  "totalPrice",
  "flightPrice",
  "railPrice",
];

const OPTIONAL_TRIP_STRINGS: ReadonlyArray<keyof TripItem> = [
  "departTime",
  "model",
  "seat",
  "timetableVersion",
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidMetadata(value: unknown): value is TravelMetadata {
  if (!isPlainObject(value)) return false;
  if (typeof value.generatedAt !== "string") return false;
  if (!Array.isArray(value.years) || !value.years.every(isFiniteNumber)) return false;

  for (const field of REQUIRED_METADATA_NUMBERS) {
    if (!isFiniteNumber(value[field])) return false;
  }
  for (const field of OPTIONAL_METADATA_NUMBERS) {
    const raw = value[field];
    if (raw !== undefined && !isFiniteNumber(raw)) return false;
  }
  return true;
}

function isValidTrainStop(value: unknown): value is TrainStop {
  if (!isPlainObject(value)) return false;
  return (
    isNonEmptyString(value.name) &&
    isValidLngLat(value.coord) &&
    typeof value.arr === "string" &&
    typeof value.dep === "string" &&
    isFiniteNumber(value.day) &&
    isFiniteNumber(value.km)
  );
}

export function isValidTripItem(value: unknown): value is TripItem {
  if (!isPlainObject(value)) return false;
  if (
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.date) ||
    !isNonEmptyString(value.fromId) ||
    !isNonEmptyString(value.toId)
  ) {
    return false;
  }
  if (
    typeof value.code !== "string" ||
    typeof value.fromName !== "string" ||
    typeof value.toName !== "string" ||
    typeof value.notes !== "string"
  ) {
    return false;
  }
  if (
    !isFiniteNumber(value.year) ||
    typeof value.type !== "string" ||
    !VALID_TRIP_TYPES.has(value.type as TripType) ||
    !isValidLngLat(value.fromCoord) ||
    !isValidLngLat(value.toCoord) ||
    !isFiniteNumber(value.distanceKm) ||
    value.distanceKm < 0
  ) {
    return false;
  }

  for (const field of OPTIONAL_TRIP_STRINGS) {
    const raw = value[field];
    if (raw !== undefined && typeof raw !== "string") return false;
  }
  if (value.price !== undefined && !isFiniteNumber(value.price)) return false;
  if (value.stops !== undefined && (!Array.isArray(value.stops) || !value.stops.every(isValidTrainStop))) {
    return false;
  }
  if (value.path !== undefined && (!Array.isArray(value.path) || !value.path.every(isValidLngLat))) {
    return false;
  }
  return true;
}

export function isValidLocationNode(value: unknown): value is LocationNode {
  if (!isPlainObject(value)) return false;
  return (
    isNonEmptyString(value.id) &&
    typeof value.name === "string" &&
    typeof value.city === "string" &&
    typeof value.country === "string" &&
    (value.kind === "airport" || value.kind === "station") &&
    isValidLngLat(value.coord) &&
    isFiniteNumber(value.visitCount)
  );
}

/**
 * Validate untrusted trips.json payload at the fetch boundary.
 */
export function parseTripsBundle(raw: unknown): TripsBundle {
  if (!isPlainObject(raw)) {
    throw new Error("行程数据格式无效：缺少顶层对象");
  }
  if (!isValidMetadata(raw.metadata)) {
    throw new Error("行程数据格式无效：metadata 字段异常");
  }
  if (!Array.isArray(raw.trips)) {
    throw new Error("行程数据格式无效：trips 必须为数组");
  }
  for (let i = 0; i < raw.trips.length; i++) {
    if (!isValidTripItem(raw.trips[i])) {
      throw new Error(`行程数据格式无效：第 ${i + 1} 条记录校验失败`);
    }
  }
  return {
    metadata: raw.metadata,
    trips: raw.trips as TripItem[],
  };
}

/**
 * Validate untrusted locations.json payload at the fetch boundary.
 */
export function parseLocationsMap(raw: unknown): Record<string, LocationNode> {
  if (!isPlainObject(raw)) {
    throw new Error("地点数据格式无效：必须为键值对象");
  }
  for (const [key, node] of Object.entries(raw)) {
    if (!isValidLocationNode(node)) {
      throw new Error(`地点数据格式无效：节点 "${key}" 校验失败`);
    }
  }
  return raw as Record<string, LocationNode>;
}
