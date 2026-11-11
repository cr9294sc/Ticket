<script setup lang="ts">
import { computed } from "vue";
import type { TripEntity } from "../types/travel";

const props = defineProps<{
  trip: TripEntity;
  x: number;
  y: number;
}>();

// 保证悬浮卡片在屏幕内正常展示
const style = computed(() => {
  const offsetX = 16;
  const offsetY = 16;
  const isRight = props.x > window.innerWidth - 300;
  const isBottom = props.y > window.innerHeight - 240;

  const left = isRight ? `${props.x - 300}px` : `${props.x + offsetX}px`;
  const top = isBottom ? `${props.y - 220}px` : `${props.y + offsetY}px`;

  return {
    left,
    top,
  };
});
</script>

<template>
  <v-card
    :style="style"
    elevation="12"
    rounded="xl"
    class="fixed pointer-events-none z-50 pa-3 text-caption select-none"
    style="width: 290px;"
  >
    <!-- Header: 交通类型、班次代码 -->
    <div class="d-flex align-center justify-space-between pb-2 mb-2 border-b">
      <div class="d-flex align-center ga-2">
        <v-avatar
          size="28"
          rounded="lg"
          :color="trip.type === 'FLIGHT' ? 'primary' : 'secondary'"
        >
          <v-icon
            :icon="trip.type === 'FLIGHT' ? 'mdi-airplane' : 'mdi-train'"
            size="16"
            color="white"
          />
        </v-avatar>
        <div>
          <div class="font-mono font-weight-black text-subtitle-2 line-height-1">
            {{ trip.code }}
          </div>
          <div class="text-caption text-medium-emphasis mt-0.5 leading-tight">
            {{
              trip.type === "FLIGHT"
                ? trip.airlineName || "民航飞行"
                : trip.railClass === "CLASSIC"
                ? "普速列车"
                : "高速动车"
            }}
          </div>
        </div>
      </div>

      <v-chip
        size="x-small"
        :color="trip.type === 'FLIGHT' ? 'primary' : 'secondary'"
        variant="tonal"
        class="font-weight-bold"
      >
        {{ trip.type === "FLIGHT" ? "AIR TICKET" : "TRAIN TICKET" }}
      </v-chip>
    </div>

    <!-- 起始点与距离 -->
    <div class="d-flex align-center justify-space-between my-2 px-1">
      <div class="d-flex flex-column">
        <span class="font-mono text-subtitle-1 font-weight-black text-primary">
          {{ trip.type === "FLIGHT" ? trip.originId : trip.originCity }}
        </span>
        <span class="text-caption text-medium-emphasis text-truncate" style="max-width: 90px;">
          {{ trip.originName }}
        </span>
      </div>

      <div class="d-flex flex-column align-center px-1">
        <span class="text-caption font-mono text-medium-emphasis">✈ ━━━</span>
        <span class="font-weight-black font-mono text-caption text-secondary">
          {{ trip.distanceKm.toLocaleString() }} km
        </span>
        <span v-if="trip.durationMin" class="text-caption text-medium-emphasis">
          约 {{ Math.floor(trip.durationMin / 60) }}h{{ trip.durationMin % 60 }}m
        </span>
      </div>

      <div class="d-flex flex-column align-end">
        <span class="font-mono text-subtitle-1 font-weight-black text-primary">
          {{ trip.type === "FLIGHT" ? trip.destId : trip.destCity }}
        </span>
        <span class="text-caption text-medium-emphasis text-truncate" style="max-width: 90px;">
          {{ trip.destName }}
        </span>
      </div>
    </div>

    <!-- 载具型号与席别 -->
    <div class="pt-2 border-t d-flex justify-space-between text-caption text-medium-emphasis">
      <div>
        <span>机型 / 车型：</span>
        <span class="font-weight-bold">
          {{ trip.aircraft || trip.trainModel || "标准客舱" }}
        </span>
      </div>
      <div>
        <span>席位：</span>
        <span class="font-weight-bold">
          {{ [trip.cabin || trip.seatClass, trip.seat].filter(Boolean).join(" ") || "自由席" }}
        </span>
      </div>
    </div>

    <!-- 日期与备注 -->
    <div class="pt-1 mt-1 border-t d-flex align-center justify-space-between text-caption text-medium-emphasis">
      <div class="d-flex align-center ga-1">
        <v-icon icon="mdi-calendar-blank-outline" size="12" />
        <span>{{ trip.date }}</span>
        <span v-if="trip.departTime" class="font-mono ml-1">{{ trip.departTime }}</span>
      </div>
      <span v-if="trip.registration" class="font-mono text-caption px-1 rounded bg-surface-variant">
        {{ trip.registration }}
      </span>
    </div>

    <div v-if="trip.notes" class="text-caption text-medium-emphasis text-truncate mt-1">
      备注: {{ trip.notes }}
    </div>
  </v-card>
</template>
