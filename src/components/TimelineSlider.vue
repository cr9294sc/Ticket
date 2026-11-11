<script setup lang="ts">
import { computed, ref, onUnmounted } from "vue";
import { useTripStore } from "../stores/useTripStore";

const tripStore = useTripStore();

const yearOptions = computed<(number | "ALL")[]>(() => {
  const years = tripStore.metadata.value.years || [];
  return ["ALL", ...years];
});

const sliderIndex = computed<number>({
  get() {
    const idx = yearOptions.value.indexOf(tripStore.selectedYear.value);
    return idx >= 0 ? idx : 0;
  },
  set(val: number) {
    if (val >= 0 && val < yearOptions.value.length) {
      tripStore.selectedYear.value = yearOptions.value[val];
    }
  },
});

const isPlaying = ref(false);
const playbackSpeed = ref<1 | 2 | 5>(1);
let timerId: any = null;

const speeds: (1 | 2 | 5)[] = [1, 2, 5];

const isTickVisible = (idx: number) => {
  const total = yearOptions.value.length;
  if (total <= 8) return true;
  if (idx === 0 || idx === 1 || idx === total - 1) return true;
  if (idx === sliderIndex.value) return true;
  const step = total > 14 ? 3 : 2;
  return idx % step === 0;
};

const toggleSpeed = () => {
  const nextIdx = (speeds.indexOf(playbackSpeed.value) + 1) % speeds.length;
  playbackSpeed.value = speeds[nextIdx];
  if (isPlaying.value) {
    stopPlayback();
    startPlayback();
  }
};

const startPlayback = () => {
  isPlaying.value = true;
  const yearsOnly = yearOptions.value.filter(
    (y): y is number => typeof y === "number",
  );
  if (!yearsOnly.length) return;

  if (
    tripStore.selectedYear.value === "ALL" ||
    tripStore.selectedYear.value === yearsOnly[yearsOnly.length - 1]
  ) {
    tripStore.selectedYear.value = yearsOnly[0];
  }

  const intervalMs = Math.round(2000 / playbackSpeed.value);
  timerId = setInterval(() => {
    const curYear = tripStore.selectedYear.value;
    const curIdx = yearsOnly.indexOf(curYear as number);
    if (curIdx < yearsOnly.length - 1) {
      tripStore.selectedYear.value = yearsOnly[curIdx + 1];
    } else {
      tripStore.selectedYear.value = "ALL";
      stopPlayback();
    }
  }, intervalMs);
};

const stopPlayback = () => {
  isPlaying.value = false;
  if (timerId) {
    clearInterval(timerId);
    timerId = null;
  }
};

const togglePlayback = () => {
  if (isPlaying.value) {
    stopPlayback();
  } else {
    startPlayback();
  }
};

onUnmounted(() => {
  stopPlayback();
});
</script>

<template>
  <div
    class="fixed bottom-6 left-1/2 -translate-x-1/2 z-20 select-none"
    style="width: 480px; max-width: calc(100vw - 2rem);"
  >
    <v-card elevation="6" rounded="xl" class="pa-3">
      <!-- 演播控制顶栏 -->
      <div class="d-flex align-center justify-space-between mb-1">
        <div class="d-flex align-center ga-2">
          <v-icon icon="mdi-history" color="primary" size="18" />
          <span class="text-caption font-weight-bold">时空演播回放</span>

          <!-- 播放与倍速 -->
          <v-btn
            :icon="isPlaying ? 'mdi-pause' : 'mdi-play'"
            size="x-small"
            color="primary"
            variant="tonal"
            @click="togglePlayback"
            :title="isPlaying ? '暂停回放' : '开始逐年演播'"
          />
          <v-btn
            size="x-small"
            variant="outlined"
            class="font-mono px-1 font-weight-bold"
            @click="toggleSpeed"
            title="切换倍速"
          >
            {{ playbackSpeed }}x
          </v-btn>
        </div>

        <div class="d-flex align-center ga-1">
          <v-chip size="x-small" color="primary" variant="flat" class="font-weight-bold">
            {{
              tripStore.selectedYear.value === "ALL"
                ? "全部历史时期"
                : `${tripStore.selectedYear.value} 年`
            }}
          </v-chip>
          <span class="text-caption text-medium-emphasis">
            {{ tripStore.filteredTrips.value.length }} 条
          </span>
        </div>
      </div>

      <!-- 时间轴滑块 -->
      <div class="px-2 pt-1">
        <v-slider
          v-model="sliderIndex"
          :min="0"
          :max="Math.max(0, yearOptions.length - 1)"
          :step="1"
          color="primary"
          thumb-label
          density="compact"
          hide-details
        >
          <template #thumb-label="{ modelValue }">
            {{ yearOptions[modelValue] === "ALL" ? "全部" : yearOptions[modelValue] }}
          </template>
        </v-slider>

        <!-- 年份快速打点 -->
        <div class="d-flex justify-space-between align-center px-1 text-[11px] font-mono text-medium-emphasis mt-1.5 select-none">
          <span
            v-for="(item, idx) in yearOptions"
            :key="item"
            class="cursor-pointer transition-colors text-center px-0.5 leading-none"
            :class="{ 'text-primary font-weight-bold scale-110': sliderIndex === idx }"
            @click="sliderIndex = idx"
            :title="item === 'ALL' ? '全部年份' : `${item} 年`"
          >
            {{ isTickVisible(idx) ? (item === "ALL" ? "全部" : item) : "·" }}
          </span>
        </div>
      </div>
    </v-card>
  </div>
</template>
