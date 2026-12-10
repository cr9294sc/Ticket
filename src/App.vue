<script setup lang="ts">
import { onMounted } from "vue";
import { RotateCw, X } from "lucide-vue-next";
import TravelMap from "@/components/TravelMap.vue";
import StatsOverviewCard from "@/components/StatsOverviewCard.vue";
import ControlBar from "@/components/ControlBar.vue";
import TripListCard from "@/components/TripListCard.vue";
import TripDetailCard from "@/components/TripDetailCard.vue";
import YearTimeline from "@/components/YearTimeline.vue";
import { useTravelStore } from "@/stores/useTravelStore";

const store = useTravelStore();

onMounted(() => {
  store.fetchData();
});
</script>

<template>
  <main class="relative w-screen h-[100dvh] overflow-hidden select-none">
    <TravelMap />
    <StatsOverviewCard />
    <ControlBar />
    <TripListCard />
    <TripDetailCard />
    <YearTimeline />

    <!-- Non-blocking loading indicator -->
    <div
      v-if="store.isLoading.value"
      role="status"
      aria-live="polite"
      class="fixed top-[max(4.5rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[500] pointer-events-none"
    >
      <div
        class="rounded-full apple-glass-elevated px-4 py-2 flex items-center gap-2.5 text-xs font-medium text-zinc-950 dark:text-zinc-50"
      >
        <span class="w-3.5 h-3.5 rounded-full border-2 border-[#0066CC] dark:border-[#38BDF8] border-t-transparent animate-spin" />
        <span>加载旅途足迹中…</span>
      </div>
    </div>

    <!-- Error banner with retry & dismiss actions -->
    <div
      v-else-if="store.error.value"
      role="alert"
      class="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-[500] max-w-[calc(100vw-1.5rem)] rounded-2xl bg-[#D70015] text-white px-4 py-2.5 shadow-lg flex items-center gap-3 text-xs font-medium"
    >
      <span class="truncate">{{ store.error.value }}</span>
      <button
        type="button"
        class="apple-press inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/20 hover:bg-white/30 font-semibold shrink-0"
        @click="store.fetchData({ force: true })"
      >
        <RotateCw class="w-3 h-3" :stroke-width="1.75" />
        <span>重试</span>
      </button>
      <button
        type="button"
        aria-label="关闭错误提示"
        class="apple-press p-1 -mr-1 rounded-full hover:bg-white/20 shrink-0"
        @click="store.clearError()"
      >
        <X class="w-3.5 h-3.5" :stroke-width="1.75" />
      </button>
    </div>
  </main>
</template>
