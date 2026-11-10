<script setup lang="ts">
import { ref, onMounted } from "vue";
import { useTripStore } from "../stores/useTripStore";

const props = defineProps<{
  isOpen: boolean;
}>();

const emit = defineEmits<{
  (e: "close"): void;
}>();

const tripStore = useTripStore();

const isDev = ref(false);
const activeTab = ref<"QUICK_ADD" | "CSV_EDIT" | "GIT_PUSH">("QUICK_ADD");

const csvContent = ref("");
const isLoadingCsv = ref(false);
const isSaving = ref(false);
const statusMessage = ref<{ type: "success" | "error"; text: string } | null>(
  null,
);

const newTrip = ref({
  date: new Date().toISOString().split("T")[0],
  type: "flight",
  code: "",
  from: "",
  to: "",
  notes: "",
});

const commitMessage = ref("Update travel records");
const isPushing = ref(false);
const pushLogs = ref("");

onMounted(async () => {
  await checkDevStatus();
  if (isDev.value) {
    await loadCsvData();
  }
});

const checkDevStatus = async () => {
  try {
    const res = await fetch("./api/dev-status");
    if (res.ok) {
      const data = await res.json();
      isDev.value = !!data.isDev;
    } else {
      isDev.value = false;
    }
  } catch {
    isDev.value = false;
  }
};

const loadCsvData = async () => {
  isLoadingCsv.value = true;
  try {
    const res = await fetch("./api/load-csv");
    if (res.ok) {
      const data = await res.json();
      csvContent.value = data.content || "";
    }
  } catch (err: any) {
    statusMessage.value = {
      type: "error",
      text: "加载 CSV 失败: " + err.message,
    };
  } finally {
    isLoadingCsv.value = false;
  }
};

const saveCsvData = async (customContent?: string) => {
  const contentToSave = customContent ?? csvContent.value;
  isSaving.value = true;
  statusMessage.value = null;

  try {
    const res = await fetch("./api/save-csv", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: contentToSave }),
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || "保存失败");
    }

    csvContent.value = contentToSave;
    statusMessage.value = {
      type: "success",
      text: data.message || "数据已更新并成功重新生成！",
    };

    await tripStore.fetchData();
  } catch (err: any) {
    statusMessage.value = {
      type: "error",
      text: "处理失败: " + err.message,
    };
  } finally {
    isSaving.value = false;
  }
};

const handleQuickAdd = async () => {
  if (
    !newTrip.value.date ||
    !newTrip.value.code ||
    !newTrip.value.from ||
    !newTrip.value.to
  ) {
    statusMessage.value = {
      type: "error",
      text: "请填写完整出行信息（日期、类型、班次、起点、终点）",
    };
    return;
  }

  let current = csvContent.value.trim();
  if (!current.startsWith("date,type,code,from,to,notes")) {
    current = "date,type,code,from,to,notes\n" + current;
  }

  const newLine = `${newTrip.value.date},${newTrip.value.type},${newTrip.value.code},${newTrip.value.from},${newTrip.value.to},${newTrip.value.notes}`;
  const updatedCsv = current + "\n" + newLine;

  await saveCsvData(updatedCsv);

  if (statusMessage.value?.type === "success") {
    newTrip.value.code = "";
    newTrip.value.from = "";
    newTrip.value.to = "";
    newTrip.value.notes = "";
  }
};

const handleFileUpload = (e: Event) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (event) => {
    const text = event.target?.result as string;
    if (text) {
      csvContent.value = text;
      statusMessage.value = {
        type: "success",
        text: `已载入本地文件: ${file.name}`,
      };
    }
  };
  reader.readAsText(file, "utf-8");
};

const handleGitPush = async () => {
  isPushing.value = true;
  pushLogs.value = "正在推送数据到 GitHub 远程仓库...";
  statusMessage.value = null;

  try {
    const res = await fetch("./api/git-push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: commitMessage.value }),
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || "Git Push 失败");
    }

    pushLogs.value = data.stdout || "推送成功完成！";
    statusMessage.value = {
      type: "success",
      text: "成功提交并推送到 GitHub！GitHub Pages 将在数分钟内自动更新部署。",
    };
  } catch (err: any) {
    pushLogs.value = "推送出错: " + err.message;
    statusMessage.value = {
      type: "error",
      text: "Git 推送失败: " + err.message,
    };
  } finally {
    isPushing.value = false;
  }
};
</script>

<template>
  <v-dialog
    :model-value="isOpen"
    @update:model-value="emit('close')"
    max-width="700"
    scrollable
  >
    <v-card rounded="xl" elevation="16">
      <v-card-item class="border-b">
        <template #prepend>
          <v-icon icon="mdi-database-sync" color="primary" class="mr-2" />
        </template>
        <v-card-title class="font-weight-bold">
          数据管理与持久化中心
        </v-card-title>
        <template #append>
          <v-btn icon="mdi-close" variant="text" size="small" @click="emit('close')" />
        </template>
      </v-card-item>

      <v-tabs v-model="activeTab" color="primary" density="compact">
        <v-tab value="QUICK_ADD" prepend-icon="mdi-plus-box-outline">快捷追加</v-tab>
        <v-tab value="CSV_EDIT" prepend-icon="mdi-file-delimited-outline">CSV 原文编辑</v-tab>
        <v-tab v-if="isDev" value="GIT_PUSH" prepend-icon="mdi-git">Git 云同步</v-tab>
      </v-tabs>

      <v-divider />

      <v-card-text class="pa-4">
        <!-- 状态反馈提示条 -->
        <v-alert
          v-if="statusMessage"
          :type="statusMessage.type"
          variant="tonal"
          density="compact"
          class="mb-3"
        >
          {{ statusMessage.text }}
        </v-alert>

        <!-- 1. 快捷追加到 CSV -->
        <div v-if="activeTab === 'QUICK_ADD'">
          <div class="text-caption text-medium-emphasis mb-3">
            直接向 <code class="font-mono">data/my_trips.csv</code> 追加单行记录，保存后自动触发后台 Python 几何预处理。
          </div>

          <v-row dense>
            <v-col cols="12" sm="6">
              <v-text-field
                v-model="newTrip.date"
                type="date"
                label="出行日期 *"
                density="compact"
                variant="outlined"
              />
            </v-col>

            <v-col cols="12" sm="6">
              <v-select
                v-model="newTrip.type"
                :items="[
                  { title: '航班 (flight)', value: 'flight' },
                  { title: '高铁/火车 (hsr)', value: 'hsr' },
                ]"
                label="出行类别 *"
                density="compact"
                variant="outlined"
              />
            </v-col>

            <v-col cols="12" sm="4">
              <v-text-field
                v-model="newTrip.code"
                label="班次代码 *"
                placeholder="如 CA1501 / G1"
                density="compact"
                variant="outlined"
              />
            </v-col>

            <v-col cols="12" sm="4">
              <v-text-field
                v-model="newTrip.from"
                label="出发地 *"
                placeholder="PEK / 北京南"
                density="compact"
                variant="outlined"
              />
            </v-col>

            <v-col cols="12" sm="4">
              <v-text-field
                v-model="newTrip.to"
                label="目的地 *"
                placeholder="SHA / 上海虹桥"
                density="compact"
                variant="outlined"
              />
            </v-col>

            <v-col cols="12">
              <v-text-field
                v-model="newTrip.notes"
                label="备注 (选填)"
                placeholder="如出差、旅游"
                density="compact"
                variant="outlined"
              />
            </v-col>
          </v-row>

          <div class="d-flex justify-end mt-2">
            <v-btn
              color="primary"
              variant="flat"
              prepend-icon="mdi-plus"
              :loading="isSaving"
              @click="handleQuickAdd"
            >
              追加写入 CSV
            </v-btn>
          </div>
        </div>

        <!-- 2. CSV 编辑 -->
        <div v-else-if="activeTab === 'CSV_EDIT'">
          <div class="d-flex justify-space-between align-center mb-2">
            <span class="text-caption text-medium-emphasis">
              直接编辑 <code class="font-mono">data/my_trips.csv</code> 全量内容
            </span>
            <div class="d-flex ga-1">
              <label class="v-btn v-btn--density-compact v-btn--size-x-small v-btn--variant-outlined rounded-lg cursor-pointer">
                <span>载入本地文件</span>
                <input type="file" accept=".csv" class="d-none" @change="handleFileUpload" />
              </label>
              <v-btn
                v-if="isDev"
                size="x-small"
                variant="outlined"
                prepend-icon="mdi-refresh"
                :loading="isLoadingCsv"
                @click="loadCsvData"
              >
                重载
              </v-btn>
            </div>
          </div>

          <v-textarea
            v-model="csvContent"
            rows="12"
            density="compact"
            variant="outlined"
            class="font-mono"
            hide-details
          />

          <div class="d-flex justify-end mt-3">
            <v-btn
              color="primary"
              variant="flat"
              prepend-icon="mdi-content-save"
              :loading="isSaving"
              @click="saveCsvData()"
            >
              保存并重新预处理
            </v-btn>
          </div>
        </div>

        <!-- 3. Git Push -->
        <div v-else-if="activeTab === 'GIT_PUSH' && isDev">
          <div class="text-caption text-medium-emphasis mb-3">
            将本地更新的行程数据一键自动提交并推送至 GitHub 仓库。
          </div>

          <v-text-field
            v-model="commitMessage"
            label="Git 提交信息"
            density="compact"
            variant="outlined"
            class="mb-3"
          />

          <v-textarea
            v-if="pushLogs"
            v-model="pushLogs"
            label="推送执行日志"
            readonly
            rows="6"
            density="compact"
            variant="outlined"
            class="font-mono mb-3"
          />

          <div class="d-flex justify-end">
            <v-btn
              color="secondary"
              variant="flat"
              prepend-icon="mdi-git"
              :loading="isPushing"
              @click="handleGitPush"
            >
              推送至 GitHub 远端
            </v-btn>
          </div>
        </div>
      </v-card-text>

      <v-divider />

      <v-card-actions class="pa-3">
        <v-spacer />
        <v-btn variant="text" @click="emit('close')">关闭</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
