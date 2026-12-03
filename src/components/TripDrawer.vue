<script setup lang="ts">
import { computed, ref } from "vue";
import { ArrowUpDown, Plane, Search, TrainFront, X } from "lucide-vue-next";
import { useTravelStore } from "@/stores/useTravelStore";
import { formatDistance } from "@/core/geo";
import type { TripItem } from "@/types/travel";

const store = useTravelStore();
const newestFirst = ref(true);

const orderedTrips = computed(() => {
  const list = [...store.filteredTrips.value];
  list.sort((a, b) =>
    newestFirst.value
      ? b.date.localeCompare(a.date)
      : a.date.localeCompare(b.date)
  );
  return list;
});

function pickTrip(trip: TripItem): void {
  store.selectTrip(trip.id);
  if (typeof window !== "undefined" && window.innerWidth < 768) {
    store.isDrawerOpen.value = false;
  }
}

function typeBadge(type: TripItem["type"]): { label: string; cls: string } {
  if (type === "FLIGHT") {
    return {
      label: "飞行",
      cls: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
    };
  }
  if (type === "HSR") {
    return {
      label: "高铁",
      cls: "bg-orange-500/15 text-orange-600 dark:text-orange-400",
    };
  }
  if (type === "INTERCITY") {
    return {
      label: "城际",
      cls: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
    };
  }
  return {
    label: "普速",
    cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  };
}
</script>

<template>
  <!-- Mobile backdrop scrim -->
  <div
    v-if="store.isDrawerOpen.value"
    class="fixed inset-0 z-[458] bg-slate-900/35 backdrop-blur-[1px] md:hidden"
    @click="store.isDrawerOpen.value = false"
  ></div>

  <aside
    class="fixed inset-x-0 bottom-0 h-[74dvh] rounded-t-3xl pb-[env(safe-area-inset-bottom)] md:inset-x-auto md:top-16 md:right-4 md:bottom-6 md:h-auto md:w-80 md:rounded-2xl md:pb-0 z-[460] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 shadow-2xl flex flex-col overflow-hidden transition-all duration-200"
    :class="
      store.isDrawerOpen.value
        ? 'translate-y-0 md:translate-x-0 opacity-100 pointer-events-auto'
        : 'translate-y-full md:translate-y-0 md:translate-x-6 opacity-0 pointer-events-none'
    "
  >
    <!-- Mobile drag handle indicator -->
    <div class="md:hidden flex justify-center pt-2 pb-0.5 shrink-0">
      <span class="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700"></span>
    </div>
    <!-- Drawer header & search -->
    <div class="p-3 border-b border-slate-200/70 dark:border-slate-700/60 space-y-2.5">
      <div class="flex items-center justify-between">
        <span class="text-sm font-bold text-slate-800 dark:text-slate-100">
          行程记录 ({{ orderedTrips.length }})
        </span>
        <div class="flex items-center gap-1">
          <button
            type="button"
            :title="newestFirst ? '当前：最新在前' : '当前：最早在前'"
            class="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            @click="newestFirst = !newestFirst"
          >
            <ArrowUpDown class="w-3.5 h-3.5" />
            <span>{{ newestFirst ? "最新" : "最早" }}</span>
          </button>
          <button
            type="button"
            title="关闭列表"
            class="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            @click="store.isDrawerOpen.value = false"
          >
            <X class="w-4 h-4" />
          </button>
        </div>
      </div>

      <div class="relative">
        <Search class="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          v-model="store.searchQuery.value"
          type="text"
          placeholder="搜索车次、航班、站点、备注..."
          class="w-full pl-8 pr-7 py-1.5 text-xs rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-transparent focus:border-sky-500/60 focus:outline-none text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
        />
        <button
          v-if="store.searchQuery.value"
          type="button"
          class="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          @click="store.searchQuery.value = ''"
        >
          <X class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    <!-- Scrollable list -->
    <div class="flex-1 overflow-y-auto thin-scroll p-2.5 space-y-2">
      <div
        v-if="orderedTrips.length === 0"
        class="text-center text-xs text-slate-400 py-10"
      >
        没有匹配的行程记录
      </div>

      <button
        v-for="trip in orderedTrips"
        :key="trip.id"
        type="button"
        class="w-full text-left rounded-xl p-2.5 border transition-all"
        :class="
          store.selectedTripId.value === trip.id
            ? 'bg-sky-50/90 dark:bg-sky-950/50 border-sky-500/60 shadow-sm'
            : 'bg-white/60 dark:bg-slate-800/40 border-slate-200/70 dark:border-slate-700/50 hover:border-slate-300 dark:hover:border-slate-600'
        "
        @click="pickTrip(trip)"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 min-w-0">
            <span
              class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold shrink-0"
              :class="typeBadge(trip.type).cls"
            >
              <Plane v-if="trip.type === 'FLIGHT'" class="w-3 h-3" />
              <TrainFront v-else class="w-3 h-3" />
              {{ typeBadge(trip.type).label }}
            </span>
            <span class="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
              {{ trip.code }}
            </span>
          </div>
          <span class="text-[11px] text-slate-400 tabular-nums shrink-0">
            {{ trip.date }}<span v-if="trip.departTime" class="ml-1">{{ trip.departTime }}</span>
          </span>
        </div>

        <div class="mt-1.5 flex items-center justify-between text-xs">
          <span class="font-medium text-slate-700 dark:text-slate-200 truncate">
            {{ trip.fromName }} → {{ trip.toName }}
          </span>
          <span class="text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400 ml-2 shrink-0">
            {{ formatDistance(trip.distanceKm) }} km
          </span>
        </div>

        <div
          v-if="trip.seat || trip.price !== undefined || trip.notes"
          class="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400"
        >
          <span class="truncate">
            <template v-if="trip.seat">{{ trip.seat }}</template>
            <template v-if="trip.seat && trip.notes"> · </template>
            <template v-if="trip.notes">{{ trip.notes }}</template>
          </span>
          <span
            v-if="trip.price !== undefined"
            class="font-semibold tabular-nums text-amber-600 dark:text-amber-400 shrink-0"
          >
            ¥{{ trip.price.toFixed(1) }}
          </span>
        </div>
      </button>
    </div>
  </aside>
</template>
