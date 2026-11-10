import { describe, it, expect } from "vitest";
import {
  interpolateGreatCircle,
  buildFlightGeoJson,
  buildHsrGeoJson,
  buildHubsGeoJson,
} from "../../src/core/geo/maplibreGeo";
import type { TripEntity, LocationEntity } from "../../src/types/travel";

describe("maplibreGeo module", () => {
  it("interpolates great circle points properly", () => {
    // Beijing [116.4, 39.9] to Shanghai [121.4, 31.2]
    const p1: [number, number] = [116.4, 39.9];
    const p2: [number, number] = [121.4, 31.2];
    const points = interpolateGreatCircle(p1, p2, 10);

    expect(points.length).toBe(11);
    expect(points[0][0]).toBeCloseTo(p1[0], 2);
    expect(points[0][1]).toBeCloseTo(p1[1], 2);
    expect(points[10][0]).toBeCloseTo(p2[0], 2);
    expect(points[10][1]).toBeCloseTo(p2[1], 2);
  });

  it("builds flight geojson correctly", () => {
    const trip: TripEntity = {
      id: "trip-1",
      type: "FLIGHT",
      code: "CA1501",
      date: "2024-05-01",
      year: 2024,
      originId: "PEK",
      originName: "北京首都",
      originCity: "北京",
      originCoords: [116.58, 40.07],
      destId: "SHA",
      destName: "上海虹桥",
      destCity: "上海",
      destCoords: [121.33, 31.19],
      distanceKm: 1088,
      color: "#0284C7",
    };

    const geojson = buildFlightGeoJson([trip]);
    expect(geojson.type).toBe("FeatureCollection");
    expect(geojson.features.length).toBe(1);
    expect(geojson.features[0].properties.code).toBe("CA1501");
    expect(geojson.features[0].geometry.type).toBe("LineString");
    expect(geojson.features[0].geometry.coordinates.length).toBeGreaterThan(10);
  });

  it("builds hsr geojson correctly", () => {
    const trip: TripEntity = {
      id: "trip-2",
      type: "HSR",
      code: "G1",
      date: "2024-05-04",
      year: 2024,
      originId: "北京南",
      originName: "北京南",
      originCity: "北京",
      originCoords: [116.37, 39.86],
      destId: "上海虹桥",
      destName: "上海虹桥",
      destCity: "上海",
      destCoords: [121.32, 31.19],
      distanceKm: 1318,
      color: "#EA580C",
    };

    const geojson = buildHsrGeoJson([trip]);
    expect(geojson.type).toBe("FeatureCollection");
    expect(geojson.features.length).toBe(1);
    expect(geojson.features[0].properties.code).toBe("G1");
    expect(geojson.features[0].geometry.type).toBe("LineString");
  });

  it("builds hubs geojson correctly", () => {
    const trips: TripEntity[] = [
      {
        id: "trip-1",
        type: "FLIGHT",
        code: "CA1501",
        date: "2024-05-01",
        year: 2024,
        originId: "PEK",
        originName: "北京首都",
        originCity: "北京",
        originCoords: [116.58, 40.07],
        destId: "SHA",
        destName: "上海虹桥",
        destCity: "上海",
        destCoords: [121.33, 31.19],
        distanceKm: 1088,
        color: "#0284C7",
      },
    ];

    const locations: Record<string, LocationEntity> = {
      PEK: {
        id: "PEK",
        name: "北京首都",
        shortName: "首都",
        city: "北京",
        type: "AIRPORT",
        coordinates: [116.58, 40.07],
      },
      SHA: {
        id: "SHA",
        name: "上海虹桥",
        shortName: "虹桥",
        city: "上海",
        type: "AIRPORT",
        coordinates: [121.33, 31.19],
      },
    };

    const hubs = buildHubsGeoJson(trips, locations);
    expect(hubs.features.length).toBe(2);
    expect(hubs.features[0].geometry.type).toBe("Point");
  });
});
