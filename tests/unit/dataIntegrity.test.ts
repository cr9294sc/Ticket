import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isValidLngLat } from "@/core/geo";
import type { LocationNode, TripsBundle } from "@/types/travel";

const rootDir = path.resolve(__dirname, "../..");
const tripsPath = path.join(rootDir, "public/data/trips.json");
const locationsPath = path.join(rootDir, "public/data/locations.json");

describe("preprocessed travel data integrity", () => {
  it("loads valid trips.json and locations.json under 1MB", () => {
    expect(fs.existsSync(tripsPath)).toBe(true);
    expect(fs.existsSync(locationsPath)).toBe(true);
    expect(fs.statSync(tripsPath).size).toBeLessThan(1_048_576);
    expect(fs.statSync(locationsPath).size).toBeLessThan(1_048_576);

    const bundle = JSON.parse(fs.readFileSync(tripsPath, "utf-8")) as TripsBundle;
    const locations = JSON.parse(
      fs.readFileSync(locationsPath, "utf-8")
    ) as Record<string, LocationNode>;

    expect(bundle.trips.length).toBeGreaterThan(0);
    expect(Object.keys(locations).length).toBeGreaterThan(0);

    for (const trip of bundle.trips) {
      expect(isValidLngLat(trip.fromCoord)).toBe(true);
      expect(isValidLngLat(trip.toCoord)).toBe(true);
      expect(trip.distanceKm).toBeGreaterThan(0);

      if (trip.type !== "FLIGHT") {
        expect(trip.stops?.length ?? 0).toBeGreaterThanOrEqual(2);
        expect(trip.path?.length ?? 0).toBeGreaterThanOrEqual(2);
        for (const pt of trip.path ?? []) {
          expect(isValidLngLat(pt)).toBe(true);
        }
      }
    }

    const g1 = bundle.trips.find((t) => t.code === "G1");
    expect(g1).toBeDefined();
    expect(g1?.path?.length ?? 0).toBeGreaterThan(15);
  });
});
