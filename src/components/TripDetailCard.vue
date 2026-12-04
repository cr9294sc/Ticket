<script setup lang="ts">
import { computed } from "vue";
import { MapPin, X } from "lucide-vue-next";
import { useTravelStore } from "@/stores/useTravelStore";
import { formatDistance } from "@/core/geo";
import { getRoutePalette } from "@/core/routes";
import type { TripType } from "@/types/travel";

const store = useTravelStore();
const trip = computed(() => store.selectedTrip.value);

function dotColor(type: TripType): string {
  return getRoutePalette(type, store.isDark.value).base;
}

function typeFullLabel(type: TripType): string {
  if (type === "FLIGHT") return "飞行航班";
  if (type === "HSR") return "高速铁路";
  if (type === "INTERCITY") return "城际铁路";
  return "普速列车";
}
</script>

<template>
  <!-- Mobile backdrop scrim -->
  <div
    v-if="trip"
    class="fixed inset-0 z-[454] bg-black/25 backdrop-blur-[1px] md:hidden"
    @click="store.selectTrip(null)"
  />

  <Transition name="detail-pop">
    <section
      v-if="trip"
      aria-label="行程详情"
      class="fixed inset-x-0 bottom-0 max-h-[54dvh] rounded-t-[26px] pb-[env(safe-area-inset-bottom)] md:inset-x-auto md:bottom-5 md:left-4 md:w-[336px] md:max-h-[min(46dvh,380px)] md:rounded-[24px] md:pb-0 z-[462] apple-glass-elevated text-zinc-950 dark:text-zinc-50 flex flex-col overflow-hidden"
    >
      <!-- Mobile drag handle -->
      <div class="md:hidden flex justify-center pt-2.5 pb-0.5 shrink-0">
        <span class="w-9 h-1 rounded-full bg-zinc-400/50 dark:bg-zinc-500/50" />
      </div>

      <!-- Compact Header -->
      <div class="px-4 py-3 border-b apple-divider shrink-0 space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span
              class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold apple-track shrink-0"
            >
              <span
                class="w-2 h-2 rounded-full"
                :style="{ backgroundColor: dotColor(trip.type) }"
              />
              {{ typeFullLabel(trip.type) }}
            </span>
            <span class="text-sm font-bold tracking-tight tabular-nums truncate">
              {{ trip.code }}
            </span>
            <span class="text-[11px] font-medium text-zinc-600 dark:text-zinc-300 tabular-nums shrink-0">
              {{ trip.date }}<span v-if="trip.departTime" class="ml-1">{{ trip.departTime }}</span>
            </span>
          </div>

          <button
            type="button"
            title="关闭详情"
            class="apple-press p-1 rounded-full text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
            @click="store.selectTrip(null)"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="flex items-baseline justify-between gap-3">
          <div class="text-sm font-semibold truncate">
            {{ trip.fromName }}
            <span class="text-zinc-400 mx-1">→</span>
            {{ trip.toName }}
          </div>
          <div class="text-xs font-semibold tabular-nums text-zinc-700 dark:text-zinc-200 shrink-0">
            {{ formatDistance(trip.distanceKm) }} km
          </div>
        </div>

        <div
          v-if="trip.model || trip.seat || trip.price !== undefined || trip.notes"
          class="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] text-zinc-700 dark:text-zinc-200"
        >
          <span v-if="trip.model" class="px-2 py-0.5 rounded-md apple-track">
            {{ trip.model }}
          </span>
          <span v-if="trip.seat" class="px-2 py-0.5 rounded-md apple-track">
            {{ trip.seat }}
          </span>
          <span
            v-if="trip.price !== undefined"
            class="px-2 py-0.5 rounded-md apple-track font-semibold tabular-nums"
          >
            ¥{{ trip.price.toFixed(1) }}
          </span>
          <span v-if="trip.notes" class="text-zinc-600 dark:text-zinc-300 truncate">
            {{ trip.notes }}
          </span>
        </div>
      </div>

      <!-- Flight airport cards -->
      <div v-if="trip.type === 'FLIGHT'" class="p-3.5 grid grid-cols-2 gap-2.5 text-xs">
        <button
          type="button"
          class="apple-press text-left rounded-2xl apple-track p-2.5 hover:bg-black/[0.08] dark:hover:bg-white/[0.12] transition-colors"
          @click="store.focusStop(trip.fromCoord)"
        >
          <div class="flex items-center justify-between text-[10px] font-semibold text-zinc-600 dark:text-zinc-300">
            <span>起飞机场</span>
            <span class="font-mono">{{ trip.fromId }}</span>
          </div>
          <div class="mt-0.5 font-semibold truncate">{{ trip.fromName }}</div>
        </button>

        <button
          type="button"
          class="apple-press text-left rounded-2xl apple-track p-2.5 hover:bg-black/[0.08] dark:hover:bg-white/[0.12] transition-colors"
          @click="store.focusStop(trip.toCoord)"
        >
          <div class="flex items-center justify-between text-[10px] font-semibold text-zinc-600 dark:text-zinc-300">
            <span>到达机场</span>
            <span class="font-mono">{{ trip.toId }}</span>
          </div>
          <div class="mt-0.5 font-semibold truncate">{{ trip.toName }}</div>
        </button>
      </div>

      <!-- Rail timetable stops -->
      <div v-else class="flex-1 min-h-0 flex flex-col">
        <div class="px-4 pt-2.5 pb-1 flex items-center justify-between text-[11px] font-medium text-zinc-600 dark:text-zinc-300 shrink-0">
          <span>经停站点 ({{ trip.stops?.length ?? 0 }} 站 · 点击定位)</span>
          <span v-if="trip.timetableVersion" class="font-mono text-[10px] opacity-80">
            {{ trip.timetableVersion }}
          </span>
        </div>

        <div class="flex-1 overflow-y-auto thin-scroll scroll-fade-y px-3 pb-3">
          <div class="relative">
            <button
              v-for="(stop, idx) in trip.stops || []"
              :key="`${stop.name}-${idx}`"
              type="button"
              class="apple-press relative w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl text-xs hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
              @click="store.focusStop(stop.coord)"
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="relative flex items-center justify-center w-3 shrink-0">
                  <span
                    v-if="idx > 0"
                    class="absolute bottom-1/2 w-[2px] h-4 bg-zinc-400/40 dark:bg-zinc-500/45"
                  />
                  <span
                    v-if="idx < (trip.stops?.length ?? 1) - 1"
                    class="absolute top-1/2 w-[2px] h-4 bg-zinc-400/40 dark:bg-zinc-500/45"
                  />
                  <span
                    class="relative z-10 rounded-full shrink-0"
                    :class="
                      idx === 0 || idx === (trip.stops?.length ?? 1) - 1
                        ? 'w-2.5 h-2.5 ring-2 ring-white/80 dark:ring-zinc-900/80'
                        : 'w-1.5 h-1.5 bg-zinc-500 dark:bg-zinc-400'
                    "
                    :style="
                      idx === 0 || idx === (trip.stops?.length ?? 1) - 1
                        ? { backgroundColor: dotColor(trip.type) }
                        : undefined
                    "
                  />
                </span>

                <span
                  class="truncate"
                  :class="
                    idx === 0 || idx === (trip.stops?.length ?? 1) - 1
                      ? 'font-semibold'
                      : 'font-medium text-zinc-700 dark:text-zinc-200'
                  "
                >
                  {{ stop.name }}
                </span>
                <MapPin class="w-3 h-3 text-zinc-500 opacity-55 shrink-0" />
              </div>

              <div class="flex items-center gap-2.5 text-[11px] tabular-nums text-zinc-600 dark:text-zinc-300 shrink-0">
                <span>
                  <template v-if="idx === 0">{{ stop.dep || "--:--" }} 发</template>
                  <template v-else-if="idx === (trip.stops?.length ?? 1) - 1">{{ stop.arr || "--:--" }} 到</template>
                  <template v-else>{{ stop.arr || "--:--" }} / {{ stop.dep || "--:--" }}</template>
                  <span v-if="stop.day > 0" class="text-[10px] text-amber-600 dark:text-amber-400 ml-0.5">+{{ stop.day }}</span>
                </span>
                <span class="w-12 text-right font-mono text-[10px]">{{ Math.round(stop.km) }} km</span>
              </div>
            </button>
          </div>
        </div>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
.detail-pop-enter-active,
.detail-pop-leave-active {
  transition: opacity 180ms ease-out, transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
}
.detail-pop-enter-from,
.detail-pop-leave-to {
  opacity: 0;
  transform: translateY(14px) scale(0.97);
}
@media (prefers-reduced-motion: reduce) {
  .detail-pop-enter-active,
  .detail-pop-leave-active {
    transition: opacity 150ms ease;
  }
  .detail-pop-enter-from,
  .detail-pop-leave-to {
    transform: none;
  }
}
</style>
