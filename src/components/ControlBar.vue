<script setup lang="ts">
import { computed } from "vue";
import { Map, Moon, Sun, TrainTrack } from "lucide-vue-next";
import { useTravelStore } from "@/stores/useTravelStore";
import type { TransportFilter } from "@/types/travel";

const store = useTravelStore();

const typeOptions: Array<{ value: TransportFilter; label: string }> = [
  { value: "ALL", label: "全部" },
  { value: "FLIGHT", label: "飞行" },
  { value: "RAIL", label: "铁路" },
];

const activeIndex = computed(() =>
  Math.max(
    0,
    typeOptions.findIndex((o) => o.value === store.transportFilter.value)
  )
);
</script>

<template>
  <header
    class="fixed top-3 right-3 md:top-4 md:right-4 z-[450] flex items-center gap-2 pointer-events-auto"
  >
    <!-- Apple-style sliding segmented transport control -->
    <div
      class="relative grid grid-cols-3 p-[3px] rounded-full apple-glass text-xs font-medium select-none"
      role="radiogroup"
      aria-label="交通方式筛选"
    >
      <!-- Sliding active thumb -->
      <span
        aria-hidden="true"
        class="apple-spring pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] rounded-full bg-white dark:bg-zinc-700/90 shadow-sm"
        :style="{
          width: 'calc((100% - 6px) / 3)',
          transform: `translateX(${activeIndex * 100}%)`,
        }"
      />

      <button
        v-for="opt in typeOptions"
        :key="opt.value"
        type="button"
        role="radio"
        :aria-checked="store.transportFilter.value === opt.value"
        class="apple-press relative z-10 px-3 py-1 rounded-full transition-colors whitespace-nowrap text-center"
        :class="
          store.transportFilter.value === opt.value
            ? 'text-zinc-900 dark:text-white font-semibold'
            : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
        "
        @click="store.transportFilter.value = opt.value"
      >
        {{ opt.label }}
      </button>
    </div>

    <!-- Compact map & appearance utility pill -->
    <div class="flex items-center gap-0.5 rounded-full apple-glass p-[3px] text-xs font-medium">
      <button
        type="button"
        :title="store.basemapMode.value === 'auto' ? '切换为标准 OpenStreetMap 底图' : '切换为极简底图'"
        class="apple-press flex items-center gap-1 px-2.5 py-1 rounded-full transition-colors whitespace-nowrap"
        :class="
          store.basemapMode.value === 'osm'
            ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
            : 'text-zinc-700 dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10'
        "
        @click="store.toggleBasemap()"
      >
        <Map class="w-3.5 h-3.5" />
        <span class="hidden sm:inline">{{ store.basemapMode.value === "osm" ? "OSM" : "极简" }}</span>
      </button>

      <button
        type="button"
        title="叠加 OpenRailwayMap 全球铁路线网"
        class="apple-press flex items-center gap-1 px-2.5 py-1 rounded-full transition-colors whitespace-nowrap"
        :class="
          store.showRailOverlay.value
            ? 'bg-[#FF9500] text-white'
            : 'text-zinc-700 dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10'
        "
        @click="store.toggleRailOverlay()"
      >
        <TrainTrack class="w-3.5 h-3.5" />
        <span class="hidden sm:inline">铁路网</span>
      </button>

      <button
        type="button"
        :title="store.isDark.value ? '切换为浅色外观' : '切换为深色外观'"
        class="apple-press p-1.5 rounded-full text-zinc-700 dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
        @click="store.toggleTheme()"
      >
        <Sun v-if="store.isDark.value" class="w-3.5 h-3.5 text-amber-400" />
        <Moon v-else class="w-3.5 h-3.5" />
      </button>
    </div>
  </header>
</template>
