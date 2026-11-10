import type { TripEntity, LocationEntity } from "../../types/travel";

/**
 * Spherical interpolation for great circle arcs (Geodesic on Mercator projection).
 */
export function interpolateGreatCircle(
  [lng1, lat1]: [number, number],
  [lng2, lat2]: [number, number],
  points = 48,
): [number, number][] {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;

  const φ1 = toRad(lat1);
  const λ1 = toRad(lng1);
  const φ2 = toRad(lat2);
  const λ2 = toRad(lng2);

  const d =
    2 *
    Math.asin(
      Math.sqrt(
        Math.sin((φ2 - φ1) / 2) ** 2 +
          Math.cos(φ1) * Math.cos(φ2) * Math.sin((λ2 - λ1) / 2) ** 2,
      ),
    );

  if (d < 1e-6) return [[lng1, lat1], [lng2, lat2]];

  const coords: [number, number][] = [];
  for (let i = 0; i <= points; i++) {
    const f = i / points;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
    const z = A * Math.sin(φ1) + B * Math.sin(φ2);
    const φ = Math.atan2(z, Math.sqrt(x * x + y * y));
    const λ = Math.atan2(y, x);
    coords.push([toDeg(λ), toDeg(φ)]);
  }
  return coords;
}

export function buildFlightGeoJson(trips: TripEntity[]): GeoJSON.FeatureCollection<GeoJSON.LineString> {
  const flights = trips.filter((t) => t.type === "FLIGHT");
  const corridorCount = new Map<string, number>();

  for (const t of flights) {
    const key = [t.originId, t.destId].sort().join("-");
    corridorCount.set(key, (corridorCount.get(key) || 0) + 1);
  }

  const features: GeoJSON.Feature<GeoJSON.LineString>[] = flights.map((t) => {
    const key = [t.originId, t.destId].sort().join("-");
    const freq = corridorCount.get(key) || 1;
    const coords = interpolateGreatCircle(t.originCoords, t.destCoords, 48);

    return {
      type: "Feature",
      geometry: {
        type: "LineString",
        coordinates: coords,
      },
      properties: {
        id: t.id,
        code: t.code,
        type: t.type,
        originId: t.originId,
        destId: t.destId,
        originName: t.originName,
        destName: t.destName,
        originCity: t.originCity,
        destCity: t.destCity,
        distanceKm: t.distanceKm,
        date: t.date,
        airlineName: t.airlineName,
        color: t.color || "#0284C7",
        freq,
      },
    };
  });

  return {
    type: "FeatureCollection",
    features,
  };
}

export function buildHsrGeoJson(trips: TripEntity[]): GeoJSON.FeatureCollection<GeoJSON.LineString> {
  const trains = trips.filter((t) => t.type === "HSR");

  const features: GeoJSON.Feature<GeoJSON.LineString>[] = trains.map((t) => {
    const coords =
      t.trackCoords && t.trackCoords.length >= 2
        ? t.trackCoords
        : [t.originCoords, t.destCoords];

    return {
      type: "Feature",
      geometry: {
        type: "LineString",
        coordinates: coords,
      },
      properties: {
        id: t.id,
        code: t.code,
        type: t.type,
        originId: t.originId,
        destId: t.destId,
        originName: t.originName,
        destName: t.destName,
        originCity: t.originCity,
        destCity: t.destCity,
        distanceKm: t.distanceKm,
        date: t.date,
        railClass: t.railClass,
        color: t.color || "#EA580C",
      },
    };
  });

  return {
    type: "FeatureCollection",
    features,
  };
}

export function buildHubsGeoJson(
  trips: TripEntity[],
  locations: Record<string, LocationEntity>,
): GeoJSON.FeatureCollection<GeoJSON.Point> {
  const counts = new Map<string, number>();

  for (const t of trips) {
    counts.set(t.originId, (counts.get(t.originId) || 0) + 1);
    counts.set(t.destId, (counts.get(t.destId) || 0) + 1);
  }

  const sortedCounts = Array.from(counts.values()).sort((a, b) => b - a);
  const superMin = Math.max(4, sortedCounts[2] ?? 0);

  const features: GeoJSON.Feature<GeoJSON.Point>[] = [];

  for (const [id, count] of counts.entries()) {
    const loc = locations[id];
    if (!loc) continue;

    features.push({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: loc.coordinates,
      },
      properties: {
        id: loc.id,
        name: loc.name,
        city: loc.city,
        type: loc.type,
        count,
        isSuper: count >= superMin,
        color: loc.type === "AIRPORT" ? "#0284C7" : "#EA580C",
      },
    });
  }

  return {
    type: "FeatureCollection",
    features,
  };
}
