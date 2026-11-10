<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from "vue";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useTripStore } from "../stores/useTripStore";
import { useThemeStore } from "../stores/useThemeStore";
import { useUiStore } from "../stores/useUiStore";
import { initGeoCore, buildProvinceIndex, type ProvinceIndex } from "../core/wasm";
import { getAirports, getStations } from "../core/catalog";
import {
  buildFlightGeoJson,
  buildHsrGeoJson,
  buildHubsGeoJson,
} from "../core/geo/maplibreGeo";
import TripTooltip from "./TripTooltip.vue";
import type { TripEntity } from "../types/travel";

const mapContainer = ref<HTMLDivElement | null>(null);
const tripStore = useTripStore();
const themeStore = useThemeStore();
const ui = useUiStore();

let map: maplibregl.Map | null = null;
let provinceIndex: ProvinceIndex | null = null;
let rawChinaProvinces: any = null;
const visitedProvinces = ref<Set<string>>(new Set());

// 区域钻取数据
const showRegionPicker = ref(false);
const regionData = ref<{
  clusters: { name: string; bounds: [[number, number], [number, number]] }[];
  provinces: { name: string; bounds: [[number, number], [number, number]] }[];
}>({ clusters: [], provinces: [] });

// 右键选点菜单
const ctxMenu = ref<{
  x: number;
  y: number;
  kind: "airport" | "station";
  id: string;
  label: string;
} | null>(null);

// 鼠标位置与悬停状态
const mousePos = ref<{ x: number; y: number }>({ x: 0, y: 0 });

// Carto 瓦片样式定义
const getMapStyle = (isDark: boolean): maplibregl.StyleSpecification => {
  const tileUrl = isDark
    ? "https://{s}.basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}@2x.png"
    : "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png";

  return {
    version: 8,
    glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
    sources: {
      "carto-tiles": {
        type: "raster",
        tiles: [
          tileUrl.replace("{s}", "a"),
          tileUrl.replace("{s}", "b"),
          tileUrl.replace("{s}", "c"),
          tileUrl.replace("{s}", "d"),
        ],
        tileSize: 256,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
      },
    },
    layers: [
      {
        id: "carto-tiles-layer",
        type: "raster",
        source: "carto-tiles",
        minzoom: 0,
        maxzoom: 20,
      },
    ],
  };
};

/**
 * 初始化并在地图样式加载后绑定所有数据源和图层
 */
const setupMapLayers = () => {
  if (!map) return;
  const isDark = themeStore.isDark.value;

  // 1. 中国省界与十段线图层
  if (rawChinaProvinces && !map.getSource("china-provinces")) {
    map.addSource("china-provinces", {
      type: "geojson",
      data: rawChinaProvinces,
    });

    // 1.1 到访省份面高亮
    map.addLayer({
      id: "visited-provinces-fill",
      type: "fill",
      source: "china-provinces",
      filter: [
        "in",
        ["get", "name"],
        ["literal", Array.from(visitedProvinces.value)],
      ],
      paint: {
        "fill-color": isDark ? "#38BDF8" : "#2563EB",
        "fill-opacity": isDark ? 0.22 : 0.16,
      },
    });

    // 1.2 到访省份描边
    map.addLayer({
      id: "visited-provinces-line",
      type: "line",
      source: "china-provinces",
      filter: [
        "in",
        ["get", "name"],
        ["literal", Array.from(visitedProvinces.value)],
      ],
      paint: {
        "line-color": isDark ? "#38BDF8" : "#2563EB",
        "line-width": 1.5,
        "line-opacity": 0.8,
      },
    });

    // 1.3 十段线（南海诸岛断续线）
    map.addLayer({
      id: "ten-dash-line",
      type: "line",
      source: "china-provinces",
      filter: ["!", ["has", "name"]],
      paint: {
        "line-color": isDark ? "#94A3B8" : "#64748B",
        "line-width": 1.5,
        "line-dasharray": [3, 2],
      },
    });
  }

  // 2. 高铁轨迹图层
  const hsrData = buildHsrGeoJson(tripStore.filteredTrips.value);
  if (!map.getSource("hsr-routes")) {
    map.addSource("hsr-routes", { type: "geojson", data: hsrData });

    map.addLayer({
      id: "hsr-routes-glow",
      type: "line",
      source: "hsr-routes",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": "#FB923C",
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          3,
          4,
          8,
          7,
          14,
          10,
        ],
        "line-opacity": isDark ? 0.25 : 0.18,
      },
    });

    map.addLayer({
      id: "hsr-routes-line",
      type: "line",
      source: "hsr-routes",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": ["coalesce", ["get", "color"], "#EA580C"],
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          3,
          2.2,
          8,
          3.6,
          14,
          5.2,
        ],
        "line-opacity": 0.9,
      },
    });
  }

  // 3. 飞行航线图层（大圆测地线弧线）
  const flightData = buildFlightGeoJson(tripStore.filteredTrips.value);
  if (!map.getSource("flight-routes")) {
    map.addSource("flight-routes", { type: "geojson", data: flightData });

    map.addLayer({
      id: "flight-routes-glow",
      type: "line",
      source: "flight-routes",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": isDark ? "#38BDF8" : "#0284C7",
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          3,
          4.5,
          8,
          8,
          14,
          12,
        ],
        "line-opacity": isDark ? 0.3 : 0.2,
      },
    });

    map.addLayer({
      id: "flight-routes-line",
      type: "line",
      source: "flight-routes",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": ["coalesce", ["get", "color"], "#0284C7"],
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          3,
          2.4,
          8,
          4.0,
          14,
          5.8,
        ],
        "line-opacity": 0.92,
      },
    });
  }

  // 4. 枢纽站点打卡点图层
  const hubsData = buildHubsGeoJson(
    tripStore.filteredTrips.value,
    tripStore.locations.value,
  );
  if (!map.getSource("hub-nodes")) {
    map.addSource("hub-nodes", { type: "geojson", data: hubsData });

    // 特等枢纽光晕
    map.addLayer({
      id: "hub-nodes-halo",
      type: "circle",
      source: "hub-nodes",
      filter: ["==", ["get", "isSuper"], true],
      paint: {
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          3,
          7,
          8,
          12,
          14,
          18,
        ],
        "circle-color": ["get", "color"],
        "circle-opacity": 0.28,
      },
    });

    // 核心站点圆点
    map.addLayer({
      id: "hub-nodes-point",
      type: "circle",
      source: "hub-nodes",
      paint: {
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          3,
          3.5,
          8,
          5.5,
          14,
          8.5,
        ],
        "circle-color": ["get", "color"],
        "circle-stroke-width": 1.5,
        "circle-stroke-color": isDark ? "#0F172A" : "#FFFFFF",
        "circle-opacity": 0.95,
      },
    });
  }

  // 绑定鼠标悬停与点击事件
  bindInteractiveEvents();
};

/**
 * 刷新轨迹与枢纽 GeoJSON 数据
 */
const updateSourceData = () => {
  if (!map) return;

  const hsrSource = map.getSource("hsr-routes") as maplibregl.GeoJSONSource | undefined;
  if (hsrSource) {
    hsrSource.setData(buildHsrGeoJson(tripStore.filteredTrips.value));
  }

  const flightSource = map.getSource("flight-routes") as maplibregl.GeoJSONSource | undefined;
  if (flightSource) {
    flightSource.setData(buildFlightGeoJson(tripStore.filteredTrips.value));
  }

  const hubsSource = map.getSource("hub-nodes") as maplibregl.GeoJSONSource | undefined;
  if (hubsSource) {
    hubsSource.setData(
      buildHubsGeoJson(tripStore.filteredTrips.value, tripStore.locations.value),
    );
  }
};

/**
 * 更新已到访省份图层过滤器
 */
const syncVisitedProvincesLayer = () => {
  if (!map) return;
  const list = Array.from(visitedProvinces.value);
  const filterExp: any =
    list.length > 0
      ? ["in", ["get", "name"], ["literal", list]]
      : ["==", ["get", "name"], "__NONE__"];

  if (map.getLayer("visited-provinces-fill")) {
    map.setFilter("visited-provinces-fill", filterExp);
  }
  if (map.getLayer("visited-provinces-line")) {
    map.setFilter("visited-provinces-line", filterExp);
  }
};

/**
 * 计算到访省份
 */
const updateFootprint = () => {
  if (!provinceIndex) return;
  const visited = new Set<string>();

  for (const t of tripStore.allTrips.value) {
    const [x0, y0] = t.originCoords;
    const [x1, y1] = t.destCoords;
    if (t.type === "FLIGHT") {
      for (const [x, y] of [
        [x0, y0],
        [x1, y1],
      ]) {
        const n = provinceIndex.locate(x, y);
        if (n) visited.add(n);
      }
    } else {
      if (t.trackCoords && t.trackCoords.length >= 2) {
        for (let i = 0; i < t.trackCoords.length - 1; i++) {
          const seg = new Float64Array([
            t.trackCoords[i][0],
            t.trackCoords[i][1],
            t.trackCoords[i + 1][0],
            t.trackCoords[i + 1][1],
          ]);
          for (const n of provinceIndex.crossed(seg)) visited.add(n);
        }
      } else {
        for (const n of provinceIndex.crossed(
          new Float64Array([x0, y0, x1, y1]),
        )) {
          visited.add(n);
        }
      }
    }
  }

  visitedProvinces.value = visited;
  syncVisitedProvincesLayer();
};

/**
 * 绑定 MapLibre 拾取交互（GPU 特性拾取，零 CPU 负担）
 */
const bindInteractiveEvents = () => {
  if (!map) return;

  const interactiveLayers = ["flight-routes-line", "hsr-routes-line"];

  for (const layerId of interactiveLayers) {
    map.on("mousemove", layerId, (e) => {
      if (!map) return;
      map.getCanvas().style.cursor = "pointer";
      mousePos.value = { x: e.point.x, y: e.point.y };

      const feature = e.features?.[0];
      if (feature && feature.properties?.id) {
        const trip = tripStore.filteredTrips.value.find(
          (t) => t.id === feature.properties.id,
        );
        if (trip && tripStore.hoveredTrip.value?.id !== trip.id) {
          tripStore.hoveredTrip.value = trip;
        }
      }
    });

    map.on("mouseleave", layerId, () => {
      if (!map) return;
      map.getCanvas().style.cursor = "";
      tripStore.hoveredTrip.value = null;
    });

    map.on("click", layerId, (e) => {
      const feature = e.features?.[0];
      if (feature && feature.properties?.id) {
        const trip = tripStore.filteredTrips.value.find(
          (t) => t.id === feature.properties.id,
        );
        if (trip) {
          focusTrip(trip);
        }
      }
    });
  }

  // 枢纽站点点击与鼠标悬浮
  map.on("mouseenter", "hub-nodes-point", () => {
    if (map) map.getCanvas().style.cursor = "pointer";
  });
  map.on("mouseleave", "hub-nodes-point", () => {
    if (map) map.getCanvas().style.cursor = "";
  });
};

/**
 * 飞向单条行程
 */
const focusTrip = (trip: TripEntity) => {
  if (!map) return;
  const p0 = trip.originCoords;
  const p1 = trip.destCoords;
  const minLng = Math.min(p0[0], p1[0]);
  const minLat = Math.min(p0[1], p1[1]);
  const maxLng = Math.max(p0[0], p1[0]);
  const maxLat = Math.max(p0[1], p1[1]);

  map.fitBounds(
    [
      [minLng, minLat],
      [maxLng, maxLat],
    ],
    {
      padding: { top: 120, bottom: 120, left: 120, right: 120 },
      maxZoom: 9,
      duration: 1200,
    },
  );
};

// 视口控制
const handleResetView = () => {
  showRegionPicker.value = false;
  if (!map) return;
  map.flyTo({
    center: [105.0, 35.8],
    zoom: 3.8,
    pitch: 0,
    bearing: 0,
    duration: 1000,
  });
};

const handleZoomIn = () => {
  map?.zoomIn();
};

const handleZoomOut = () => {
  map?.zoomOut();
};

const handleDrillDown = (bounds: [[number, number], [number, number]]) => {
  showRegionPicker.value = false;
  map?.fitBounds(bounds, {
    padding: 80,
    duration: 1000,
  });
};

// 右键选点菜单
const handleContextMenu = (e: MouseEvent) => {
  e.preventDefault();
  if (!map) return;

  const rect = mapContainer.value?.getBoundingClientRect();
  if (!rect) return;

  const clientX = e.clientX;
  const clientY = e.clientY;
  const point = map.project(map.unproject([clientX - rect.left, clientY - rect.top]));

  // 查询点击位置的枢纽站点
  const features = map.queryRenderedFeatures(
    [
      [point.x - 12, point.y - 12],
      [point.x + 12, point.y + 12],
    ],
    { layers: ["hub-nodes-point"] },
  );

  if (features && features.length > 0) {
    const f = features[0];
    const kind = f.properties.type === "AIRPORT" ? "airport" : "station";
    ctxMenu.value = {
      x: clientX,
      y: clientY,
      kind,
      id: f.properties.id,
      label: `${f.properties.name} (${f.properties.id})`,
    };
  } else {
    ctxMenu.value = null;
  }
};

const addFromMenu = (role: "from" | "to") => {
  const m = ctxMenu.value;
  if (!m) return;
  ui.openEntry({
    type: m.kind === "airport" ? "FLIGHT" : "HSR",
    [role]: m.id,
  });
  ctxMenu.value = null;
};

// 数据与状态监听
watch(
  () => [tripStore.filteredTrips.value, tripStore.locations.value],
  () => {
    updateSourceData();
  },
  { deep: true },
);

watch(
  () => tripStore.allTrips.value,
  () => {
    updateFootprint();
  },
  { deep: true },
);

watch(
  () => themeStore.isDark.value,
  (isDark) => {
    if (!map) return;
    map.setStyle(getMapStyle(isDark));
    map.once("style.load", () => {
      setupMapLayers();
      syncVisitedProvincesLayer();
    });
  },
);

watch(
  () => ui.focusTripId.value,
  (id) => {
    if (!id || !map) return;
    const trip = tripStore.allTrips.value.find((t) => t.id === id);
    if (trip) {
      focusTrip(trip);
    }
    ui.focusTripId.value = null;
  },
);

watch(
  () => ui.drillDownBounds.value,
  (bounds) => {
    if (!bounds || !map) return;
    handleDrillDown(bounds);
    ui.drillDownBounds.value = null;
  },
);

onMounted(async () => {
  if (!mapContainer.value) return;

  // 1. 初始化 MapLibre GL 地图实例
  map = new maplibregl.Map({
    container: mapContainer.value,
    style: getMapStyle(themeStore.isDark.value),
    center: [105.0, 35.8],
    zoom: 3.8,
    minZoom: 2,
    maxZoom: 18,
    attributionControl: false,
  });

  // 2. 加载基础底图省份与 WASM 内核
  try {
    const [, provincesData] = await Promise.all([
      initGeoCore(),
      fetch("./data/china_provinces.json").then((r) => r.json()),
    ]);
    rawChinaProvinces = provincesData;
    provinceIndex = buildProvinceIndex(provincesData);
  } catch (err) {
    console.error("加载地图边界与内核失败", err);
  }

  // 3. 异步获取大区钻取数据
  fetch("./data/regions.json")
    .then((r) => r.json())
    .then((data) => {
      if (data) regionData.value = data;
    })
    .catch(() => {});

  // 4. 地图初始化与图层绑定
  map.on("load", () => {
    setupMapLayers();
    updateFootprint();
  });

  // 加载行程基础数据与地名目录
  await tripStore.fetchData();
  updateSourceData();
  updateFootprint();

  window.addEventListener("click", () => {
    ctxMenu.value = null;
  });
});

onUnmounted(() => {
  map?.remove();
  map = null;
});
</script>

<template>
  <div
    class="relative w-screen h-screen overflow-hidden select-none"
    @contextmenu="handleContextMenu"
  >
    <!-- MapLibre GL 容器 -->
    <div ref="mapContainer" class="w-full h-full" />

    <!-- 站点右键菜单 -->
    <v-card
      v-if="ctxMenu"
      elevation="8"
      rounded="lg"
      class="fixed z-50 py-1"
      :style="{ left: ctxMenu.x + 'px', top: ctxMenu.y + 'px', minWidth: '200px' }"
    >
      <v-list density="compact" nav>
        <v-list-item-subtitle class="px-3 py-1 font-weight-bold">
          {{ ctxMenu.label }}
        </v-list-item-subtitle>
        <v-divider class="my-1" />
        <v-list-item
          prepend-icon="mdi-map-marker-right"
          title="以此为起点添加行程"
          @click="addFromMenu('from')"
        />
        <v-list-item
          prepend-icon="mdi-map-marker-check"
          title="以此为终点添加行程"
          @click="addFromMenu('to')"
        />
      </v-list>
    </v-card>

    <!-- Hover details tooltip -->
    <TripTooltip
      v-if="tripStore.hoveredTrip.value"
      :trip="tripStore.hoveredTrip.value"
      :x="mousePos.x"
      :y="mousePos.y"
    />

    <!-- 浮动地图视口控制栏 (右下角) -->
    <div class="fixed bottom-6 right-6 flex flex-col gap-2 z-20 items-end">
      <!-- 区域钻取卡片 -->
      <v-card
        v-if="showRegionPicker"
        elevation="8"
        rounded="xl"
        class="mb-2 p-3"
        style="width: 280px; max-height: 360px; overflow-y: auto;"
      >
        <div class="text-subtitle-2 font-weight-bold mb-2 pb-1 border-b">
          区域钻取 (Drill-Down)
        </div>

        <div class="mb-3">
          <div class="text-caption text-medium-emphasis mb-1 font-weight-bold">
            主要城市群
          </div>
          <div class="d-flex flex-wrap gap-1">
            <v-btn
              v-for="c in regionData.clusters"
              :key="c.name"
              size="x-small"
              variant="tonal"
              color="primary"
              class="ma-0.5"
              @click="handleDrillDown(c.bounds)"
            >
              {{ c.name }}
            </v-btn>
          </div>
        </div>

        <div>
          <div class="text-caption text-medium-emphasis mb-1 font-weight-bold">
            省级行政区
          </div>
          <div class="d-flex flex-wrap gap-1">
            <v-btn
              v-for="p in regionData.provinces"
              :key="p.name"
              size="x-small"
              variant="outlined"
              class="ma-0.5"
              @click="handleDrillDown(p.bounds)"
            >
              {{ p.name.replace(/(省|市|特别行政区|壮族自治区|回族自治区|维吾尔自治区|自治区)$/, '') }}
            </v-btn>
          </div>
        </div>
      </v-card>

      <!-- 地图工具按钮组 -->
      <v-btn
        icon="mdi-map-marker-radius"
        elevation="4"
        :color="showRegionPicker ? 'primary' : undefined"
        @click="showRegionPicker = !showRegionPicker"
        title="区域钻取"
      />
      <v-btn
        icon="mdi-plus"
        elevation="4"
        @click="handleZoomIn"
        title="放大"
      />
      <v-btn
        icon="mdi-minus"
        elevation="4"
        @click="handleZoomOut"
        title="缩小"
      />
      <v-btn
        icon="mdi-earth"
        elevation="4"
        @click="handleResetView"
        title="中国全景视图"
      />
    </div>
  </div>
</template>

<style scoped>
:deep(.maplibregl-canvas) {
  outline: none;
}
</style>
