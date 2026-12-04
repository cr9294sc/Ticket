<script setup lang="ts">
import { computed } from "vue";
import { List, Map, Moon, Sun, TrainTrack } from "lucide-vue-next";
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
      <span
        aria-hidden="true"
        class="apple-spring pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] rounded-full bg-white/95 dark:bg-zinc-600/85 shadow-sm"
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
            ? 'text-zinc-950 dark:text-white font-semibold'
            : 'text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
        "
        @click="store.transportFilter.value = opt.value"
      >
        {{ opt.label }}
      </button>
    </div>

    <!-- Compact map, theme & trip list utility pill -->
    <div class="flex items-center gap-0.5 rounded-full apple-glass p-[3px] text-xs font-medium">
      <button
        type="button"
        :title="store.basemapMode.value === 'auto' ? '切换为彩色标准地图' : '切换为淡雅地图'"
        class="apple-press flex items-center gap-1 px-2.5 py-1 rounded-full transition-colors whitespace-nowrap"
        :class="
          store.basemapMode.value === 'osm'
            ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
            : 'text-zinc-800 dark:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10'
        "
        @click="store.toggleBasemap()"
      >
        <Map class="w-3.5 h-3.5" />
        <span class="hidden sm:inline">{{ store.basemapMode.value === "osm" ? "标准" : "淡雅" }}</span>
      </button>

      <button
        type="button"
        title="叠加铁路线网"
        class="apple-press flex items-center gap-1 px-2.5 py-1 rounded-full transition-colors whitespace-nowrap"
        :class="
          store.showRailOverlay.value
            ? 'bg-[#FF9500] text-white'
            : 'text-zinc-800 dark:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10'
        "
        @click="store.toggleRailOverlay()"
      >
        <TrainTrack class="w-3.5 h-3.5" />
        <span class="hidden sm:inline">铁路网</span>
      </button>

      <button
        type="button"
        :title="store.isDark.value ? '切换为浅色外观' : '切换为深色外观'"
        class="apple-press p-1.5 rounded-full text-zinc-800 dark:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
        @click="store.toggleTheme()"
      >
        <Sun v-if="store.isDark.value" class="w-3.5 h-3.5 text-amber-400" />
        <Moon v-else class="w-3.5 h-3.5" />
      </button>

      <!-- Desktop trip list toggle -->
      <button
        type="button"
        title="展开或收起行程列表"
        class="hidden md:flex apple-press items-center gap-1.5 px-2.5 py-1 rounded-full transition-colors whitespace-nowrap"
        :class="
          store.isTripListOpen.value
            ? 'bg-[#007AFF] dark:bg-[#38BDF8] text-white dark:text-zinc-950 font-semibold'
            : 'text-zinc-800 dark:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10'
        "
        @click="store.toggleTripList()"
      >
        <List class="w-3.5 h-3.5" />
        <span>行程</span>
        <span
          class="px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums"
          :class="
            store.isTripListOpen.value
              ? 'bg-white/25 dark:bg-black/15'
              : 'bg-black/[0.07] dark:bg-white/15'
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
    class="md:hidden apple-press fixed bottom-[max(4.4rem,calc(env(safe-area-inset-bottom)+3.75rem))] left-3 z-[450] flex items-center gap-1.5 px-3 py-2 rounded-full apple-glass text-xs font-semibold text-zinc-950 dark:text-zinc-50"
    @click="store.toggleTripList()"
  >
    <List class="w-3.5 h-3.5" />
    <span>行程</span>
    <span class="px-1.5 py-0.2 rounded-full text-[10px] font-bold apple-track tabular-nums">
      {{ store.filteredTrips.value.length }}
    </span>
  </button>
</template>
