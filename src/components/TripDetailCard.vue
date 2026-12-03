<script setup lang="ts">
import { computed } from "vue";
import { MapPin, Plane, TrainFront, X } from "lucide-vue-next";
import { useTravelStore } from "@/stores/useTravelStore";
import { formatDistance } from "@/core/geo";

const store = useTravelStore();
const trip = computed(() => store.selectedTrip.value);

const typeMeta = computed(() => {
  const t = trip.value?.type;
  if (t === "FLIGHT") {
    return {
      label: "飞行航班",
      badge: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
      dot: "bg-sky-500",
    };
  }
  if (t === "HSR") {
    return {
      label: "高速铁路",
      badge: "bg-orange-500/15 text-orange-600 dark:text-orange-400",
      dot: "bg-orange-500",
    };
  }
  if (t === "INTERCITY") {
    return {
      label: "城际铁路",
      badge: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
      dot: "bg-violet-500",
    };
  }
  return {
    label: "普速列车",
    badge: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    dot: "bg-emerald-500",
  };
});
</script>

<template>
  <section
    v-if="trip"
    class="fixed inset-x-0 bottom-0 max-h-[58dvh] rounded-t-3xl pb-[env(safe-area-inset-bottom)] md:inset-x-auto md:bottom-4 md:left-4 md:w-[calc(100vw-2rem)] md:max-w-md md:max-h-none md:rounded-2xl md:pb-0 z-[455] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 shadow-2xl overflow-hidden text-slate-800 dark:text-slate-100 flex flex-col"
  >
    <!-- Mobile handle indicator -->
    <div class="md:hidden flex justify-center pt-2 pb-0.5 shrink-0">
      <span class="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700"></span>
    </div>
    <!-- Header -->
    <div class="px-4 py-3 border-b border-slate-200/70 dark:border-slate-700/60 flex items-start justify-between gap-3">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-1.5">
          <span
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold"
            :class="typeMeta.badge"
          >
            <Plane v-if="trip.type === 'FLIGHT'" class="w-3 h-3" />
            <TrainFront v-else class="w-3 h-3" />
            {{ typeMeta.label }}
          </span>
          <span class="text-sm font-extrabold tracking-tight">{{ trip.code }}</span>
          <span class="text-xs text-slate-400 tabular-nums">
            {{ trip.date }}<span v-if="trip.departTime" class="ml-1">{{ trip.departTime }}</span>
          </span>
          <span
            v-if="trip.model"
            class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-600 dark:text-slate-300"
          >
            {{ trip.model }}
          </span>
          <span
            v-if="trip.seat"
            class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-600 dark:text-slate-300"
          >
            {{ trip.seat }}
          </span>
          <span
            v-if="trip.price !== undefined"
            class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-semibold tabular-nums"
          >
            ¥{{ trip.price.toFixed(1) }}
          </span>
        </div>

        <div class="mt-1.5 flex items-baseline justify-between gap-3">
          <div class="text-sm font-bold truncate">
            {{ trip.fromName }}
            <span class="text-slate-400 mx-1">→</span>
            {{ trip.toName }}
          </div>
          <div class="text-xs font-bold tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
            {{ formatDistance(trip.distanceKm) }} km
          </div>
        </div>

        <p v-if="trip.notes" class="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {{ trip.notes }}
        </p>
      </div>

      <button
        type="button"
        title="关闭详情"
        class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
        @click="store.selectTrip(null)"
      >
        <X class="w-4 h-4" />
      </button>
    </div>

    <!-- Flight details -->
    <div v-if="trip.type === 'FLIGHT'" class="px-4 py-3 grid grid-cols-2 gap-3 text-xs">
      <button
        type="button"
        class="text-left rounded-xl bg-slate-100/80 dark:bg-slate-800/70 p-2.5 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
        @click="store.focusStop(trip.fromCoord)"
      >
        <div class="flex items-center justify-between">
          <span class="text-[10px] font-semibold text-sky-600 dark:text-sky-400">起飞机场</span>
          <span class="font-mono font-bold text-slate-500 dark:text-slate-400">{{ trip.fromId }}</span>
        </div>
        <div class="mt-0.5 font-semibold truncate">{{ trip.fromName }}</div>
        <div class="mt-0.5 text-[10px] font-mono text-slate-400">
          {{ trip.fromCoord[1].toFixed(4) }}, {{ trip.fromCoord[0].toFixed(4) }}
        </div>
      </button>

      <button
        type="button"
        class="text-left rounded-xl bg-slate-100/80 dark:bg-slate-800/70 p-2.5 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
        @click="store.focusStop(trip.toCoord)"
      >
        <div class="flex items-center justify-between">
          <span class="text-[10px] font-semibold text-sky-600 dark:text-sky-400">到达机场</span>
          <span class="font-mono font-bold text-slate-500 dark:text-slate-400">{{ trip.toId }}</span>
        </div>
        <div class="mt-0.5 font-semibold truncate">{{ trip.toName }}</div>
        <div class="mt-0.5 text-[10px] font-mono text-slate-400">
          {{ trip.toCoord[1].toFixed(4) }}, {{ trip.toCoord[0].toFixed(4) }}
        </div>
      </button>
    </div>

    <!-- RailLog timetable stop list -->
    <div v-else class="px-4 py-2.5">
      <div class="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-2">
        <span>经停站点 ({{ trip.stops?.length ?? 0 }} 站 · 点击站名定位)</span>
        <span v-if="trip.timetableVersion" class="font-mono text-[10px]">
          RailLog {{ trip.timetableVersion }}
        </span>
      </div>

      <div class="max-h-[28dvh] md:max-h-48 overflow-y-auto thin-scroll pr-1 space-y-1">
        <button
          v-for="(stop, idx) in trip.stops || []"
          :key="`${stop.name}-${idx}`"
          type="button"
          class="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors"
          @click="store.focusStop(stop.coord)"
        >
          <div class="flex items-center gap-2 min-w-0">
            <span
              class="w-2 h-2 rounded-full shrink-0"
              :class="
                idx === 0 || idx === (trip.stops?.length ?? 1) - 1
                  ? typeMeta.dot
                  : 'bg-slate-300 dark:bg-slate-600'
              "
            />
            <span
              class="truncate"
              :class="
                idx === 0 || idx === (trip.stops?.length ?? 1) - 1
                  ? 'font-bold'
                  : 'font-medium text-slate-700 dark:text-slate-300'
              "
            >
              {{ stop.name }}
            </span>
            <MapPin class="w-3 h-3 text-slate-400 opacity-60 shrink-0" />
          </div>

          <div class="flex items-center gap-2.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
            <span>
              <template v-if="idx === 0">{{ stop.dep || "--:--" }} 发</template>
              <template v-else-if="idx === (trip.stops?.length ?? 1) - 1">{{ stop.arr || "--:--" }} 到</template>
              <template v-else>{{ stop.arr || "--:--" }} / {{ stop.dep || "--:--" }}</template>
              <span v-if="stop.day > 0" class="text-[10px] text-amber-600 dark:text-amber-400 ml-0.5">+{{ stop.day }}天</span>
            </span>
            <span class="w-14 text-right font-mono">{{ Math.round(stop.km) }} km</span>
          </div>
        </button>
      </div>
    </div>
  </section>
</template>
