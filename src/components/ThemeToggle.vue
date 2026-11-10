<script setup lang="ts">
import { useThemeStore } from "../stores/useThemeStore";

const themeStore = useThemeStore();
</script>

<template>
  <v-btn
    :icon="themeStore.isDark.value ? 'mdi-weather-sunny' : 'mdi-weather-night'"
    :color="themeStore.isDark.value ? 'amber' : undefined"
    elevation="4"
    :title="themeStore.isDark.value ? '切换至明亮模式' : '切换至暗色模式'"
    @click="themeStore.toggleTheme"
  />
</template>
