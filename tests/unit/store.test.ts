import { afterEach, describe, expect, it, vi } from "vitest";
import { useTravelStore } from "@/stores/useTravelStore";
import type { LocationNode, TripsBundle } from "@/types/travel";

function makeBundle(code: string): TripsBundle {
  return {
    metadata: {
      generatedAt: "2026-01-01T00:00:00Z",
      totalKm: 1318,
      flightKm: 0,
      hsrKm: 1318,
      trainKm: 0,
      totalCount: 1,
      flightCount: 0,
      hsrCount: 1,
      trainCount: 0,
      airportCount: 0,
      stationCount: 2,
      earthLaps: 0.03,
      years: [2025],
    },
    trips: [
      {
        id: `trip-${code}`,
        date: "2025-05-01",
        year: 2025,
        type: "HSR",
        code,
        fromId: "北京南",
        fromName: "北京南",
        fromCoord: [116.378, 39.865],
        toId: "上海虹桥",
        toName: "上海虹桥",
        toCoord: [121.32, 31.194],
        distanceKm: 1318,
        notes: "",
      },
    ],
  };
}

const sampleLocations: Record<string, LocationNode> = {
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

describe("useTravelStore encapsulation and fetch race protection", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    const store = useTravelStore();
    store.resetFilters();
    store.selectTrip(null);
    store.clearError();
  });

  it("mutates state cleanly through explicit actions", () => {
    const store = useTravelStore();

    store.setTransportFilter("RAIL");
    store.setYearFilter(2025);
    store.setSearchQuery("G1");
    store.setTripListOpen(true);
    store.setHoveredRouteKey("HSR::A::B");

    expect(store.transportFilter.value).toBe("RAIL");
    expect(store.yearFilter.value).toBe(2025);
    expect(store.searchQuery.value).toBe("G1");
    expect(store.isTripListOpen.value).toBe(true);
    expect(store.hoveredRouteKey.value).toBe("HSR::A::B");

    store.resetFilters();
    expect(store.transportFilter.value).toBe("ALL");
    expect(store.yearFilter.value).toBe("ALL");
    expect(store.searchQuery.value).toBe("");
    expect(store.colorTheme.value).toBe(store.isDark.value ? "dark" : "light");
  });

  it("aborts superseded fetchData calls and ignores stale responses", async () => {
    const store = useTravelStore();
    const signals: AbortSignal[] = [];
    let resolveFirstTrips!: (res: Response) => void;

    globalThis.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.signal) signals.push(init.signal);
      const url = String(input);
      if (signals.length <= 2 && url.includes("trips.json")) {
        return new Promise<Response>((resolve) => {
          resolveFirstTrips = resolve;
        });
      }
      if (url.includes("trips.json")) {
        return Promise.resolve(
          new Response(JSON.stringify(makeBundle("G2-LATEST")), { status: 200 })
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify(sampleLocations), { status: 200 })
      );
    }) as typeof fetch;

    const firstCall = store.fetchData({ force: true });
    const secondCall = store.fetchData({ force: true });

    expect(signals[0]?.aborted).toBe(true);

    await secondCall;
    expect(store.trips.value[0]?.code).toBe("G2-LATEST");
    expect(store.isLoading.value).toBe(false);
    expect(store.error.value).toBeNull();

    resolveFirstTrips(
      new Response(JSON.stringify(makeBundle("G1-STALE")), { status: 200 })
    );
    await firstCall;

    expect(store.trips.value[0]?.code).toBe("G2-LATEST");
    expect(store.error.value).toBeNull();
  });

  it("rejects malformed fetched JSON payloads and preserves existing store state", async () => {
    const store = useTravelStore();

    globalThis.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("trips.json")) {
        return Promise.resolve(
          new Response(JSON.stringify(makeBundle("G9-VALID")), { status: 200 })
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify(sampleLocations), { status: 200 })
      );
    }) as typeof fetch;

    await store.fetchData({ force: true });
    expect(store.trips.value[0]?.code).toBe("G9-VALID");

    globalThis.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("trips.json")) {
        return Promise.resolve(
          new Response(JSON.stringify({ metadata: {}, trips: "bad" }), { status: 200 })
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify(sampleLocations), { status: 200 })
      );
    }) as typeof fetch;

    await store.fetchData({ force: true });
    expect(store.error.value).toMatch(/行程数据格式无效/);
    expect(store.isLoading.value).toBe(false);
    expect(store.trips.value[0]?.code).toBe("G9-VALID");

    globalThis.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("trips.json")) {
        return Promise.resolve(
          new Response(JSON.stringify(makeBundle("G10-UNUSED")), { status: 200 })
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ bad: { id: "bad", kind: "unknown" } }), { status: 200 })
      );
    }) as typeof fetch;

    await store.fetchData({ force: true });
    expect(store.error.value).toMatch(/地点数据格式无效/);
    expect(store.isLoading.value).toBe(false);
    expect(store.trips.value[0]?.code).toBe("G9-VALID");
  });
});
