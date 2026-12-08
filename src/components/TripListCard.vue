<script setup lang="ts">
import { computed, ref } from "vue";
import { ArrowUpDown, Search, X } from "lucide-vue-next";
import { useTravelStore } from "@/stores/useTravelStore";
import { useSheetDismiss } from "@/composables/useSheetDismiss";
import { formatDistance } from "@/core/geo";
import { getRoutePalette } from "@/core/routes";
import type { TripItem, TripType } from "@/types/travel";

const store = useTravelStore();
const newestFirst = ref(true);

const { sheetStyle, onTouchStart, onTouchMove, onTouchEnd } = useSheetDismiss(() => {
  store.isTripListOpen.value = false;
});

const hasActiveFilter = computed(
  () =>
    store.transportFilter.value !== "ALL" ||
    store.yearFilter.value !== "ALL" ||
    store.searchQuery.value.trim().length > 0
);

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

function dotColor(type: TripType): string {
  return getRoutePalette(type, store.isDark.value).base;
}

function typeShortLabel(type: TripType): string {
  if (type === "FLIGHT") return "飞行";
  if (type === "HSR") return "高铁";
  if (type === "INTERCITY") return "城际";
  return "普速";
}

function pickTrip(trip: TripItem): void {
  store.selectTrip(trip.id);
  if (typeof window !== "undefined" && window.innerWidth < 768) {
    store.isTripListOpen.value = false;
  }
}
</script>

<template>
  <!-- Mobile scrim -->
  <div
    v-if="store.isTripListOpen.value"
    class="fixed inset-0 z-[454] bg-black/25 backdrop-blur-[1px] md:hidden"
    @click="store.isTripListOpen.value = false"
  />

  <Transition name="card-pop">
    <aside
      v-if="store.isTripListOpen.value"
      aria-label="行程列表"
      :style="sheetStyle"
      class="fixed inset-x-0 bottom-0 max-h-[58dvh] rounded-t-[26px] pb-[env(safe-area-inset-bottom)] md:inset-x-auto md:top-[max(4rem,calc(env(safe-area-inset-top)+3.25rem))] md:right-4 md:bottom-auto md:w-[316px] md:max-h-[min(52dvh,430px)] md:rounded-[24px] md:pb-0 z-[460] apple-glass-elevated text-zinc-950 dark:text-zinc-50 flex flex-col overflow-hidden"
    >
      <!-- Mobile grabber & header with swipe-to-dismiss -->
      <div
        class="shrink-0"
        @touchstart.passive="onTouchStart"
        @touchmove.passive="onTouchMove"
        @touchend="onTouchEnd"
        @touchcancel="onTouchEnd"
      >
        <div class="md:hidden flex justify-center pt-2 pb-0.5">
          <button
            type="button"
            aria-label="关闭行程列表"
            class="px-6 py-1.5 -my-1 rounded-full flex items-center justify-center"
            @click="store.isTripListOpen.value = false"
          >
            <span class="w-9 h-1 rounded-full bg-zinc-400/70 dark:bg-zinc-500/70" />
          </button>
        </div>

        <!-- Compact Header & Search -->
        <div class="px-3.5 pt-2.5 pb-2.5 border-b apple-divider space-y-2">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-baseline gap-1.5">
              <span class="text-xs font-semibold tracking-tight">行程记录</span>
              <span class="text-[11px] font-medium text-zinc-600 dark:text-zinc-300 tabular-nums">
                {{ orderedTrips.length }}
              </span>
            </div>

            <div class="flex items-center gap-1">
              <button
                type="button"
                :title="newestFirst ? '当前：最新在前' : '当前：最早在前'"
                :aria-label="newestFirst ? '切换排序，当前最新在前' : '切换排序，当前最早在前'"
                class="apple-press flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10"
                @click="newestFirst = !newestFirst"
              >
                <ArrowUpDown class="w-3 h-3" :stroke-width="1.75" />
                <span>{{ newestFirst ? "最新" : "最早" }}</span>
              </button>
              <button
                type="button"
                title="关闭列表"
                aria-label="关闭行程列表"
                class="apple-press p-2 -mr-1 rounded-full text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-50 hover:bg-black/5 dark:hover:bg-white/10"
                @click="store.isTripListOpen.value = false"
              >
                <X class="w-4 h-4" :stroke-width="1.75" />
              </button>
            </div>
          </div>

          <div class="relative">
            <Search
              class="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-600 dark:text-zinc-300 pointer-events-none"
              :stroke-width="1.75"
            />
            <input
              v-model="store.searchQuery.value"
              type="search"
              enterkeyhint="search"
              aria-label="搜索车次、航班或站点"
              placeholder="搜索车次、航班、站点…"
              class="w-full pl-8 pr-8 py-2 text-xs rounded-xl apple-track border border-transparent focus:border-[#0066CC] dark:focus:border-[#38BDF8] text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-600 dark:placeholder:text-zinc-300"
            />
            <button
              v-if="store.searchQuery.value"
              type="button"
              aria-label="清空搜索"
              class="apple-press absolute right-1 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-50 hover:bg-black/5 dark:hover:bg-white/10"
              @click="store.searchQuery.value = ''"
            >
              <X class="w-3.5 h-3.5" :stroke-width="1.75" />
            </button>
          </div>
        </div>
      </div>

      <!-- Hairline scrollable list -->
      <div class="flex-1 min-h-0 overflow-y-auto thin-scroll scroll-fade-y divide-y apple-divider">
        <div
          v-if="orderedTrips.length === 0"
          class="text-center px-4 py-8 space-y-2.5"
        >
          <p class="text-xs text-zinc-600 dark:text-zinc-300">没有匹配的行程记录</p>
          <button
            v-if="hasActiveFilter"
            type="button"
            class="apple-press inline-flex items-center px-3 py-1.5 rounded-full text-xs font-semibold bg-[#0066CC] dark:bg-[#38BDF8] text-white dark:text-zinc-950"
            @click="store.resetFilters()"
          >
            重置筛选条件
          </button>
        </div>

        <button
          v-for="trip in orderedTrips"
          :key="trip.id"
          type="button"
          class="apple-press w-full text-left px-3.5 py-2.5 transition-colors"
          :class="
            store.selectedTripId.value === trip.id
              ? 'bg-[#0066CC]/12 dark:bg-[#38BDF8]/18'
              : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
          "
          @click="pickTrip(trip)"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 min-w-0">
              <span
                class="w-2 h-2 rounded-full shrink-0"
                :style="{ backgroundColor: dotColor(trip.type) }"
              />
              <span class="text-xs font-semibold tabular-nums truncate">
                {{ trip.code }}
              </span>
              <span class="text-[11px] font-medium text-zinc-600 dark:text-zinc-300 shrink-0">
                {{ typeShortLabel(trip.type) }}
              </span>
            </div>
            <span class="text-[11px] font-medium text-zinc-600 dark:text-zinc-300 tabular-nums shrink-0">
              {{ trip.date }}
            </span>
          </div>

          <div class="mt-1 pl-3.5 flex items-center justify-between gap-2 text-xs">
            <span class="font-medium text-zinc-800 dark:text-zinc-100 truncate">
              {{ trip.fromName }} → {{ trip.toName }}
            </span>
            <span class="text-[11px] font-medium tabular-nums text-zinc-600 dark:text-zinc-300 shrink-0">
              {{ formatDistance(trip.distanceKm) }} km
              <template v-if="trip.price !== undefined">
                · ¥{{ trip.price.toFixed(0) }}
              </template>
            </span>
          </div>
        </button>
      </div>
    </aside>
  </Transition>
</template>

<style scoped>
.card-pop-enter-active,
.card-pop-leave-active {
  transition: opacity 180ms ease-out, transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
}
.card-pop-enter-from,
.card-pop-leave-to {
  opacity: 0;
  transform: translateY(12px) scale(0.97);
}
@media (min-width: 768px) {
  .card-pop-enter-from,
  .card-pop-leave-to {
    transform: translateY(-8px) scale(0.97);
  }
}
@media (prefers-reduced-motion: reduce) {
  .card-pop-enter-active,
  .card-pop-leave-active {
    transition: opacity 150ms ease;
  }
  .card-pop-enter-from,
  .card-pop-leave-to {
    transform: none;
  }
}
</style>
