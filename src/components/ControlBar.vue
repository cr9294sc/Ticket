<script setup lang="ts">
import { computed } from "vue";
import { List, Map, TrainTrack } from "lucide-vue-next";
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
    class="fixed top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] md:top-4 md:right-4 z-[450] flex items-center gap-2 pointer-events-auto"
  >
    <!-- Apple-style sliding segmented transport control -->
    <div
      class="relative grid grid-cols-3 p-[3px] rounded-full apple-glass text-xs font-medium select-none"
      role="radiogroup"
      aria-label="交通方式筛选"
    >
      <span
        aria-hidden="true"
        class="apple-spring pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] rounded-full bg-white/95 dark:bg-zinc-600/90 shadow-sm"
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
        class="apple-press relative z-10 px-3 py-1.5 min-h-[30px] rounded-full transition-colors whitespace-nowrap text-center"
        :class="
          store.transportFilter.value === opt.value
            ? 'text-zinc-950 dark:text-white font-semibold'
            : 'text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white'
        "
        @click="store.transportFilter.value = opt.value"
      >
        {{ opt.label }}
      </button>
    </div>

    <!-- Compact map & trip list utility pill -->
    <div class="flex items-center gap-0.5 rounded-full apple-glass p-[3px] text-xs font-medium">
      <button
        type="button"
        :title="store.basemapMode.value === 'auto' ? '切换为彩色标准地图' : '切换为淡雅地图'"
        :aria-label="store.basemapMode.value === 'auto' ? '切换为彩色标准地图' : '切换为淡雅地图'"
        :aria-pressed="store.basemapMode.value === 'osm'"
        class="apple-press flex items-center gap-1 px-2.5 py-1.5 min-h-[30px] rounded-full transition-colors whitespace-nowrap"
        :class="
          store.basemapMode.value === 'osm'
            ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 font-semibold'
            : 'text-zinc-800 dark:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10'
        "
        @click="store.toggleBasemap()"
      >
        <Map class="w-3.5 h-3.5" :stroke-width="1.75" />
        <span class="hidden sm:inline">{{ store.basemapMode.value === "osm" ? "标准" : "淡雅" }}</span>
      </button>

      <button
        type="button"
        title="叠加铁路线网"
        aria-label="叠加铁路线网"
        :aria-pressed="store.showRailOverlay.value"
        class="apple-press flex items-center gap-1 px-2.5 py-1.5 min-h-[30px] rounded-full transition-colors whitespace-nowrap"
        :class="
          store.showRailOverlay.value
            ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 font-semibold'
            : 'text-zinc-800 dark:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10'
        "
        @click="store.toggleRailOverlay()"
      >
        <TrainTrack class="w-3.5 h-3.5" :stroke-width="1.75" />
        <span class="hidden sm:inline">铁路网</span>
      </button>

      <!-- Desktop trip list toggle (single prominent accent action) -->
      <button
        type="button"
        title="展开或收起行程列表"
        aria-label="行程列表"
        :aria-expanded="store.isTripListOpen.value"
        class="hidden md:flex apple-press items-center gap-1.5 px-3 py-1.5 min-h-[30px] rounded-full transition-colors whitespace-nowrap"
        :class="
          store.isTripListOpen.value
            ? 'bg-[#0066CC] dark:bg-[#38BDF8] text-white dark:text-zinc-950 font-semibold'
            : 'text-zinc-800 dark:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10'
        "
        @click="store.toggleTripList()"
      >
        <List class="w-3.5 h-3.5" :stroke-width="1.75" />
        <span>行程</span>
        <span
          class="px-1.5 py-0.2 rounded-full text-[11px] font-bold tabular-nums"
          :class="
            store.isTripListOpen.value
              ? 'bg-black/20 dark:bg-black/15 text-white dark:text-zinc-950'
              : 'bg-black/[0.08] dark:bg-white/15'
          "
        >
          {{ store.filteredTrips.value.length }}
        </span>
      </button>
    </div>
  </header>

  <!-- Mobile bottom-left trip list pill -->
  <button
    v-if="!store.isTripListOpen.value && !store.selectedTrip.value"
    type="button"
    aria-label="打开行程列表"
    :aria-expanded="store.isTripListOpen.value"
    class="md:hidden apple-press fixed bottom-[max(5.1rem,calc(env(safe-area-inset-bottom)+4.35rem))] left-[max(0.75rem,env(safe-area-inset-left))] z-[450] flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-full apple-glass text-xs font-semibold text-zinc-950 dark:text-zinc-50"
    @click="store.toggleTripList()"
  >
    <List class="w-3.5 h-3.5" :stroke-width="1.75" />
    <span>行程</span>
    <span class="px-1.5 py-0.2 rounded-full text-[11px] font-bold apple-track tabular-nums">
      {{ store.filteredTrips.value.length }}
    </span>
  </button>
</template>
