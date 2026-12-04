<script setup lang="ts">
import { onMounted } from "vue";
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

    <!-- Loading overlay -->
    <div
      v-if="store.isLoading.value"
      class="fixed inset-0 z-[500] bg-black/25 backdrop-blur-sm flex items-center justify-center"
    >
      <div
        class="rounded-2xl apple-glass-elevated px-5 py-3.5 flex items-center gap-3 text-sm font-medium text-zinc-950 dark:text-zinc-50"
      >
        <span class="w-4 h-4 rounded-full border-2 border-[#007AFF] dark:border-[#38BDF8] border-t-transparent animate-spin" />
        <span>加载旅途足迹中...</span>
      </div>
    </div>

    <!-- Error banner -->
    <div
      v-else-if="store.error.value"
      class="fixed bottom-6 left-1/2 -translate-x-1/2 z-[500] rounded-2xl bg-[#FF3B30] text-white px-4 py-2.5 shadow-lg text-xs font-medium"
    >
      {{ store.error.value }}
    </div>
  </main>
</template>
