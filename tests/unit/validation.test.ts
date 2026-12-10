import { describe, expect, it } from "vitest";
import { parseLocationsMap, parseTripsBundle } from "@/core/validation";

function makeValidBundle() {
  return {
    metadata: {
      generatedAt: "2026-01-01T00:00:00Z",
      totalKm: 1318,
      flightKm: 0,
      hsrKm: 1318,
      intercityKm: 0,
      trainKm: 0,
      totalCount: 1,
      flightCount: 0,
      hsrCount: 1,
      intercityCount: 0,
      trainCount: 0,
      airportCount: 0,
      stationCount: 2,
      earthLaps: 0.03,
      years: [2025],
    },
    trips: [
      {
        id: "trip-1",
        date: "2025-05-01",
        year: 2025,
        type: "HSR",
        code: "G2",
        fromId: "北京南",
        fromName: "北京南",
        fromCoord: [116.378, 39.865],
        toId: "上海虹桥",
        toName: "上海虹桥",
        toCoord: [121.32, 31.194],
        distanceKm: 1318,
        notes: "",
        stops: [
          {
            name: "北京南",
            coord: [116.378, 39.865],
            arr: "",
            dep: "09:00",
            day: 0,
            km: 0,
          },
          {
            name: "上海虹桥",
            coord: [121.32, 31.194],
            arr: "13:28",
            dep: "",
            day: 0,
            km: 1318,
          },
        ],
        path: [
          [116.378, 39.865],
          [121.32, 31.194],
        ],
      },
    ],
  };
}

function makeValidLocations() {
  return {
    北京南: {
      id: "北京南",
      name: "北京南站",
      city: "北京",
      country: "CN",
      kind: "station",
      coord: [116.378, 39.865],
      visitCount: 1,
    },
  };
}

describe("boundary validation for trips.json and locations.json", () => {
  it("accepts valid TripsBundle and locations map payloads", () => {
    const bundle = parseTripsBundle(makeValidBundle());
    const locs = parseLocationsMap(makeValidLocations());
    expect(bundle.trips).toHaveLength(1);
    expect(locs["北京南"]?.kind).toBe("station");
  });

  it("rejects non-object root payloads and malformed metadata", () => {
    expect(() => parseTripsBundle(null)).toThrow(/顶层对象/);
    expect(() => parseTripsBundle([])).toThrow(/顶层对象/);

    const badMeta = makeValidBundle();
    (badMeta.metadata as Record<string, unknown>).totalKm = "1318";
    expect(() => parseTripsBundle(badMeta)).toThrow(/metadata/);

    const missingTrips = makeValidBundle();
    (missingTrips as Record<string, unknown>).trips = {};
    expect(() => parseTripsBundle(missingTrips)).toThrow(/trips 必须为数组/);
  });

  it("rejects trips with invalid type, coordinates, distance, stops, or path", () => {
    const badType = makeValidBundle();
    (badType.trips[0] as Record<string, unknown>).type = "SUBWAY";
    expect(() => parseTripsBundle(badType)).toThrow(/第 1 条/);

    const badCoord = makeValidBundle();
    badCoord.trips[0].fromCoord = [220, 39.8];
    expect(() => parseTripsBundle(badCoord)).toThrow(/第 1 条/);

    const negativeDist = makeValidBundle();
    negativeDist.trips[0].distanceKm = -10;
    expect(() => parseTripsBundle(negativeDist)).toThrow(/第 1 条/);

    const badStop = makeValidBundle();
    (badStop.trips[0].stops![0] as Record<string, unknown>).km = "0";
    expect(() => parseTripsBundle(badStop)).toThrow(/第 1 条/);

    const badPath = makeValidBundle();
    badPath.trips[0].path = [[116.378, 95]];
    expect(() => parseTripsBundle(badPath)).toThrow(/第 1 条/);
  });

  it("rejects malformed locations payloads", () => {
    expect(() => parseLocationsMap([])).toThrow(/键值对象/);

    const badKind = makeValidLocations();
    (badKind["北京南"] as Record<string, unknown>).kind = "port";
    expect(() => parseLocationsMap(badKind)).toThrow(/北京南/);

    const badCoord = makeValidLocations();
    badCoord["北京南"].coord = [116.378, Number.NaN];
    expect(() => parseLocationsMap(badCoord)).toThrow(/北京南/);
  });
});
