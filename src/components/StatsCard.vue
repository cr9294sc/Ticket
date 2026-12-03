<script setup lang="ts">
import { ref, watch } from "vue";
import { Compass, ChevronUp, ChevronDown, Plane, TrainFront, Wallet } from "lucide-vue-next";
import { useTravelStore } from "@/stores/useTravelStore";
import { formatCurrency, formatDistance } from "@/core/geo";

const store = useTravelStore();
const collapsed = ref(typeof window !== "undefined" ? window.innerWidth < 768 : false);

// On mobile viewports, collapse stats automatically when drawer or trip detail opens
watch([store.isDrawerOpen, store.selectedTripId], ([drawerOpen, tripId]) => {
  if (typeof window !== "undefined" && window.innerWidth < 768 && (drawerOpen || tripId)) {
    collapsed.value = true;
  }
});
</script>

<template>
  <aside
    class="fixed top-[3.75rem] md:top-4 left-3 right-3 md:right-auto md:left-4 z-[450] md:w-72 rounded-2xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 shadow-lg text-slate-800 dark:text-slate-100 transition-all"
  >
    <!-- Header (compact pill on mobile when collapsed, full card header on desktop/expanded) -->
    <div class="flex items-center justify-between px-3.5 py-2.5 md:px-4 md:py-3">
      <div class="flex items-center gap-2 min-w-0">
        <div
          class="w-7 h-7 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0"
        >
          <Compass class="w-4 h-4" />
        </div>
        <div class="min-w-0">
          <h1 class="text-sm font-bold leading-tight tracking-tight truncate">
            旅途足迹
            <span
              v-if="collapsed"
              class="md:hidden font-semibold text-xs text-slate-500 dark:text-slate-400 ml-1 tabular-nums"
            >
              · {{ formatDistance(store.filteredStats.value.totalKm) }} km ·
              {{ formatCurrency(store.filteredStats.value.totalSpend) }}
            </span>
          </h1>
          <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {{ store.filteredStats.value.totalCount }} 段行程 · 绕地球
            {{ store.filteredStats.value.earthLaps.toFixed(2) }} 圈
          </p>
        </div>
      </div>

      <button
        type="button"
        :title="collapsed ? '展开统计' : '收起统计'"
        class="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
        @click="collapsed = !collapsed"
      >
        <ChevronDown v-if="collapsed" class="w-4 h-4" />
        <ChevronUp v-else class="w-4 h-4" />
      </button>
    </div>

    <!-- Collapsible body -->
    <div v-show="!collapsed" class="px-3.5 md:px-4 pb-3.5 pt-0.5 space-y-2.5">
      <!-- Total distance & total spend -->
      <div
        class="rounded-xl bg-slate-100/85 dark:bg-slate-800/75 px-3 py-2 grid grid-cols-2 gap-2"
      >
        <div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">累计里程</div>
          <div class="tabular-nums mt-0.5">
            <span class="text-base md:text-lg font-extrabold tracking-tight">
              {{ formatDistance(store.filteredStats.value.totalKm) }}
            </span>
            <span class="text-[11px] text-slate-500 dark:text-slate-400 ml-0.5">km</span>
          </div>
        </div>
        <div class="border-l border-slate-200/80 dark:border-slate-700/70 pl-2.5">
          <div class="flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400 font-medium">
            <Wallet class="w-3 h-3" />
            <span>累计开销</span>
          </div>
          <div class="text-base md:text-lg font-extrabold tracking-tight tabular-nums mt-0.5">
            {{ formatCurrency(store.filteredStats.value.totalSpend) }}
          </div>
        </div>
      </div>

      <!-- Flight & Rail breakdown (count, km, spend) -->
      <div class="grid grid-cols-2 gap-2 text-xs">
        <div
          class="rounded-xl border border-slate-200/70 dark:border-slate-700/60 px-2.5 py-2 bg-white/60 dark:bg-slate-900/40 space-y-0.5"
        >
          <div class="flex items-center gap-1 text-sky-600 dark:text-sky-400 font-medium">
            <Plane class="w-3.5 h-3.5" />
            <span>飞行 {{ store.filteredStats.value.flightCount }} 次</span>
          </div>
          <div class="font-semibold tabular-nums text-slate-800 dark:text-slate-100">
            {{ formatDistance(store.filteredStats.value.flightKm) }} km
          </div>
          <div class="text-[11px] font-semibold tabular-nums text-amber-600 dark:text-amber-400">
            开销 {{ formatCurrency(store.filteredStats.value.flightSpend) }}
          </div>
        </div>

        <div
          class="rounded-xl border border-slate-200/70 dark:border-slate-700/60 px-2.5 py-2 bg-white/60 dark:bg-slate-900/40 space-y-0.5"
        >
          <div class="flex items-center gap-1 text-orange-600 dark:text-orange-400 font-medium">
            <TrainFront class="w-3.5 h-3.5" />
            <span>铁路 {{ store.filteredStats.value.railCount }} 次</span>
          </div>
          <div class="font-semibold tabular-nums text-slate-800 dark:text-slate-100">
            {{ formatDistance(store.filteredStats.value.railKm) }} km
          </div>
          <div class="text-[11px] font-semibold tabular-nums text-amber-600 dark:text-amber-400">
            开销 {{ formatCurrency(store.filteredStats.value.railSpend) }}
          </div>
        </div>

        <div
          class="rounded-xl border border-slate-200/70 dark:border-slate-700/60 px-2.5 py-1.5 flex items-center justify-between bg-white/60 dark:bg-slate-900/40"
        >
          <span class="text-slate-500 dark:text-slate-400">打卡机场</span>
          <span class="font-bold tabular-nums">{{ store.filteredStats.value.airportCount }}</span>
        </div>

        <div
          class="rounded-xl border border-slate-200/70 dark:border-slate-700/60 px-2.5 py-1.5 flex items-center justify-between bg-white/60 dark:bg-slate-900/40"
        >
          <span class="text-slate-500 dark:text-slate-400">打卡车站</span>
          <span class="font-bold tabular-nums">{{ store.filteredStats.value.stationCount }}</span>
        </div>
      </div>
    </div>
  </aside>
</template>
