<script setup lang="ts">
import { onMounted } from "vue";
import TravelMap from "@/components/TravelMap.vue";
import StatsCard from "@/components/StatsCard.vue";
import ControlBar from "@/components/ControlBar.vue";
import TripDrawer from "@/components/TripDrawer.vue";
import TripDetailCard from "@/components/TripDetailCard.vue";
import { useTravelStore } from "@/stores/useTravelStore";

const store = useTravelStore();

onMounted(() => {
  store.fetchData();
});
</script>

<template>
  <main class="relative w-screen h-[100dvh] overflow-hidden select-none">
    <TravelMap />
    <StatsCard />
    <ControlBar />
    <TripDrawer />
    <TripDetailCard />

    <!-- Loading overlay -->
    <div
      v-if="store.isLoading.value"
      class="fixed inset-0 z-[500] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center"
    >
      <div
        class="rounded-2xl bg-white/95 dark:bg-slate-900/95 px-6 py-4 shadow-2xl border border-slate-200 dark:border-slate-700 flex items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100"
      >
        <span class="w-4 h-4 rounded-full border-2 border-sky-500 border-t-transparent animate-spin" />
        <span>加载旅行足迹中...</span>
      </div>
    </div>

    <!-- Error banner -->
    <div
      v-else-if="store.error.value"
      class="fixed bottom-6 left-1/2 -translate-x-1/2 z-[500] rounded-xl bg-rose-600 text-white px-4 py-2.5 shadow-lg text-xs font-medium"
    >
      {{ store.error.value }}
    </div>
  </main>
</template>
