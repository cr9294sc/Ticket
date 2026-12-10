import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isValidLngLat } from "@/core/geo";
import { parseLocationsMap, parseTripsBundle } from "@/core/validation";
import type { LocationNode, TripsBundle } from "@/types/travel";

const rootDir = path.resolve(__dirname, "../..");
const tripsPath = path.join(rootDir, "public/data/trips.json");
const locationsPath = path.join(rootDir, "public/data/locations.json");

describe("preprocessed travel data integrity", () => {
  it("loads valid trips.json and locations.json under 1MB without PII", () => {
    expect(fs.existsSync(tripsPath)).toBe(true);
    expect(fs.existsSync(locationsPath)).toBe(true);
    expect(fs.statSync(tripsPath).size).toBeLessThan(1_048_576);
    expect(fs.statSync(locationsPath).size).toBeLessThan(1_048_576);

    const rawTrips = fs.readFileSync(tripsPath, "utf-8");
    const bundle: TripsBundle = parseTripsBundle(JSON.parse(rawTrips));
    const locations: Record<string, LocationNode> = parseLocationsMap(
      JSON.parse(fs.readFileSync(locationsPath, "utf-8"))
    );

    expect(bundle.trips.length).toBeGreaterThanOrEqual(100);
    expect(Object.keys(locations).length).toBeGreaterThan(0);

    // Ensure no raw 18-digit ID numbers or 12306 order IDs leak into serialized data
    expect(rawTrips).not.toMatch(/\b\d{15,18}[Xx]?\b/);
    expect(rawTrips).not.toMatch(/\b[A-Z]\d{9,}\b/);

    let hasCurvedMultiStopRail = false;
    for (const trip of bundle.trips) {
      expect(isValidLngLat(trip.fromCoord)).toBe(true);
      expect(isValidLngLat(trip.toCoord)).toBe(true);
      expect(trip.distanceKm).toBeGreaterThan(0);

      if (trip.type !== "FLIGHT") {
        expect(trip.stops?.length ?? 0).toBeGreaterThanOrEqual(2);
        expect(trip.path?.length ?? 0).toBeGreaterThanOrEqual(2);
        if ((trip.path?.length ?? 0) > 15) {
          hasCurvedMultiStopRail = true;
        }
        for (const pt of trip.path ?? []) {
          expect(isValidLngLat(pt)).toBe(true);
        }
      }
    }

    expect(hasCurvedMultiStopRail).toBe(true);
  });
});
