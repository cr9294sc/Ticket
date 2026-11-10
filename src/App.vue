<script setup lang="ts">
import { ref } from "vue";
import MapCanvas from "./components/MapCanvas.vue";
import DashboardOverlay from "./components/DashboardOverlay.vue";
import FilterToolbar from "./components/FilterToolbar.vue";
import TimelineSlider from "./components/TimelineSlider.vue";
import DataImportModal from "./components/DataImportModal.vue";
import TripEntryModal from "./components/TripEntryModal.vue";
import TripListDrawer from "./components/TripListDrawer.vue";
import ThemeToggle from "./components/ThemeToggle.vue";
import { useTripStore } from "./stores/useTripStore";

const tripStore = useTripStore();
const isImportModalOpen = ref(false);
</script>

<template>
  <v-app>
    <v-main class="relative w-screen h-screen overflow-hidden p-0 m-0">
      <!-- Interactive MapLibre GL Layer -->
      <MapCanvas />

      <!-- Top Left Dashboard -->
      <DashboardOverlay />

      <!-- Top Right Controls: Filter Toolbar & Theme Toggle -->
      <div class="fixed top-4 right-4 z-20 flex items-center gap-2">
        <FilterToolbar @open-import="isImportModalOpen = true" />
        <ThemeToggle />
      </div>

      <!-- Bottom Center Draggable Timeline Slider -->
      <TimelineSlider />

      <!-- Trip Entry & Edit Modal -->
      <TripEntryModal />

      <!-- Trip List & Management Drawer -->
      <TripListDrawer />

      <!-- Data Import & Management Modal -->
      <DataImportModal
        :isOpen="isImportModalOpen"
        @close="isImportModalOpen = false"
      />

      <!-- Loading Overlay -->
      <v-overlay
        :model-value="tripStore.isLoading.value"
        class="align-center justify-center"
        persistent
      >
        <div class="d-flex flex-column align-center gap-3 text-white">
          <v-progress-circular color="primary" indeterminate size="60" />
          <div class="text-subtitle-1 font-weight-bold">加载个人旅行足迹中...</div>
        </div>
      </v-overlay>
    </v-main>
  </v-app>
</template>

<style>
html, body, #app {
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  overflow: hidden;
}
</style>
