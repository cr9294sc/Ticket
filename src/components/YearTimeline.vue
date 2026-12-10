<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useTravelStore } from "@/stores/useTravelStore";

const OVERFLOW_SLOT_THRESHOLD = 6;
const TRACK_PADDING_PX = 3;
const MIN_EMPTY_BAR_PX = 2;
const MIN_NONEMPTY_BAR_PX = 3;
const MAX_BAR_HEIGHT_PX = 9;
const BAR_VISUAL_SCALE = 0.45;

const store = useTravelStore();
const trackEl = ref<HTMLDivElement | null>(null);

type YearSlot = "ALL" | number;

const slots = computed<YearSlot[]>(() => ["ALL", ...store.availableYears.value]);
const isOverflowMode = computed(() => slots.value.length > OVERFLOW_SLOT_THRESHOLD);

const activeIndex = computed(() => {
  const idx = slots.value.indexOf(store.yearFilter.value);
  return idx >= 0 ? idx : 0;
});

const maxYearCount = computed(() => {
  const counts = Object.values(store.yearTripCounts.value);
  return Math.max(1, ...counts);
});

const isDragging = ref(false);
const dragFraction = ref<number | null>(null);

const thumbTranslatePct = computed(() => {
  if (isDragging.value && dragFraction.value !== null) {
    return dragFraction.value * (slots.value.length - 1) * 100;
  }
  return activeIndex.value * 100;
});

function getSlotCount(slot: YearSlot): number {
  if (slot === "ALL") {
    return Object.values(store.yearTripCounts.value).reduce((a, b) => a + b, 0);
  }
  return store.yearTripCounts.value[slot] ?? 0;
}

function getBarHeightPx(slot: YearSlot): number {
  if (slot === "ALL") return 0;
  const count = getSlotCount(slot);
  if (count <= 0) return MIN_EMPTY_BAR_PX;
  const normalizedHeight = Math.max(
    MIN_NONEMPTY_BAR_PX,
    Math.round((count / maxYearCount.value) * MAX_BAR_HEIGHT_PX)
  );
  return Math.max(MIN_EMPTY_BAR_PX, Math.round(normalizedHeight * BAR_VISUAL_SCALE));
}

function updateFromPointer(clientX: number): void {
  const el = trackEl.value;
  if (!el || slots.value.length <= 1) return;
  const rect = el.getBoundingClientRect();
  const innerWidth = Math.max(1, rect.width - TRACK_PADDING_PX * 2);
  const slotWidth = innerWidth / slots.value.length;
  const relX = clientX - rect.left - TRACK_PADDING_PX - slotWidth / 2;
  const maxSpan = innerWidth - slotWidth;
  const clamped = Math.max(0, Math.min(1, maxSpan > 0 ? relX / maxSpan : 0));
  dragFraction.value = clamped;

  const nearestIdx = Math.round(clamped * (slots.value.length - 1));
  const nextSlot = slots.value[nearestIdx];
  if (nextSlot !== undefined && store.yearFilter.value !== nextSlot) {
    store.setYearFilter(nextSlot);
  }
}

function handlePointerDown(ev: PointerEvent): void {
  if (isOverflowMode.value || ev.button !== 0 || !trackEl.value) return;
  trackEl.value.setPointerCapture(ev.pointerId);
  isDragging.value = true;
  updateFromPointer(ev.clientX);
}

function handlePointerMove(ev: PointerEvent): void {
  if (!isDragging.value) return;
  updateFromPointer(ev.clientX);
}

function handlePointerUp(ev: PointerEvent): void {
  if (!isDragging.value) return;
  if (trackEl.value?.hasPointerCapture(ev.pointerId)) {
    trackEl.value.releasePointerCapture(ev.pointerId);
  }
  isDragging.value = false;
  dragFraction.value = null;
}

function stepYearFilter(delta: number): void {
  const next = Math.max(0, Math.min(slots.value.length - 1, activeIndex.value + delta));
  store.setYearFilter(slots.value[next]);
}

watch(
  () => store.yearFilter.value,
  async () => {
    if (!isOverflowMode.value || !trackEl.value) return;
    await nextTick();
    const activeBtn = trackEl.value.querySelector<HTMLElement>('[aria-checked="true"]');
    activeBtn?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }
);
</script>

<template>
  <nav
    v-if="slots.length > 1"
    aria-label="年份时间轴"
    class="fixed z-[445] bottom-[max(1.95rem,calc(env(safe-area-inset-bottom)+1.55rem))] md:bottom-5 xl:top-4 xl:bottom-auto left-1/2 -translate-x-1/2 max-w-[calc(100vw-1.5rem)] transition-all duration-200"
    :class="[
      store.selectedTrip.value ? 'md:left-[calc(50%+168px)] xl:left-1/2' : 'md:left-1/2',
      store.isTripListOpen.value || store.selectedTrip.value
        ? 'opacity-0 pointer-events-none md:opacity-100 md:pointer-events-auto'
        : 'opacity-100 pointer-events-auto',
    ]"
  >
    <div
      ref="trackEl"
      role="radiogroup"
      aria-label="按年份筛选"
      class="relative p-[3px] rounded-full apple-glass select-none"
      :class="
        isOverflowMode
          ? 'flex items-center gap-0.5 overflow-x-auto no-scrollbar touch-pan-x max-w-full'
          : 'grid items-center touch-none cursor-grab active:cursor-grabbing'
      "
      :style="
        isOverflowMode ? undefined : { gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }
      "
      @pointerdown="handlePointerDown"
      @pointermove="handlePointerMove"
      @pointerup="handlePointerUp"
      @pointercancel="handlePointerUp"
      @keydown.left.prevent="stepYearFilter(-1)"
      @keydown.right.prevent="stepYearFilter(1)"
    >
      <span
        v-if="!isOverflowMode"
        aria-hidden="true"
        class="pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] rounded-full bg-white/95 dark:bg-zinc-600/90 shadow-sm"
        :class="isDragging ? '' : 'apple-spring'"
        :style="{
          width: `calc((100% - 6px) / ${slots.length})`,
          transform: `translateX(${thumbTranslatePct}%)`,
        }"
      />

      <button
        v-for="slot in slots"
        :key="slot"
        type="button"
        role="radio"
        :aria-checked="store.yearFilter.value === slot"
        :title="slot === 'ALL' ? `全部年份 (${getSlotCount(slot)} 次)` : `${slot} 年 (${getSlotCount(slot)} 次)`"
        class="relative z-10 px-2.5 sm:px-3.5 py-1.5 min-h-[30px] rounded-full flex flex-col items-center justify-center min-w-[46px] sm:min-w-[54px] shrink-0 transition-colors"
        :class="[
          store.yearFilter.value === slot
            ? 'text-zinc-950 dark:text-white font-semibold'
            : 'text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white',
          isOverflowMode && store.yearFilter.value === slot
            ? 'bg-white/95 dark:bg-zinc-600/90 shadow-sm'
            : '',
        ]"
        @click.stop="store.setYearFilter(slot)"
      >
        <span class="text-[11px] sm:text-xs leading-none tabular-nums whitespace-nowrap">
          {{ slot === "ALL" ? "全部" : slot }}
        </span>
        <span
          v-if="slot !== 'ALL'"
          class="mt-1 w-3 rounded-full transition-all"
          :class="
            store.yearFilter.value === slot
              ? 'bg-[#0066CC] dark:bg-[#38BDF8]'
              : 'bg-zinc-500/50 dark:bg-zinc-400/50'
          "
          :style="{ height: `${getBarHeightPx(slot)}px` }"
        />
        <span v-else class="mt-1 h-[2px] w-2 rounded-full bg-transparent" />
      </button>
    </div>
  </nav>
</template>
