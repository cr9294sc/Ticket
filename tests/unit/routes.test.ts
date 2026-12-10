import { describe, expect, it } from "vitest";
import {
  TRIP_TYPE_META,
  computeArrowChevrons,
  getHeatRouteStyle,
  getLaneOffsetPx,
  getRouteDashArray,
  getTripFullLabel,
  getTripShortLabel,
  groupDirectedRoutes,
  offsetScreenPolyline,
  pointToPolylineDistPx,
} from "@/core/routes";
import type { TripItem } from "@/types/travel";

function makeTrip(overrides: Partial<TripItem>): TripItem {
  return {
    id: "t1",
    date: "2025-01-01",
    year: 2025,
    type: "HSR",
    code: "G1",
    fromId: "A",
    fromName: "甲站",
    fromCoord: [113.4, 22.5],
    toId: "B",
    toName: "乙站",
    toCoord: [113.26, 22.99],
    distanceKm: 70,
    notes: "",
    ...overrides,
  };
}

describe("route aggregation, heat, and directional offset utilities", () => {
  it("groups trips by (type, fromId, toId) and sorts ascending by frequency", () => {
    const trips: TripItem[] = [
      makeTrip({ id: "1", type: "HSR", fromId: "A", toId: "B" }),
      makeTrip({ id: "2", type: "HSR", fromId: "A", toId: "B" }),
      makeTrip({ id: "3", type: "HSR", fromId: "B", toId: "A" }),
      makeTrip({ id: "4", type: "INTERCITY", fromId: "A", toId: "B" }),
    ];

    const groups = groupDirectedRoutes(trips);
    expect(groups).toHaveLength(3);
    expect(groups[0].count).toBe(1);
    expect(groups[2].count).toBe(2);
    expect(groups[2].key).toBe("HSR::A::B");
  });

  it("scales heat thickness and halo monotonically with trip count", () => {
    const single = getHeatRouteStyle("HSR", 1, false);
    const busy = getHeatRouteStyle("HSR", 25, false);
    expect(busy.coreWeight).toBeGreaterThan(single.coreWeight);
    expect(busy.coreOpacity).toBeGreaterThan(single.coreOpacity);
    expect(single.haloWeight).toBe(0);
    expect(busy.haloWeight).toBeGreaterThan(busy.coreWeight);
    expect(busy.filamentWeight).toBeGreaterThan(0);
  });

  it("separates rail subtypes into distinct non-overlapping lanes", () => {
    expect(getLaneOffsetPx("INTERCITY")).toBeLessThan(getLaneOffsetPx("HSR"));
    expect(getLaneOffsetPx("HSR")).toBeLessThan(getLaneOffsetPx("TRAIN"));
  });

  it("assigns distinct stroke dash patterns across transport types", () => {
    const patterns = new Set([
      getRouteDashArray("FLIGHT") ?? "solid",
      getRouteDashArray("HSR") ?? "solid",
      getRouteDashArray("INTERCITY") ?? "solid",
      getRouteDashArray("TRAIN") ?? "solid",
    ]);
    expect(patterns.size).toBe(4);
  });

  it("offsets outbound and return directions to opposite sides of the centerline", () => {
    const outbound = offsetScreenPolyline(
      [
        { x: 100, y: 200 },
        { x: 100, y: 100 },
      ],
      6
    );
    const inbound = offsetScreenPolyline(
      [
        { x: 100, y: 100 },
        { x: 100, y: 200 },
      ],
      6
    );
    // Outbound goes North (dy < 0) -> right-hand side is East (x > 100)
    expect(outbound[0].x).toBeCloseTo(106, 2);
    // Inbound goes South (dy > 0) -> right-hand side is West (x < 100)
    expect(inbound[0].x).toBeCloseTo(94, 2);
  });

  it("computes directional chevrons only when polyline exceeds min screen length", () => {
    expect(
      computeArrowChevrons(
        [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
        ],
        2
      )
    ).toHaveLength(0);

    const chevrons = computeArrowChevrons(
      [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
      ],
      3
    );
    expect(chevrons.length).toBe(2);
    // Pointing East (+x): tip x should be greater than wing x
    for (const [left, tip, right] of chevrons) {
      expect(tip.x).toBeGreaterThan(left.x);
      expect(tip.x).toBeGreaterThan(right.x);
    }
  });

  it("measures accurate point-to-polyline pixel distance", () => {
    const d = pointToPolylineDistPx(
      { x: 50, y: 15 },
      [
        { x: 0, y: 10 },
        { x: 100, y: 10 },
      ]
    );
    expect(d).toBeCloseTo(5, 4);
  });

  it("exposes frozen trip type metadata and consistent labels", () => {
    expect(Object.isFrozen(TRIP_TYPE_META)).toBe(true);
    expect(Object.isFrozen(TRIP_TYPE_META.HSR)).toBe(true);
    expect(getTripShortLabel("FLIGHT")).toBe("飞行");
    expect(getTripShortLabel("HSR")).toBe("高铁");
    expect(getTripShortLabel("INTERCITY")).toBe("城际");
    expect(getTripShortLabel("TRAIN")).toBe("普速");
    expect(getTripFullLabel("FLIGHT")).toBe("飞行航班");
    expect(getTripFullLabel("HSR")).toBe("高速铁路");
    expect(getTripFullLabel("INTERCITY")).toBe("城际铁路");
    expect(getTripFullLabel("TRAIN")).toBe("普速列车");
  });
});
