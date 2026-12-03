<script setup lang="ts">
import { ref } from "vue";
import { Compass, ChevronUp, ChevronDown, Plane, TrainFront } from "lucide-vue-next";
import { useTravelStore } from "@/stores/useTravelStore";
import { formatDistance } from "@/core/geo";

const store = useTravelStore();
const collapsed = ref(false);
</script>

<template>
  <aside
    class="fixed top-[4.25rem] md:top-4 left-4 z-[450] w-64 sm:w-72 rounded-2xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 shadow-lg text-slate-800 dark:text-slate-100 transition-all"
  >
    <!-- Header -->
    <div class="flex items-center justify-between px-4 py-3">
      <div class="flex items-center gap-2">
        <div
          class="w-7 h-7 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center"
        >
          <Compass class="w-4 h-4" />
        </div>
        <div>
          <h1 class="text-sm font-bold leading-tight tracking-tight">旅途足迹</h1>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">
            {{ store.filteredStats.value.totalCount }} 段行程 · 绕地球
            {{ store.filteredStats.value.earthLaps.toFixed(2) }} 圈
          </p>
        </div>
      </div>

      <button
        type="button"
        :title="collapsed ? '展开统计' : '收起统计'"
        class="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        @click="collapsed = !collapsed"
      >
        <ChevronDown v-if="collapsed" class="w-4 h-4" />
        <ChevronUp v-else class="w-4 h-4" />
      </button>
    </div>

    <!-- Collapsible body -->
    <div v-show="!collapsed" class="px-4 pb-3.5 pt-0.5 space-y-3">
      <div
        class="rounded-xl bg-slate-100/80 dark:bg-slate-800/70 px-3 py-2 flex items-baseline justify-between"
      >
        <span class="text-xs text-slate-500 dark:text-slate-400">累计里程</span>
        <div class="tabular-nums">
          <span class="text-xl font-extrabold tracking-tight">
            {{ formatDistance(store.filteredStats.value.totalKm) }}
          </span>
          <span class="text-xs text-slate-500 dark:text-slate-400 ml-1">km</span>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-2 text-xs">
        <div
          class="rounded-xl border border-slate-200/70 dark:border-slate-700/60 px-2.5 py-2 bg-white/60 dark:bg-slate-900/40"
        >
          <div class="flex items-center gap-1 text-sky-600 dark:text-sky-400 font-medium">
            <Plane class="w-3.5 h-3.5" />
            <span>飞行 {{ store.filteredStats.value.flightCount }} 次</span>
          </div>
          <div class="mt-0.5 font-semibold tabular-nums text-slate-800 dark:text-slate-100">
            {{ formatDistance(store.filteredStats.value.flightKm) }} km
          </div>
        </div>

        <div
          class="rounded-xl border border-slate-200/70 dark:border-slate-700/60 px-2.5 py-2 bg-white/60 dark:bg-slate-900/40"
        >
          <div class="flex items-center gap-1 text-orange-600 dark:text-orange-400 font-medium">
            <TrainFront class="w-3.5 h-3.5" />
            <span>铁路 {{ store.filteredStats.value.railCount }} 次</span>
          </div>
          <div class="mt-0.5 font-semibold tabular-nums text-slate-800 dark:text-slate-100">
            {{ formatDistance(store.filteredStats.value.railKm) }} km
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
