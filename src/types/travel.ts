export type TripType = "FLIGHT" | "HSR" | "INTERCITY" | "TRAIN";

/** Strictly [lng, lat] in WGS-84 */
export type LngLat = [number, number];

export type BasemapMode = "auto" | "osm";
export type TransportFilter = "ALL" | "FLIGHT" | "RAIL";

export interface TrainStop {
  name: string;
  coord: LngLat;
  arr: string;
  dep: string;
  day: number;
  km: number;
}

export interface TripItem {
  id: string;
  date: string;
  year: number;
  type: TripType;
  code: string;
  fromId: string;
  fromName: string;
  fromCoord: LngLat;
  toId: string;
  toName: string;
  toCoord: LngLat;
  distanceKm: number;
  notes: string;
  departTime?: string;
  price?: number;
  model?: string;
  seat?: string;
  timetableVersion?: string;
  stops?: TrainStop[];
  path?: LngLat[];
}

export interface LocationNode {
  id: string;
  name: string;
  city: string;
  country: string;
  kind: "airport" | "station";
  coord: LngLat;
  visitCount: number;
}

export interface TravelMetadata {
  generatedAt: string;
  totalKm: number;
  flightKm: number;
  hsrKm: number;
  intercityKm?: number;
  trainKm: number;
  totalCount: number;
  flightCount: number;
  hsrCount: number;
  intercityCount?: number;
  trainCount: number;
  airportCount: number;
  stationCount: number;
  earthLaps: number;
  totalPrice?: number;
  flightPrice?: number;
  railPrice?: number;
  years: number[];
}

export interface TripsBundle {
  metadata: TravelMetadata;
  trips: TripItem[];
}
