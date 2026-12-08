<script setup lang="ts">
import { ref, watch } from "vue";
import { ChevronDown, ChevronUp, Plane, TrainFront } from "lucide-vue-next";
import { useTravelStore } from "@/stores/useTravelStore";
import { formatCurrency, formatDistance } from "@/core/geo";

const store = useTravelStore();
const collapsed = ref(typeof window !== "undefined" ? window.innerWidth < 768 : false);

watch([store.isTripListOpen, store.selectedTripId], ([listOpen, tripId]) => {
  if (typeof window !== "undefined" && window.innerWidth < 768 && (listOpen || tripId)) {
    collapsed.value = true;
  }
});
</script>

<template>
  <aside
    aria-label="足迹统计"
    class="apple-spring fixed top-[max(3.65rem,calc(env(safe-area-inset-top)+2.9rem))] md:top-4 left-[max(0.75rem,env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] md:right-auto md:left-4 z-[450] md:w-[292px] rounded-[24px] apple-glass-elevated text-zinc-950 dark:text-zinc-50 overflow-hidden"
  >
    <div class="px-4 py-3 flex items-start justify-between gap-2">
      <div class="min-w-0">
        <div class="flex items-center gap-2">
          <h1 class="text-sm font-semibold tracking-tight">旅途足迹</h1>
          <span
            v-if="store.yearFilter.value !== 'ALL'"
            class="px-1.5 py-0.5 rounded-full text-[11px] font-semibold apple-track text-zinc-700 dark:text-zinc-200 tabular-nums"
          >
            {{ store.yearFilter.value }}
          </span>
          <span
            v-if="collapsed"
            class="md:hidden text-xs font-semibold tabular-nums text-zinc-700 dark:text-zinc-200 truncate"
          >
            · {{ formatDistance(store.filteredStats.value.totalKm) }} km · {{ store.filteredStats.value.totalCount }} 次
          </span>
        </div>

        <div v-show="!collapsed" class="mt-1 flex items-baseline gap-1.5 tabular-nums">
          <span class="text-[26px] font-bold tracking-[-0.03em] leading-none">
            {{ formatDistance(store.filteredStats.value.totalKm) }}
          </span>
          <span class="text-xs font-medium text-zinc-600 dark:text-zinc-300">km</span>
        </div>
        <p
          v-show="!collapsed"
          class="mt-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 tabular-nums"
        >
          {{ store.filteredStats.value.totalCount }} 次行程 · 绕地球
          {{ store.filteredStats.value.earthLaps.toFixed(2) }} 圈 ·
          {{ formatCurrency(store.filteredStats.value.totalSpend) }}
        </p>
      </div>

      <button
        type="button"
        :title="collapsed ? '展开统计' : '收起统计'"
        :aria-label="collapsed ? '展开足迹统计' : '收起足迹统计'"
        :aria-expanded="!collapsed"
        class="apple-press p-2 -mr-1.5 -mt-1 rounded-full text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-50 hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
        @click="collapsed = !collapsed"
      >
        <ChevronDown v-if="collapsed" class="w-4 h-4" :stroke-width="1.75" />
        <ChevronUp v-else class="w-4 h-4" :stroke-width="1.75" />
      </button>
    </div>

    <div
      v-show="!collapsed"
      class="px-4 pb-3 pt-2.5 border-t apple-divider grid grid-cols-2 gap-3 text-xs"
    >
      <div class="space-y-0.5">
        <div class="flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
          <Plane class="w-3.5 h-3.5 text-[#0066CC] dark:text-[#38BDF8]" :stroke-width="1.75" />
          <span>飞行 {{ store.filteredStats.value.flightCount }} 次</span>
        </div>
        <div class="tabular-nums text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
          {{ formatDistance(store.filteredStats.value.flightKm) }} km · {{ store.filteredStats.value.airportCount }} 机场
        </div>
      </div>

      <div class="border-l apple-divider pl-3 space-y-0.5">
        <div class="flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
          <TrainFront class="w-3.5 h-3.5 text-[#E11D48] dark:text-[#FF5449]" :stroke-width="1.75" />
          <span>铁路 {{ store.filteredStats.value.railCount }} 次</span>
        </div>
        <div class="tabular-nums text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
          {{ formatDistance(store.filteredStats.value.railKm) }} km · {{ store.filteredStats.value.stationCount }} 车站
        </div>
      </div>
    </div>
  </aside>
</template>
