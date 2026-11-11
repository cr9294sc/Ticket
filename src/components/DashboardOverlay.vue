<script setup lang="ts">
import { ref, computed } from "vue";
import { useTripStore } from "../stores/useTripStore";

const tripStore = useTripStore();
const isExpanded = ref<boolean>(true);
const activeTab = ref<"PREF" | "STATIONS" | "AIRLINES" | "TRAINS">("PREF");
const kmUnit = ref<"KM" | "MILE">("KM");

const stats = computed(() => tripStore.activeStats.value);

const displayDist = (km: number) => {
  if (kmUnit.value === "MILE") {
    return Math.round(km * 0.621371).toLocaleString();
  }
  return km.toLocaleString();
};

const unitLabel = computed(() => (kmUnit.value === "KM" ? "km" : "mi"));
</script>

<template>
  <div
    class="fixed top-4 left-4 z-20 select-none font-sans"
    style="width: 380px; max-width: calc(100vw - 2rem); max-height: calc(100vh - 2rem); display: flex; flex-direction: column;"
  >
    <v-card elevation="6" rounded="xl" class="d-flex flex-column overflow-hidden">
      <!-- 头部：标题与折叠开关 -->
      <div class="pa-3 d-flex align-center justify-space-between border-b">
        <div class="d-flex align-center ga-2.5">
          <v-avatar color="primary" size="36" rounded="lg">
            <v-icon icon="mdi-compass-outline" size="22" color="white" />
          </v-avatar>
          <div>
            <div class="text-subtitle-2 font-weight-bold line-height-1">
              个人态势仪表板
            </div>
            <div class="text-caption text-medium-emphasis">
              Travel Telemetry & Analytics
            </div>
          </div>
        </div>

        <div class="d-flex align-center ga-1">
          <v-btn
            size="x-small"
            variant="outlined"
            rounded="md"
            class="font-mono font-weight-bold px-2"
            @click="kmUnit = kmUnit === 'KM' ? 'MILE' : 'KM'"
          >
            {{ kmUnit }}
          </v-btn>
          <v-btn
            :icon="isExpanded ? 'mdi-chevron-up' : 'mdi-chevron-down'"
            size="x-small"
            variant="text"
            @click="isExpanded = !isExpanded"
          />
        </div>
      </div>

      <!-- 折叠主体 -->
      <v-expand-transition>
        <div v-show="isExpanded" class="pa-3 overflow-y-auto" style="max-height: calc(100vh - 8rem);">
          <!-- 累计总出行里程看板 -->
          <v-card variant="tonal" color="primary" rounded="lg" class="pa-3 mb-3">
            <div class="d-flex justify-space-between align-baseline mb-1">
              <div>
                <span class="text-caption text-medium-emphasis d-block">累计总出行里程</span>
                <div class="d-flex align-baseline ga-1">
                  <span class="text-h5 font-weight-black font-mono">
                    {{ displayDist(stats.totalKm) }}
                  </span>
                  <span class="text-caption text-medium-emphasis">{{ unitLabel }}</span>
                </div>
              </div>

              <div class="text-right">
                <div class="d-flex align-center justify-end text-caption font-weight-bold text-primary ga-1">
                  <v-icon icon="mdi-earth" size="14" />
                  <span>赤道 {{ stats.earthLaps }} 圈</span>
                </div>
                <span class="text-caption text-medium-emphasis d-block">
                  地月距离 {{ stats.moonPercent }}% · {{ stats.totalCount }} 次在途
                </span>
              </div>
            </div>
          </v-card>

          <!-- 时间资产与点亮版图 -->
          <div class="d-flex ga-2 mb-3">
            <v-card variant="outlined" rounded="lg" class="pa-2.5 flex-1-1 min-w-0">
              <div class="text-caption text-medium-emphasis mb-1 d-flex align-center ga-1">
                <v-icon icon="mdi-clock-outline" size="14" color="amber-darken-2" />
                <span class="truncate">在途时间资产</span>
              </div>
              <div>
                <span class="text-subtitle-1 font-weight-black font-mono">{{ stats.durationDays }}</span>
                <span class="text-caption text-medium-emphasis ml-1">天</span>
                <span class="text-caption text-medium-emphasis d-block mt-0.5">共 {{ stats.totalDurationHours }} 小时</span>
              </div>
            </v-card>

            <v-card variant="outlined" rounded="lg" class="pa-2.5 flex-1-1 min-w-0">
              <div class="text-caption text-medium-emphasis mb-1 d-flex align-center ga-1">
                <v-icon icon="mdi-map-marker-outline" size="14" color="emerald" />
                <span class="truncate">地理点亮版图</span>
              </div>
              <div>
                <span class="text-subtitle-1 font-weight-black font-mono">{{ stats.visitedCitiesCount }}</span>
                <span class="text-caption text-medium-emphasis ml-0.5">城</span>
                <span class="text-subtitle-1 font-weight-black font-mono text-primary ml-1.5">{{ stats.visitedCountriesCount }}</span>
                <span class="text-caption text-medium-emphasis ml-0.5">国</span>
                <span class="text-caption text-medium-emphasis d-block mt-0.5">已到访联通城市群</span>
              </div>
            </v-card>
          </div>

          <!-- 交通比例 (Flight vs HSR) -->
          <div class="d-flex ga-2 mb-2">
            <v-card variant="tonal" color="info" rounded="lg" class="pa-2.5 flex-1-1 min-w-0">
              <div class="d-flex justify-space-between align-center mb-1">
                <span class="text-caption font-weight-bold d-flex align-center ga-1 truncate">
                  <v-icon icon="mdi-airplane" size="14" /> 航班记录
                </span>
                <span class="text-caption font-weight-black ml-1">{{ stats.kmFlightPct }}%</span>
              </div>
              <div class="text-body-2 font-weight-black font-mono truncate">
                {{ displayDist(stats.flightKm) }} {{ unitLabel }}
              </div>
              <div class="text-caption text-medium-emphasis">{{ stats.flightCount }} 架次</div>
            </v-card>

            <v-card variant="tonal" color="warning" rounded="lg" class="pa-2.5 flex-1-1 min-w-0">
              <div class="d-flex justify-space-between align-center mb-1">
                <span class="text-caption font-weight-bold d-flex align-center ga-1 truncate">
                  <v-icon icon="mdi-train" size="14" /> 铁路记录
                </span>
                <span class="text-caption font-weight-black ml-1">{{ stats.kmHsrPct }}%</span>
              </div>
              <div class="text-body-2 font-weight-black font-mono truncate">
                {{ displayDist(stats.hsrKm) }} {{ unitLabel }}
              </div>
              <div class="text-caption text-medium-emphasis">{{ stats.hsrCount }} 车次</div>
            </v-card>
          </div>

          <!-- 比例进度条 -->
          <div class="mb-3">
            <v-progress-linear
              :model-value="stats.kmFlightPct"
              color="info"
              bg-color="warning"
              bg-opacity="0.8"
              height="6"
              rounded
            />
            <div class="d-flex justify-space-between text-caption text-medium-emphasis px-1 mt-1">
              <span>民航 {{ stats.kmFlightPct }}%</span>
              <span>铁路 {{ stats.kmHsrPct }}%</span>
            </div>
          </div>

          <!-- 选项卡与偏好画像分析 -->
          <v-divider class="my-2" />

          <v-btn-toggle
            v-model="activeTab"
            mandatory
            density="compact"
            variant="tonal"
            color="primary"
            class="w-100 mb-2.5"
            divided
          >
            <v-btn value="PREF" size="x-small" class="flex-grow-1">偏好画像</v-btn>
            <v-btn value="STATIONS" size="x-small" class="flex-grow-1">高频枢纽</v-btn>
            <v-btn value="AIRLINES" size="x-small" class="flex-grow-1">常坐航司</v-btn>
            <v-btn value="TRAINS" size="x-small" class="flex-grow-1">常坐车次</v-btn>
          </v-btn-toggle>

          <!-- 1. 偏好画像 -->
          <div v-if="activeTab === 'PREF'" class="d-flex flex-column ga-2">
            <!-- 宽体 vs 窄体 -->
            <v-card variant="outlined" rounded="lg" class="pa-2">
              <div class="d-flex justify-space-between text-caption font-weight-bold mb-1">
                <span>机型结构 (宽体 vs 窄体)</span>
                <span class="font-mono text-primary">{{ stats.widePct }}% : {{ stats.narrowPct }}%</span>
              </div>
              <v-progress-linear
                :model-value="stats.widePct"
                color="primary"
                bg-color="grey"
                bg-opacity="0.4"
                height="5"
                rounded
                class="mb-1"
              />
              <div class="d-flex justify-space-between text-caption text-medium-emphasis">
                <span>宽体客机 {{ stats.wideCount }} 次</span>
                <span>窄体客机 {{ stats.narrowCount }} 次</span>
              </div>
            </v-card>

            <!-- 铁路谱系 -->
            <v-card variant="outlined" rounded="lg" class="pa-2">
              <div class="text-caption font-weight-bold mb-1.5">动车组谱系打卡</div>
              <div class="d-flex ga-1 text-center">
                <v-card variant="tonal" color="success" rounded="md" class="pa-1 flex-1-1 min-w-0">
                  <div class="text-caption font-weight-bold truncate">复兴号</div>
                  <div class="text-caption font-mono truncate">{{ stats.fuxingCount }} 次</div>
                </v-card>
                <v-card variant="tonal" color="info" rounded="md" class="pa-1 flex-1-1 min-w-0">
                  <div class="text-caption font-weight-bold truncate">和谐号</div>
                  <div class="text-caption font-mono truncate">{{ stats.hexieCount }} 次</div>
                </v-card>
                <v-card variant="tonal" color="warning" rounded="md" class="pa-1 flex-1-1 min-w-0">
                  <div class="text-caption font-weight-bold truncate">常态普速</div>
                  <div class="text-caption font-mono truncate">{{ stats.classicCount }} 次</div>
                </v-card>
              </div>
            </v-card>

            <!-- 时段与通勤 -->
            <div class="d-flex ga-1.5">
              <v-card variant="outlined" rounded="lg" class="pa-1.5 flex-1-1 min-w-0 d-flex justify-space-between align-center">
                <div class="min-w-0 mr-1">
                  <div class="text-caption font-weight-bold d-flex align-center ga-1 truncate">
                    <v-icon icon="mdi-white-balance-sunny" size="12" color="amber" />
                    <span class="truncate">日间/夜航</span>
                  </div>
                  <div class="text-caption text-medium-emphasis truncate">夜航: {{ stats.redEyeCount }} 次</div>
                </div>
                <div class="text-caption font-weight-black font-mono shrink-0">
                  {{ stats.daytimeCount }}:{{ stats.redEyeCount }}
                </div>
              </v-card>

              <v-card variant="outlined" rounded="lg" class="pa-1.5 flex-1-1 min-w-0 d-flex justify-space-between align-center">
                <div class="min-w-0 mr-1">
                  <div class="text-caption font-weight-bold d-flex align-center ga-1 truncate">
                    <v-icon icon="mdi-briefcase-outline" size="12" color="primary" />
                    <span class="truncate">工作日/周末</span>
                  </div>
                  <div class="text-caption text-medium-emphasis truncate">通勤: {{ stats.weekdayCount }} 次</div>
                </div>
                <div class="text-caption font-weight-black font-mono shrink-0">
                  {{ stats.weekdayCount }}:{{ stats.weekendCount }}
                </div>
              </v-card>
            </div>
          </div>

          <!-- 2. 高频枢纽 -->
          <div v-else-if="activeTab === 'STATIONS'" class="d-flex flex-column ga-1">
            <v-card
              v-for="(st, i) in stats.topStations"
              :key="st.name"
              variant="flat"
              rounded="md"
              class="pa-1.5 px-2.5 d-flex justify-space-between align-center"
            >
              <div class="d-flex align-center ga-2">
                <span class="text-caption font-weight-bold text-medium-emphasis" style="width: 16px;">
                  {{ i + 1 }}
                </span>
                <span class="text-caption font-weight-bold text-truncate" style="max-width: 180px;">
                  {{ st.name }}
                </span>
              </div>
              <span class="text-caption font-mono font-weight-bold text-primary">
                {{ st.count }} 次
              </span>
            </v-card>
            <div v-if="stats.topStations.length === 0" class="text-center py-3 text-caption text-medium-emphasis">
              暂无匹配打卡站点
            </div>
          </div>

          <!-- 3. 常坐航司 -->
          <div v-else-if="activeTab === 'AIRLINES'" class="d-flex flex-column ga-1">
            <v-card
              v-for="(air, i) in stats.topAirlines"
              :key="air.name"
              variant="flat"
              rounded="md"
              class="pa-1.5 px-2.5 d-flex justify-space-between align-center"
            >
              <div class="d-flex align-center ga-2">
                <span class="text-caption font-weight-bold text-medium-emphasis" style="width: 16px;">
                  {{ i + 1 }}
                </span>
                <span class="text-caption font-weight-bold text-truncate" style="max-width: 180px;">
                  {{ air.name }}
                </span>
              </div>
              <span class="text-caption font-mono font-weight-bold text-primary">
                {{ air.count }} 次
              </span>
            </v-card>
            <div v-if="stats.topAirlines.length === 0" class="text-center py-3 text-caption text-medium-emphasis">
              暂无航司数据
            </div>
          </div>

          <!-- 4. 常坐车次 -->
          <div v-else-if="activeTab === 'TRAINS'" class="d-flex flex-column ga-1">
            <v-card
              v-for="(tr, i) in stats.topTrains"
              :key="tr.code"
              variant="flat"
              rounded="md"
              class="pa-1.5 px-2.5 d-flex justify-space-between align-center"
            >
              <div class="d-flex align-center ga-2">
                <span class="text-caption font-weight-bold text-medium-emphasis" style="width: 16px;">
                  {{ i + 1 }}
                </span>
                <span class="text-caption font-mono font-weight-bold text-truncate" style="max-width: 180px;">
                  {{ tr.code }}
                </span>
              </div>
              <span class="text-caption font-mono font-weight-bold text-secondary">
                {{ tr.count }} 次
              </span>
            </v-card>
            <div v-if="stats.topTrains.length === 0" class="text-center py-3 text-caption text-medium-emphasis">
              暂无车次数据
            </div>
          </div>
        </div>
      </v-expand-transition>
    </v-card>
  </div>
</template>
