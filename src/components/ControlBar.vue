<script setup lang="ts">
import { List, Map, Moon, Sun, TrainTrack } from "lucide-vue-next";
import { useTravelStore } from "@/stores/useTravelStore";
import type { TransportFilter } from "@/types/travel";

const store = useTravelStore();

const typeOptions: Array<{ value: TransportFilter; label: string }> = [
  { value: "ALL", label: "全部" },
  { value: "FLIGHT", label: "飞行" },
  { value: "RAIL", label: "铁路" },
];

function handleYearChange(ev: Event): void {
  const val = (ev.target as HTMLSelectElement).value;
  store.yearFilter.value = val === "ALL" ? "ALL" : Number(val);
}
</script>

<template>
  <header
    class="fixed top-4 right-4 z-[450] flex flex-wrap items-center justify-end gap-1.5 max-w-[calc(100vw-2rem)]"
  >
    <!-- Transport filter pills -->
    <div
      class="flex items-center rounded-xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 shadow-lg p-1 text-xs font-medium"
    >
      <button
        v-for="opt in typeOptions"
        :key="opt.value"
        type="button"
        class="px-2.5 py-1 rounded-lg transition-colors"
        :class="
          store.transportFilter.value === opt.value
            ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-sm'
            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
        "
        @click="store.transportFilter.value = opt.value"
      >
        {{ opt.label }}
      </button>
    </div>

    <!-- Year filter -->
    <div
      class="rounded-xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 shadow-lg px-2 py-1"
    >
      <select
        :value="store.yearFilter.value"
        aria-label="按年份筛选"
        class="bg-transparent text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer py-0.5 pr-1"
        @change="handleYearChange"
      >
        <option value="ALL" class="bg-white dark:bg-slate-900">全部年份</option>
        <option
          v-for="y in store.availableYears.value"
          :key="y"
          :value="y"
          class="bg-white dark:bg-slate-900"
        >
          {{ y }} 年
        </option>
      </select>
    </div>

    <!-- Basemap / Overlay / Theme / Drawer controls -->
    <div
      class="flex items-center gap-1 rounded-xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 shadow-lg p-1 text-xs font-medium"
    >
      <button
        type="button"
        :title="store.basemapMode.value === 'auto' ? '切换为标准 OpenStreetMap 底图' : '切换为极简底图'"
        class="flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors"
        :class="
          store.basemapMode.value === 'osm'
            ? 'bg-emerald-600 text-white'
            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
        "
        @click="store.toggleBasemap()"
      >
        <Map class="w-3.5 h-3.5" />
        <span>{{ store.basemapMode.value === "osm" ? "OSM" : "极简" }}</span>
      </button>

      <button
        type="button"
        title="叠加 OpenRailwayMap 全球铁路线网"
        class="flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors"
        :class="
          store.showRailOverlay.value
            ? 'bg-orange-600 text-white'
            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
        "
        @click="store.toggleRailOverlay()"
      >
        <TrainTrack class="w-3.5 h-3.5" />
        <span class="hidden sm:inline">铁路网</span>
      </button>

      <button
        type="button"
        :title="store.isDark.value ? '切换为浅色主题' : '切换为深色主题'"
        class="p-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        @click="store.toggleTheme()"
      >
        <Sun v-if="store.isDark.value" class="w-3.5 h-3.5 text-amber-400" />
        <Moon v-else class="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        title="展开行程列表"
        class="flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors"
        :class="
          store.isDrawerOpen.value
            ? 'bg-sky-600 text-white'
            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
        "
        @click="store.toggleDrawer()"
      >
        <List class="w-3.5 h-3.5" />
        <span>行程</span>
        <span
          class="px-1.5 py-0.2 rounded-full text-[10px] font-bold"
          :class="
            store.isDrawerOpen.value
              ? 'bg-white/25 text-white'
              : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
          "
        >
          {{ store.filteredTrips.value.length }}
        </span>
      </button>
    </div>
  </header>
</template>
