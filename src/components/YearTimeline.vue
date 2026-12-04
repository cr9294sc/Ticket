<script setup lang="ts">
import { computed, ref } from "vue";
import { useTravelStore } from "@/stores/useTravelStore";

const store = useTravelStore();
const trackEl = ref<HTMLDivElement | null>(null);

type YearSlot = "ALL" | number;

const slots = computed<YearSlot[]>(() => ["ALL", ...store.availableYears.value]);

const activeIndex = computed(() => {
  const idx = slots.value.indexOf(store.yearFilter.value);
  return idx >= 0 ? idx : 0;
});

const maxYearCount = computed(() => {
  const counts = Object.values(store.yearTripCounts.value);
  return Math.max(1, ...counts);
});

// Direct 1:1 pointer scrubbing state
const isDragging = ref(false);
const dragFraction = ref<number | null>(null);

const thumbTranslatePct = computed(() => {
  if (isDragging.value && dragFraction.value !== null) {
    return dragFraction.value * (slots.value.length - 1) * 100;
  }
  return activeIndex.value * 100;
});

function slotCount(slot: YearSlot): number {
  if (slot === "ALL") {
    return Object.values(store.yearTripCounts.value).reduce((a, b) => a + b, 0);
  }
  return store.yearTripCounts.value[slot] ?? 0;
}

function barHeightPx(slot: YearSlot): number {
  if (slot === "ALL") return 0;
  const count = slotCount(slot);
  if (count <= 0) return 2;
  return Math.max(3, Math.round((count / maxYearCount.value) * 9));
}

function updateFromPointer(clientX: number): void {
  const el = trackEl.value;
  if (!el || slots.value.length <= 1) return;
  const rect = el.getBoundingClientRect();
  const padding = 3;
  const innerWidth = Math.max(1, rect.width - padding * 2);
  const slotWidth = innerWidth / slots.value.length;
  const relX = clientX - rect.left - padding - slotWidth / 2;
  const maxSpan = innerWidth - slotWidth;
  const clamped = Math.max(0, Math.min(1, maxSpan > 0 ? relX / maxSpan : 0));
  dragFraction.value = clamped;

  const nearestIdx = Math.round(clamped * (slots.value.length - 1));
  const nextSlot = slots.value[nearestIdx];
  if (nextSlot !== undefined && store.yearFilter.value !== nextSlot) {
    store.yearFilter.value = nextSlot;
  }
}

function onPointerDown(ev: PointerEvent): void {
  if (ev.button !== 0 || !trackEl.value) return;
  trackEl.value.setPointerCapture(ev.pointerId);
  isDragging.value = true;
  updateFromPointer(ev.clientX);
}

function onPointerMove(ev: PointerEvent): void {
  if (!isDragging.value) return;
  updateFromPointer(ev.clientX);
}

function onPointerUp(ev: PointerEvent): void {
  if (!isDragging.value) return;
  if (trackEl.value?.hasPointerCapture(ev.pointerId)) {
    trackEl.value.releasePointerCapture(ev.pointerId);
  }
  isDragging.value = false;
  dragFraction.value = null;
}

function stepYear(delta: number): void {
  const next = Math.max(0, Math.min(slots.value.length - 1, activeIndex.value + delta));
  store.yearFilter.value = slots.value[next];
}
</script>

<template>
  <nav
    v-if="slots.length > 1"
    aria-label="年份时间轴"
    class="fixed z-[445] bottom-[max(0.85rem,env(safe-area-inset-bottom))] md:bottom-5 left-1/2 -translate-x-1/2 md:left-[calc(50%+172px)] max-w-[calc(100vw-1.5rem)] md:max-w-[calc(100vw-440px)] transition-opacity duration-200"
    :class="
      store.isMobileSheetOpen.value || store.selectedTrip.value
        ? 'opacity-0 pointer-events-none md:opacity-100 md:pointer-events-auto'
        : 'opacity-100 pointer-events-auto'
    "
  >
    <div
      ref="trackEl"
      role="radiogroup"
      aria-label="按年份滑动筛选"
      class="relative grid items-center p-[3px] rounded-full apple-glass select-none touch-none cursor-grab active:cursor-grabbing"
      :style="{ gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @keydown.left.prevent="stepYear(-1)"
      @keydown.right.prevent="stepYear(1)"
    >
      <!-- Sliding pill thumb -->
      <span
        aria-hidden="true"
        class="pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] rounded-full bg-white dark:bg-zinc-700/95 shadow-sm"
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
        :title="slot === 'ALL' ? `全部年份 (${slotCount(slot)} 次)` : `${slot} 年 (${slotCount(slot)} 次)`"
        class="relative z-10 px-2.5 sm:px-3.5 py-1 rounded-full flex flex-col items-center justify-center min-w-[44px] sm:min-w-[54px] transition-colors"
        :class="
          store.yearFilter.value === slot
            ? 'text-zinc-900 dark:text-white font-semibold'
            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
        "
        @click.stop="store.yearFilter.value = slot"
      >
        <span class="text-[11px] sm:text-xs leading-none tabular-nums whitespace-nowrap">
          {{ slot === "ALL" ? "全部" : slot }}
        </span>
        <!-- Subtle frequency bar underneath each year -->
        <span
          v-if="slot !== 'ALL'"
          class="mt-1 w-3 rounded-full transition-all"
          :class="
            store.yearFilter.value === slot
              ? 'bg-[#007AFF] dark:bg-[#38BDF8]'
              : 'bg-zinc-400/45 dark:bg-zinc-500/50'
          "
          :style="{ height: `${Math.max(2, Math.round(barHeightPx(slot) * 0.45))}px` }"
        />
        <span v-else class="mt-1 h-[2px] w-2 rounded-full bg-transparent" />
      </button>
    </div>
  </nav>
</template>
