<script setup lang="ts">
import { ref, computed } from "vue";
import { useTripStore } from "../stores/useTripStore";
import { useUiStore } from "../stores/useUiStore";
import { tripsToCsv, tripsToJson, download, parseImport, materialize } from "../core/io";
import type { TripEntity } from "../types/travel";

const store = useTripStore();
const ui = useUiStore();
const query = ref("");
const message = ref("");
const fileRef = ref<HTMLInputElement | null>(null);

const haystack = (t: TripEntity) =>
  [
    t.date,
    t.code,
    t.originId,
    t.originName,
    t.originCity,
    t.destId,
    t.destName,
    t.destCity,
    t.airlineName,
    t.aircraft,
    t.registration,
    t.cabin,
    t.seat,
    t.trainModel,
    t.seatClass,
    t.notes,
    t.type === "FLIGHT" ? "航班 飞机" : "高铁 铁路 火车",
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

const list = computed(() => {
  const kw = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const all = [...store.allTrips.value].reverse();
  return kw.length ? all.filter((t) => kw.every((k) => haystack(t).includes(k))) : all;
});

const remove = async (t: TripEntity) => {
  if (confirm(`删除 ${t.date} ${t.code} (${t.originCity} → ${t.destCity})?`)) {
    await store.deleteTrip(t.id);
  }
};

const exportCsv = () =>
  download(
    `travel-trips-${new Date().toISOString().slice(0, 10)}.csv`,
    tripsToCsv(store.allTrips.value),
    "text/csv;charset=utf-8",
  );

const exportJson = () =>
  download(
    `travel-trips-${new Date().toISOString().slice(0, 10)}.json`,
    tripsToJson(store.allTrips.value),
    "application/json",
  );

const onFile = async (e: Event) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (!f) return;
  const text = await f.text();
  const { trips, errors, skipped } = materialize(
    parseImport(text, f.name),
    store.allTrips.value,
  );
  if (trips.length) await store.importTrips(trips);
  message.value =
    `导入 ${trips.length} 条，跳过重复 ${skipped} 条` +
    (errors.length ? `，失败 ${errors.length} 条: ${errors.slice(0, 3).join(";")}` : "");
  (e.target as HTMLInputElement).value = "";
};

const reset = async () => {
  if (confirm("清除所有浏览器本地改动(新增/修改/删除)，恢复到 CSV 原始基线?")) {
    await store.resetLocal();
    message.value = "已成功恢复到 CSV 基线";
  }
};
</script>

<template>
  <v-navigation-drawer
    v-model="ui.listOpen.value"
    location="right"
    temporary
    width="420"
    elevation="16"
  >
    <div class="d-flex flex-column h-100">
      <!-- 抽屉头部 -->
      <div class="pa-4 border-b d-flex justify-space-between align-center">
        <div>
          <div class="text-subtitle-1 font-weight-bold">出行记录管理</div>
          <div class="text-caption text-medium-emphasis">
            显示 {{ list.length }} 条 / 共 {{ store.allTrips.value.length }} 条
          </div>
        </div>
        <v-btn
          icon="mdi-close"
          size="small"
          variant="text"
          @click="ui.listOpen.value = false"
        />
      </div>

      <!-- 搜索框 -->
      <div class="pa-3 border-b">
        <v-text-field
          v-model="query"
          placeholder="搜索航班号、城市、机型、备注…"
          prepend-inner-icon="mdi-magnify"
          density="compact"
          variant="outlined"
          hide-details
          clearable
        />
      </div>

      <!-- 行程列表区 -->
      <div class="flex-grow-1 overflow-y-auto pa-3 d-flex flex-column ga-2">
        <v-card
          v-for="t in list"
          :key="t.id"
          elevation="1"
          variant="outlined"
          rounded="lg"
          class="pa-3 cursor-pointer hover:border-primary transition-all"
          @click="ui.focusTripId.value = t.id"
        >
          <div class="d-flex justify-space-between align-center text-caption text-medium-emphasis mb-1">
            <span class="d-flex align-center ga-1 font-weight-bold">
              <v-icon
                :icon="t.type === 'FLIGHT' ? 'mdi-airplane' : 'mdi-train'"
                size="14"
                :color="t.type === 'FLIGHT' ? 'amber-darken-2' : 'deep-orange'"
              />
              {{ t.date }}
            </span>
            <span class="font-mono">{{ t.distanceKm.toLocaleString() }} km</span>
          </div>

          <div class="text-subtitle-2 font-weight-bold mb-1">
            {{ t.code }} · {{ t.originCity }} → {{ t.destCity }}
          </div>

          <div class="text-caption text-medium-emphasis text-truncate mb-2">
            {{
              [
                t.airlineName,
                t.aircraft,
                t.registration,
                t.cabin,
                t.seat,
                t.trainModel,
                t.seatClass,
                t.notes,
              ]
                .filter(Boolean)
                .join(" · ") || "无额外备注"
            }}
          </div>

          <div class="d-flex justify-end ga-1">
            <v-btn
              size="x-small"
              variant="tonal"
              prepend-icon="mdi-pencil"
              @click.stop="ui.openEntry({}, t.id)"
            >
              编辑
            </v-btn>
            <v-btn
              size="x-small"
              variant="tonal"
              color="error"
              prepend-icon="mdi-delete-outline"
              @click.stop="remove(t)"
            >
              删除
            </v-btn>
          </div>
        </v-card>

        <div v-if="!list.length" class="text-center py-10 text-medium-emphasis text-caption">
          没有匹配的行程记录
        </div>
      </div>

      <!-- 抽屉底部工具栏 -->
      <div class="pa-3 border-t">
        <div v-if="message" class="text-caption text-primary mb-2">
          {{ message }}
        </div>
        <div class="d-flex flex-wrap ga-1.5 align-center">
          <v-btn size="x-small" variant="outlined" prepend-icon="mdi-download" @click="exportCsv">
            CSV
          </v-btn>
          <v-btn size="x-small" variant="outlined" prepend-icon="mdi-download" @click="exportJson">
            JSON
          </v-btn>
          <v-btn size="x-small" variant="outlined" prepend-icon="mdi-upload" @click="fileRef?.click()">
            导入文件
          </v-btn>
          <v-spacer />
          <v-btn size="x-small" variant="text" color="error" prepend-icon="mdi-restore" @click="reset">
            恢复基线
          </v-btn>
        </div>
        <input ref="fileRef" type="file" accept=".csv,.json" class="d-none" @change="onFile" />
      </div>
    </div>
  </v-navigation-drawer>
</template>
