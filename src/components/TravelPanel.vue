<script setup lang="ts">
import { computed, ref } from "vue";
import {
  ArrowLeft,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  List,
  MapPin,
  Plane,
  Search,
  TrainFront,
  X,
} from "lucide-vue-next";
import { useTravelStore } from "@/stores/useTravelStore";
import { formatCurrency, formatDistance } from "@/core/geo";
import { getRoutePalette } from "@/core/routes";
import type { TripItem, TripType } from "@/types/travel";

const store = useTravelStore();
const newestFirst = ref(true);

const orderedTrips = computed(() => {
  const list = [...store.filteredTrips.value];
  list.sort((a, b) => {
    const cmp = newestFirst.value
      ? b.date.localeCompare(a.date)
      : a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    return newestFirst.value
      ? (b.departTime ?? "").localeCompare(a.departTime ?? "")
      : (a.departTime ?? "").localeCompare(b.departTime ?? "");
  });
  return list;
});

const selectedTrip = computed(() => store.selectedTrip.value);

function dotColor(type: TripType): string {
  return getRoutePalette(type, store.isDark.value).base;
}

function typeShortLabel(type: TripType): string {
  if (type === "FLIGHT") return "飞行";
  if (type === "HSR") return "高铁";
  if (type === "INTERCITY") return "城际";
  return "普速";
}

function typeFullLabel(type: TripType): string {
  if (type === "FLIGHT") return "飞行航班";
  if (type === "HSR") return "高速铁路";
  if (type === "INTERCITY") return "城际铁路";
  return "普速列车";
}

function pickTrip(trip: TripItem): void {
  store.selectTrip(trip.id);
  if (typeof window !== "undefined" && window.innerWidth < 768) {
    store.isMobileSheetOpen.value = true;
  }
}

function closeDetail(): void {
  store.selectTrip(null);
}
</script>

<template>
  <!-- Mobile compact top summary pill (when sheet is closed & no trip selected) -->
  <div
    class="md:hidden fixed top-[3.4rem] left-3 right-3 z-[448] flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl apple-glass text-zinc-900 dark:text-zinc-100"
  >
    <div class="min-w-0 flex items-baseline gap-2">
      <span class="text-xs font-bold tracking-tight">旅途足迹</span>
      <span class="text-xs font-semibold tabular-nums text-zinc-600 dark:text-zinc-300 truncate">
        {{ formatDistance(store.filteredStats.value.totalKm) }} km
      </span>
      <span class="text-[11px] text-zinc-400 tabular-nums">
        · {{ store.filteredStats.value.totalCount }} 段
      </span>
    </div>
    <button
      type="button"
      class="apple-press inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-[11px] font-semibold shrink-0"
      @click="store.toggleMobileSheet()"
    >
      <List class="w-3 h-3" />
      <span>{{ store.isMobileSheetOpen.value ? "收起" : "行程" }}</span>
    </button>
  </div>

  <!-- Mobile backdrop scrim when sheet or trip detail is open -->
  <div
    v-if="store.isMobileSheetOpen.value || selectedTrip"
    class="fixed inset-0 z-[452] bg-black/25 backdrop-blur-[1px] md:hidden"
    @click="
      store.isMobileSheetOpen.value = false;
      if (selectedTrip) closeDetail();
    "
  />

  <!-- Unified Left Floating Panel (Desktop) / Bottom Sheet (Mobile) -->
  <aside
    class="apple-spring fixed inset-x-0 bottom-0 max-h-[72dvh] rounded-t-[26px] pb-[env(safe-area-inset-bottom)] md:inset-x-auto md:top-4 md:left-4 md:bottom-auto md:w-[336px] md:max-h-[calc(100dvh-2rem)] md:rounded-[22px] md:pb-0 z-[460] apple-glass text-zinc-900 dark:text-zinc-100 flex flex-col overflow-hidden"
    :class="
      store.isMobileSheetOpen.value || selectedTrip
        ? 'translate-y-0 opacity-100 pointer-events-auto'
        : 'translate-y-full opacity-0 pointer-events-none md:translate-y-0 md:opacity-100 md:pointer-events-auto'
    "
  >
    <!-- Mobile drag indicator -->
    <div class="md:hidden flex justify-center pt-2.5 pb-1 shrink-0">
      <span class="w-9 h-1 rounded-full bg-zinc-300 dark:bg-zinc-600" />
    </div>

    <!-- MODE 1: Selected Trip Detail -->
    <template v-if="selectedTrip">
      <div class="px-4 py-3 border-b apple-divider flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          class="apple-press inline-flex items-center gap-1 text-xs font-medium text-[#007AFF] dark:text-[#38BDF8] hover:opacity-80"
          @click="closeDetail"
        >
          <ArrowLeft class="w-3.5 h-3.5" />
          <span>全部行程</span>
        </button>

        <div class="flex items-center gap-1.5">
          <span
            class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold apple-track"
          >
            <span
              class="w-2 h-2 rounded-full"
              :style="{ backgroundColor: dotColor(selectedTrip.type) }"
            />
            {{ typeFullLabel(selectedTrip.type) }}
          </span>
          <button
            type="button"
            title="关闭详情"
            class="apple-press p-1 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10"
            @click="
              closeDetail();
              store.isMobileSheetOpen.value = false;
            "
          >
            <X class="w-4 h-4" />
          </button>
        </div>
      </div>

      <div class="px-4 py-3.5 border-b apple-divider shrink-0 space-y-2">
        <div class="flex items-baseline justify-between gap-2">
          <h2 class="text-lg font-bold tracking-tight tabular-nums">
            {{ selectedTrip.code }}
          </h2>
          <span class="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            {{ selectedTrip.date }}
            <span v-if="selectedTrip.departTime" class="ml-1">{{ selectedTrip.departTime }}</span>
          </span>
        </div>

        <div class="flex items-baseline justify-between gap-3">
          <div class="text-sm font-semibold truncate">
            {{ selectedTrip.fromName }}
            <span class="text-zinc-400 mx-1">→</span>
            {{ selectedTrip.toName }}
          </div>
          <div class="text-xs font-semibold tabular-nums text-zinc-600 dark:text-zinc-300 shrink-0">
            {{ formatDistance(selectedTrip.distanceKm) }} km
          </div>
        </div>

        <div
          v-if="selectedTrip.model || selectedTrip.seat || selectedTrip.price !== undefined"
          class="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] text-zinc-600 dark:text-zinc-300"
        >
          <span v-if="selectedTrip.model" class="px-2 py-0.5 rounded-md apple-track">
            {{ selectedTrip.model }}
          </span>
          <span v-if="selectedTrip.seat" class="px-2 py-0.5 rounded-md apple-track">
            {{ selectedTrip.seat }}
          </span>
          <span
            v-if="selectedTrip.price !== undefined"
            class="px-2 py-0.5 rounded-md apple-track font-semibold tabular-nums"
          >
            ¥{{ selectedTrip.price.toFixed(1) }}
          </span>
        </div>

        <p v-if="selectedTrip.notes" class="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
          {{ selectedTrip.notes }}
        </p>
      </div>

      <!-- Flight airport pair -->
      <div v-if="selectedTrip.type === 'FLIGHT'" class="p-4 grid grid-cols-2 gap-2.5 text-xs">
        <button
          type="button"
          class="apple-press text-left rounded-2xl apple-track p-3 hover:bg-black/[0.08] dark:hover:bg-white/[0.12] transition-colors"
          @click="store.focusStop(selectedTrip.fromCoord)"
        >
          <div class="flex items-center justify-between text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
            <span>起飞</span>
            <span class="font-mono">{{ selectedTrip.fromId }}</span>
          </div>
          <div class="mt-1 font-semibold truncate text-zinc-900 dark:text-zinc-100">
            {{ selectedTrip.fromName }}
          </div>
        </button>

        <button
          type="button"
          class="apple-press text-left rounded-2xl apple-track p-3 hover:bg-black/[0.08] dark:hover:bg-white/[0.12] transition-colors"
          @click="store.focusStop(selectedTrip.toCoord)"
        >
          <div class="flex items-center justify-between text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
            <span>到达</span>
            <span class="font-mono">{{ selectedTrip.toId }}</span>
          </div>
          <div class="mt-1 font-semibold truncate text-zinc-900 dark:text-zinc-100">
            {{ selectedTrip.toName }}
          </div>
        </button>
      </div>

      <!-- Rail timetable stops -->
      <div v-else class="flex-1 min-h-0 flex flex-col">
        <div class="px-4 pt-3 pb-1.5 flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">
          <span>经停时刻 ({{ selectedTrip.stops?.length ?? 0 }} 站 · 点击定位)</span>
          <span v-if="selectedTrip.timetableVersion" class="font-mono text-[10px] opacity-75">
            {{ selectedTrip.timetableVersion }}
          </span>
        </div>

        <div class="flex-1 overflow-y-auto thin-scroll scroll-fade-y px-3 pb-3">
          <div class="relative">
            <button
              v-for="(stop, idx) in selectedTrip.stops || []"
              :key="`${stop.name}-${idx}`"
              type="button"
              class="apple-press relative w-full flex items-center justify-between gap-2 px-2 py-2 rounded-xl text-xs hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
              @click="store.focusStop(stop.coord)"
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <!-- Vertical track spine -->
                <span class="relative flex items-center justify-center w-3 shrink-0">
                  <span
                    v-if="idx > 0"
                    class="absolute bottom-1/2 w-[2px] h-5 bg-zinc-200 dark:bg-zinc-700"
                  />
                  <span
                    v-if="idx < (selectedTrip.stops?.length ?? 1) - 1"
                    class="absolute top-1/2 w-[2px] h-5 bg-zinc-200 dark:bg-zinc-700"
                  />
                  <span
                    class="relative z-10 rounded-full shrink-0"
                    :class="
                      idx === 0 || idx === (selectedTrip.stops?.length ?? 1) - 1
                        ? 'w-2.5 h-2.5 ring-2 ring-white dark:ring-zinc-900'
                        : 'w-1.5 h-1.5 bg-zinc-400 dark:bg-zinc-500'
                    "
                    :style="
                      idx === 0 || idx === (selectedTrip.stops?.length ?? 1) - 1
                        ? { backgroundColor: dotColor(selectedTrip.type) }
                        : undefined
                    "
                  />
                </span>

                <span
                  class="truncate"
                  :class="
                    idx === 0 || idx === (selectedTrip.stops?.length ?? 1) - 1
                      ? 'font-semibold text-zinc-900 dark:text-zinc-100'
                      : 'text-zinc-600 dark:text-zinc-300'
                  "
                >
                  {{ stop.name }}
                </span>
                <MapPin class="w-3 h-3 text-zinc-400 opacity-50 shrink-0" />
              </div>

              <div class="flex items-center gap-2.5 text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                <span>
                  <template v-if="idx === 0">{{ stop.dep || "--:--" }} 发</template>
                  <template v-else-if="idx === (selectedTrip.stops?.length ?? 1) - 1">{{ stop.arr || "--:--" }} 到</template>
                  <template v-else>{{ stop.arr || "--:--" }} / {{ stop.dep || "--:--" }}</template>
                  <span v-if="stop.day > 0" class="text-[10px] text-amber-500 ml-0.5">+{{ stop.day }}</span>
                </span>
                <span class="w-12 text-right font-mono text-[10px]">{{ Math.round(stop.km) }} km</span>
              </div>
            </button>
          </div>
        </div>
      </div>
    </template>

    <!-- MODE 2: Overview Summary & Trip List -->
    <template v-else>
      <!-- Hero Header -->
      <div class="px-4 pt-3.5 pb-3 border-b apple-divider shrink-0">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <h1 class="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                旅途足迹
              </h1>
              <span
                v-if="store.yearFilter.value !== 'ALL'"
                class="px-1.5 py-0.5 rounded-full text-[10px] font-semibold apple-track text-zinc-600 dark:text-zinc-300 tabular-nums"
              >
                {{ store.yearFilter.value }}
              </span>
            </div>
            <div class="mt-1 flex items-baseline gap-1.5 tabular-nums">
              <span class="text-2xl font-bold tracking-[-0.03em] leading-none">
                {{ formatDistance(store.filteredStats.value.totalKm) }}
              </span>
              <span class="text-xs font-medium text-zinc-500 dark:text-zinc-400">km</span>
            </div>
            <p class="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
              {{ store.filteredStats.value.totalCount }} 段行程 · 绕地球
              {{ store.filteredStats.value.earthLaps.toFixed(2) }} 圈 ·
              {{ formatCurrency(store.filteredStats.value.totalSpend) }}
            </p>
          </div>

          <!-- Desktop collapse button / Mobile close button -->
          <button
            type="button"
            :title="store.isPanelCollapsed.value ? '展开面板' : '收起面板'"
            class="hidden md:flex apple-press p-1.5 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10 shrink-0 self-start"
            @click="store.togglePanelCollapsed()"
          >
            <ChevronDown v-if="store.isPanelCollapsed.value" class="w-4 h-4" />
            <ChevronUp v-else class="w-4 h-4" />
          </button>
          <button
            type="button"
            title="关闭"
            class="md:hidden apple-press p-1.5 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10 shrink-0 self-start"
            @click="store.isMobileSheetOpen.value = false"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Clean Flight / Rail breakdown strip (no boxed cards) -->
        <div
          v-show="!store.isPanelCollapsed.value"
          class="mt-3 pt-2.5 border-t apple-divider grid grid-cols-2 gap-3 text-[11px]"
        >
          <div class="space-y-0.5">
            <div class="flex items-center gap-1.5 font-medium text-zinc-700 dark:text-zinc-200">
              <Plane class="w-3 h-3 text-[#007AFF] dark:text-[#38BDF8]" />
              <span>飞行 {{ store.filteredStats.value.flightCount }} 次</span>
            </div>
            <div class="tabular-nums text-zinc-500 dark:text-zinc-400">
              {{ formatDistance(store.filteredStats.value.flightKm) }} km · {{ store.filteredStats.value.airportCount }} 机场
            </div>
          </div>

          <div class="border-l apple-divider pl-3 space-y-0.5">
            <div class="flex items-center gap-1.5 font-medium text-zinc-700 dark:text-zinc-200">
              <TrainFront class="w-3 h-3 text-[#F43F5E] dark:text-[#FF5449]" />
              <span>铁路 {{ store.filteredStats.value.railCount }} 次</span>
            </div>
            <div class="tabular-nums text-zinc-500 dark:text-zinc-400">
              {{ formatDistance(store.filteredStats.value.railKm) }} km · {{ store.filteredStats.value.stationCount }} 车站
            </div>
          </div>
        </div>
      </div>

      <!-- Search + Trip List Body -->
      <div v-show="!store.isPanelCollapsed.value" class="flex-1 min-h-0 flex flex-col">
        <div class="px-3 py-2 border-b apple-divider flex items-center gap-1.5 shrink-0">
          <div class="relative flex-1">
            <Search class="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              v-model="store.searchQuery.value"
              type="text"
              placeholder="搜索车次、航班、站点..."
              class="w-full pl-8 pr-7 py-1.5 text-xs rounded-xl apple-track border border-transparent focus:border-[#007AFF]/50 dark:focus:border-[#38BDF8]/50 focus:outline-none text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400"
            />
            <button
              v-if="store.searchQuery.value"
              type="button"
              aria-label="清空搜索"
              class="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              @click="store.searchQuery.value = ''"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            :title="newestFirst ? '当前：最新在前' : '当前：最早在前'"
            class="apple-press flex items-center gap-1 px-2 py-1.5 rounded-xl text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
            @click="newestFirst = !newestFirst"
          >
            <ArrowUpDown class="w-3 h-3" />
            <span>{{ newestFirst ? "最新" : "最早" }}</span>
          </button>
        </div>

        <!-- Hairline scrollable list -->
        <div class="flex-1 min-h-0 overflow-y-auto thin-scroll scroll-fade-y divide-y apple-divider">
          <div
            v-if="orderedTrips.length === 0"
            class="text-center text-xs text-zinc-400 py-10"
          >
            没有匹配的行程记录
          </div>

          <button
            v-for="trip in orderedTrips"
            :key="trip.id"
            type="button"
            class="apple-press w-full text-left px-4 py-2.5 hover:bg-black/[0.035] dark:hover:bg-white/[0.05] transition-colors"
            @click="pickTrip(trip)"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <span
                  class="w-2 h-2 rounded-full shrink-0"
                  :style="{ backgroundColor: dotColor(trip.type) }"
                />
                <span class="text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums truncate">
                  {{ trip.code }}
                </span>
                <span class="text-[10px] font-medium text-zinc-400 dark:text-zinc-500 shrink-0">
                  {{ typeShortLabel(trip.type) }}
                </span>
              </div>
              <span class="text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0">
                {{ trip.date }}
              </span>
            </div>

            <div class="mt-1 pl-4 flex items-center justify-between gap-2 text-xs">
              <span class="text-zinc-700 dark:text-zinc-200 truncate">
                {{ trip.fromName }} → {{ trip.toName }}
              </span>
              <span class="text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                {{ formatDistance(trip.distanceKm) }} km
                <template v-if="trip.price !== undefined">
                  · ¥{{ trip.price.toFixed(0) }}
                </template>
              </span>
            </div>
          </button>
        </div>
      </div>
    </template>
  </aside>
</template>
