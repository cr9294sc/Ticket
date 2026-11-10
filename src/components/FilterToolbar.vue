<script setup lang="ts">
import { ref } from "vue";
import { useTripStore } from "../stores/useTripStore";
import { useUiStore } from "../stores/useUiStore";

const emit = defineEmits<{
  (e: "open-import"): void;
}>();

const tripStore = useTripStore();
const ui = useUiStore();
const showAdvancedMenu = ref(false);

const resetFilters = () => {
  tripStore.selectedType.value = "ALL";
  tripStore.selectedYear.value = "ALL";
  tripStore.startDate.value = "";
  tripStore.endDate.value = "";
  tripStore.vehicleFilter.value = "ALL";
  tripStore.scopeFilter.value = "ALL";
};

const hasActiveAdvanced = () => {
  return (
    tripStore.startDate.value !== "" ||
    tripStore.endDate.value !== "" ||
    tripStore.vehicleFilter.value !== "ALL" ||
    tripStore.scopeFilter.value !== "ALL"
  );
};
</script>

<template>
  <div class="d-flex flex-column align-end ga-2 select-none">
    <v-card elevation="4" rounded="xl" class="pa-1 d-flex align-center ga-1">
      <!-- 记旅程 快捷入口 -->
      <v-btn
        color="primary"
        variant="flat"
        size="small"
        prepend-icon="mdi-plus"
        rounded="lg"
        @click="ui.openEntry()"
      >
        记旅程
      </v-btn>

      <v-divider vertical class="mx-1" />

      <!-- 类型切换按钮组 -->
      <v-btn-toggle
        v-model="tripStore.selectedType.value"
        mandatory
        density="compact"
        rounded="lg"
        variant="tonal"
        color="primary"
      >
        <v-btn value="ALL" size="small">
          <v-icon start icon="mdi-layers-outline" />全部
        </v-btn>
        <v-btn value="FLIGHT" size="small">
          <v-icon start icon="mdi-airplane" color="amber-darken-2" />航班
        </v-btn>
        <v-btn value="HSR" size="small">
          <v-icon start icon="mdi-train" color="deep-orange" />铁路
        </v-btn>
      </v-btn-toggle>

      <v-divider vertical class="mx-1" />

      <!-- 高级筛选菜单 -->
      <v-menu
        v-model="showAdvancedMenu"
        :close-on-content-click="false"
        location="bottom end"
      >
        <template #activator="{ props }">
          <v-btn
            v-bind="props"
            size="small"
            variant="text"
            :color="hasActiveAdvanced() ? 'primary' : undefined"
            prepend-icon="mdi-tune"
            rounded="lg"
          >
            筛选
          </v-btn>
        </template>

        <v-card elevation="8" rounded="xl" width="300" class="pa-3 mt-1">
          <div class="d-flex align-center justify-space-between mb-2">
            <span class="text-subtitle-2 font-weight-bold">高级条件过滤</span>
            <v-btn
              v-if="hasActiveAdvanced()"
              size="x-small"
              variant="text"
              color="primary"
              prepend-icon="mdi-restore"
              @click="resetFilters"
            >
              重置
            </v-btn>
          </div>

          <div class="mb-3">
            <div class="text-caption text-medium-emphasis mb-1">航线范围</div>
            <v-btn-toggle
              v-model="tripStore.scopeFilter.value"
              density="compact"
              divided
              variant="outlined"
              color="primary"
              class="w-100"
            >
              <v-btn value="ALL" size="x-small" class="flex-grow-1">不限</v-btn>
              <v-btn value="DOMESTIC" size="x-small" class="flex-grow-1">国内</v-btn>
              <v-btn value="INTL" size="x-small" class="flex-grow-1">跨国</v-btn>
            </v-btn-toggle>
          </div>

          <div class="mb-3">
            <div class="text-caption text-medium-emphasis mb-1">载具属性</div>
            <v-btn-toggle
              v-model="tripStore.vehicleFilter.value"
              density="compact"
              divided
              variant="outlined"
              color="primary"
              class="w-100"
            >
              <v-btn value="ALL" size="x-small" class="flex-grow-1">不限</v-btn>
              <v-btn value="WIDE" size="x-small" class="flex-grow-1">宽体机</v-btn>
              <v-btn value="HSR_CR" size="x-small" class="flex-grow-1">高铁动车</v-btn>
            </v-btn-toggle>
          </div>

          <div>
            <div class="text-caption text-medium-emphasis mb-1">自定义日期区间</div>
            <div class="d-flex ga-1">
              <v-text-field
                v-model="tripStore.startDate.value"
                type="date"
                density="compact"
                hide-details
                variant="outlined"
              />
              <v-text-field
                v-model="tripStore.endDate.value"
                type="date"
                density="compact"
                hide-details
                variant="outlined"
              />
            </div>
          </div>
        </v-card>
      </v-menu>

      <!-- 批量导入与同步 -->
      <v-btn
        size="small"
        variant="text"
        prepend-icon="mdi-database-import"
        rounded="lg"
        @click="emit('open-import')"
        title="批量数据导入与云同步"
      >
        导入
      </v-btn>

      <!-- 行程管理列表抽屉切换 -->
      <v-btn
        size="small"
        variant="text"
        prepend-icon="mdi-format-list-bulleted"
        rounded="lg"
        @click="ui.listOpen.value = !ui.listOpen.value"
        title="行程管理列表"
      >
        列表
      </v-btn>
    </v-card>
  </div>
</template>
