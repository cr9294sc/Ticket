<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { X } from "lucide-vue-next";
import { useTravelStore } from "@/stores/useTravelStore";
import { useSheetDismiss } from "@/composables/useSheetDismiss";
import { formatDistance } from "@/core/geo";
import { getTripBadgeColor, getTripShortLabel } from "@/core/routes";
import type { TripItem, TripType } from "@/types/travel";

const PICKER_MAX_WIDTH_PX = 320;
const PICKER_MAX_HEIGHT_PX = 340;
const VIEWPORT_EDGE_MARGIN_PX = 12;
const VIEWPORT_VERTICAL_MARGIN_PX = 16;
const ANCHOR_HORIZONTAL_OFFSET_PX = 14;
const ANCHOR_VERTICAL_OFFSET_PX = 36;
const MODE_SORT_ORDER: ReadonlyArray<TripType> = ["HSR", "INTERCITY", "TRAIN", "FLIGHT"];

const props = defineProps<{
  trips: TripItem[];
  anchor: { x: number; y: number } | null;
  isDesktop: boolean;
}>();

const emit = defineEmits<{
  select: [tripId: string];
  close: [];
}>();

const store = useTravelStore();
const modeFilter = ref<"ALL" | TripType>("ALL");

const isOpen = computed(() => props.trips.length > 0 && props.anchor !== null);

const {
  sheetStyle,
  handleTouchStart,
  handleTouchMove,
  handleTouchEnd,
} = useSheetDismiss(() => emit("close"));

watch(
  () => props.trips,
  () => {
    modeFilter.value = "ALL";
  }
);

const availableTypes = computed<TripType[]>(() => {
  const seen = new Set<TripType>();
  for (const trip of props.trips) seen.add(trip.type);
  return MODE_SORT_ORDER.filter((type) => seen.has(type));
});

const visibleTrips = computed<TripItem[]>(() => {
  if (modeFilter.value === "ALL") return props.trips;
  return props.trips.filter((trip) => trip.type === modeFilter.value);
});

const EMPTY_STYLE: Record<string, string> = {};

const desktopPopoverStyle = computed<Record<string, string>>(() => {
  if (!props.anchor || typeof window === "undefined") {
    return EMPTY_STYLE;
  }
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const panelWidth = Math.min(PICKER_MAX_WIDTH_PX, viewportWidth - VIEWPORT_EDGE_MARGIN_PX * 2);

  let left = props.anchor.x + ANCHOR_HORIZONTAL_OFFSET_PX;
  if (left + panelWidth > viewportWidth - VIEWPORT_EDGE_MARGIN_PX) {
    left = Math.max(
      VIEWPORT_EDGE_MARGIN_PX,
      props.anchor.x - panelWidth - ANCHOR_HORIZONTAL_OFFSET_PX
    );
  }

  let top = props.anchor.y - ANCHOR_VERTICAL_OFFSET_PX;
  if (top + PICKER_MAX_HEIGHT_PX > viewportHeight - VIEWPORT_VERTICAL_MARGIN_PX) {
    top = Math.max(
      VIEWPORT_VERTICAL_MARGIN_PX,
      viewportHeight - PICKER_MAX_HEIGHT_PX - VIEWPORT_VERTICAL_MARGIN_PX
    );
  }
  top = Math.max(VIEWPORT_VERTICAL_MARGIN_PX, top);

  return {
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
    width: `${panelWidth}px`,
  };
});

const containerStyle = computed<Record<string, string>>(() => {
  return props.isDesktop ? desktopPopoverStyle.value : sheetStyle.value;
});

function handleSelectTrip(trip: TripItem): void {
  emit("select", trip.id);
}
</script>

<template>
  <div
    v-if="isOpen"
    class="fixed inset-0 z-[475] bg-black/25 backdrop-blur-[1px] md:hidden"
    @click="emit('close')"
  />

  <Transition name="popover-pop">
    <div
      v-if="isOpen"
      class="fixed inset-x-0 bottom-0 max-h-[58dvh] rounded-t-[26px] pb-[env(safe-area-inset-bottom)] md:inset-x-auto md:bottom-auto md:max-h-none md:rounded-[24px] md:pb-0 z-[480] apple-glass-elevated overflow-hidden text-zinc-950 dark:text-zinc-50 flex flex-col"
      :style="containerStyle"
      role="dialog"
      aria-label="附近线路行程"
    >
      <div
        class="shrink-0"
        @touchstart.passive="handleTouchStart"
        @touchmove.passive="handleTouchMove"
        @touchend="handleTouchEnd"
        @touchcancel="handleTouchEnd"
      >
        <div class="md:hidden flex justify-center pt-2 pb-0.5">
          <button
            type="button"
            aria-label="关闭附近线路行程"
            class="px-6 py-1.5 -my-1 rounded-full flex items-center justify-center"
            @click="emit('close')"
          >
            <span class="w-9 h-1 rounded-full bg-zinc-400/70 dark:bg-zinc-500/70" />
          </button>
        </div>

        <div class="px-3.5 py-2.5 border-b apple-divider flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-xs font-semibold tracking-tight truncate">
              经过此处的行程
            </div>
            <div class="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
              共 {{ trips.length }} 次记录 · 点选查看详情
            </div>
          </div>
          <button
            type="button"
            title="关闭"
            aria-label="关闭附近线路行程"
            class="apple-press p-1.5 -mr-1 rounded-full text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-50 hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
            @click="emit('close')"
          >
            <X class="w-4 h-4" :stroke-width="1.75" />
          </button>
        </div>
      </div>

      <div
        v-if="availableTypes.length > 1"
        class="px-3 py-1.5 border-b apple-divider flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0"
      >
        <button
          type="button"
          class="apple-press px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors"
          :class="
            modeFilter === 'ALL'
              ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 font-semibold'
              : 'text-zinc-700 dark:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10'
          "
          @click="modeFilter = 'ALL'"
        >
          全部 ({{ trips.length }})
        </button>
        <button
          v-for="type in availableTypes"
          :key="type"
          type="button"
          class="apple-press inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap"
          :class="
            modeFilter === type
              ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 font-semibold'
              : 'text-zinc-700 dark:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10'
          "
          @click="modeFilter = type"
        >
          <span
            class="w-1.5 h-1.5 rounded-full shrink-0"
            :style="{ backgroundColor: getTripBadgeColor(type, store.colorTheme.value) }"
          />
          {{ getTripShortLabel(type) }}
        </button>
      </div>

      <div class="max-h-60 overflow-y-auto thin-scroll divide-y apple-divider">
        <button
          v-for="trip in visibleTrips"
          :key="trip.id"
          type="button"
          class="apple-press w-full text-left px-3.5 py-2.5 hover:bg-black/[0.035] dark:hover:bg-white/[0.06] transition-colors flex items-center justify-between gap-2.5"
          @click="handleSelectTrip(trip)"
        >
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5">
              <span
                class="w-2 h-2 rounded-full shrink-0"
                :style="{ backgroundColor: getTripBadgeColor(trip.type, store.colorTheme.value) }"
              />
              <span class="text-xs font-semibold tabular-nums truncate">
                {{ trip.code }}
              </span>
              <span class="text-[11px] text-zinc-600 dark:text-zinc-300 truncate">
                {{ trip.fromName }} → {{ trip.toName }}
              </span>
            </div>
            <div class="mt-0.5 pl-3.5 text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums truncate">
              {{ trip.date }}<span v-if="trip.departTime" class="ml-1">{{ trip.departTime }}</span>
              <span class="mx-1">·</span>
              {{ formatDistance(trip.distanceKm) }} km
            </div>
          </div>
          <span
            v-if="trip.price !== undefined"
            class="text-[11px] font-medium tabular-nums text-zinc-700 dark:text-zinc-200 shrink-0"
          >
            ¥{{ trip.price.toFixed(0) }}
          </span>
        </button>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.popover-pop-enter-active,
.popover-pop-leave-active {
  transition: opacity 150ms ease-out, transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}
.popover-pop-enter-from,
.popover-pop-leave-to {
  opacity: 0;
  transform: scale(0.94) translateY(4px);
}

@media (prefers-reduced-motion: reduce) {
  .popover-pop-enter-active,
  .popover-pop-leave-active {
    transition: opacity 140ms ease;
  }
  .popover-pop-enter-from,
  .popover-pop-leave-to {
    transform: none;
  }
}
</style>
