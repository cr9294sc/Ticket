import { describe, expect, it } from "vitest";
import {
  computeStats,
  formatCurrency,
  formatDistance,
  getGreatCircleArc,
  haversineKm,
  isValidLngLat,
  toLeafletLatLng,
} from "@/core/geo";
import type { LngLat, TripItem } from "@/types/travel";

describe("geo utilities", () => {
  it("computes accurate Haversine distance between PEK and SHA", () => {
    const pek: LngLat = [116.5967, 40.07735];
    const sha: LngLat = [121.33426, 31.1981];
    const km = haversineKm(pek, sha);
    expect(km).toBeGreaterThan(1065);
    expect(km).toBeLessThan(1085);
    expect(haversineKm(pek, pek)).toBe(0);
  });

  it("handles invalid coordinates safely", () => {
    expect(isValidLngLat([116.5, 40.0])).toBe(true);
    expect(isValidLngLat([200, 40])).toBe(false);
    expect(isValidLngLat([Number.NaN, 40])).toBe(false);
    expect(haversineKm([Number.NaN, 0], [0, 0])).toBe(0);
  });

  it("converts [lng, lat] to Leaflet [lat, lng]", () => {
    expect(toLeafletLatLng([116.38, 39.86])).toEqual([39.86, 116.38]);
  });

  it("renders northern great-circle arc curving north of straight midpoint", () => {
    const pek: LngLat = [116.5967, 40.07735];
    const lhr: LngLat = [-0.45991, 51.47075];
    const parts = getGreatCircleArc(pek, lhr, 32);
    expect(parts.length).toBe(1);
    const arc = parts[0];
    expect(arc[0]).toEqual(pek);
    expect(arc[arc.length - 1]).toEqual(lhr);
    const mid = arc[Math.floor(arc.length / 2)];
    expect(mid[1]).toBeGreaterThan(60); // Great circle PEK->LHR passes far north
  });

  it("splits trans-Pacific arcs cleanly across the antimeridian", () => {
    const pek: LngLat = [116.5967, 40.07735];
    const sfo: LngLat = [-122.375, 37.619];
    const parts = getGreatCircleArc(pek, sfo, 48);
    expect(parts.length).toBe(2);
    for (const part of parts) {
      for (let i = 1; i < part.length; i++) {
        expect(Math.abs(part[i][0] - part[i - 1][0])).toBeLessThanOrEqual(180);
      }
    }
  });

  it("computes trip statistics and formats distance", () => {
    const trips: TripItem[] = [
      {
        id: "1",
        date: "2024-01-01",
        year: 2024,
        type: "FLIGHT",
        code: "CA1501",
        fromId: "PEK",
        fromName: "北京首都",
        fromCoord: [116.6, 40.08],
        toId: "SHA",
        toName: "上海虹桥",
        toCoord: [121.33, 31.2],
        distanceKm: 1074.5,
        price: 810,
        notes: "",
      },
      {
        id: "2",
        date: "2024-01-02",
        year: 2024,
        type: "HSR",
        code: "G2",
        fromId: "上海虹桥",
        fromName: "上海虹桥",
        fromCoord: [121.32, 31.19],
        toId: "北京南",
        toName: "北京南",
        toCoord: [116.38, 39.86],
        distanceKm: 1323,
        price: 553.5,
        notes: "",
      },
      {
        id: "3",
        date: "2024-01-03",
        year: 2024,
        type: "TRAIN",
        code: "Z1",
        fromId: "北京西",
        fromName: "北京西",
        fromCoord: [116.32, 39.89],
        toId: "长沙",
        toName: "长沙",
        toCoord: [113.01, 28.19],
        distanceKm: 1587,
        price: 332,
        notes: "",
      },
      {
        id: "4",
        date: "2024-01-04",
        year: 2024,
        type: "INTERCITY",
        code: "C7682",
        fromId: "中山北",
        fromName: "中山北",
        fromCoord: [113.38, 22.55],
        toId: "广州南",
        toName: "广州南",
        toCoord: [113.26, 22.99],
        distanceKm: 52.5,
        price: 40,
        notes: "",
      },
    ];
    const stats = computeStats(trips);
    expect(stats.flightCount).toBe(1);
    expect(stats.hsrCount).toBe(1);
    expect(stats.intercityCount).toBe(1);
    expect(stats.trainCount).toBe(1);
    expect(stats.railCount).toBe(3);
    expect(stats.airportCount).toBe(2);
    expect(stats.stationCount).toBe(6);
    expect(stats.totalKm).toBe(4037);
    expect(stats.flightSpend).toBe(810);
    expect(stats.hsrSpend).toBe(553.5);
    expect(stats.intercitySpend).toBe(40);
    expect(stats.trainSpend).toBe(332);
    expect(stats.railSpend).toBe(925.5);
    expect(stats.totalSpend).toBe(1735.5);
    expect(formatDistance(12345.6)).toBe("12,346");
    expect(formatCurrency(0)).toBe("¥0");
    expect(formatCurrency(1830)).toBe("¥1,830");
    expect(formatCurrency(5847.5)).toBe("¥5,847.5");
  });
});
