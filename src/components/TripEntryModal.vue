<script setup lang="ts">
import { ref, computed, watch } from "vue";
import PlaceInput from "./PlaceInput.vue";
import { useTripStore } from "../stores/useTripStore";
import { useUiStore } from "../stores/useUiStore";
import {
  AIRCRAFT_PRESETS,
  CABINS,
  TRAIN_MODELS,
  SEAT_CLASSES,
  airportById,
  stationByName,
  flightKm,
  railKm,
  classifyTrain,
  TRAIN_CODE_RE,
  FLIGHT_CODE_RE,
  REG_RE,
  aircraftBody,
  railFamily,
  type TripInput,
} from "../core/catalog";

const store = useTripStore();
const ui = useUiStore();

const today = () => new Date().toISOString().slice(0, 10);
const blank = (): TripInput => ({
  type: "FLIGHT",
  date: today(),
  code: "",
  from: "",
  to: "",
  notes: "",
  aircraft: "",
  registration: "",
  cabin: "经济",
  seat: "",
  trainModel: "",
  seatClass: "二等座",
  departTime: "",
  durationMin: undefined,
});

const form = ref<TripInput>(blank());
const customAircraft = ref(false);
const errorMsg = ref("");
const saving = ref(false);

watch(
  () => ui.entryOpen.value,
  (open) => {
    if (!open) return;
    errorMsg.value = "";
    form.value = blank();
    customAircraft.value = false;
    const id = ui.editingId.value;
    if (id) {
      const t = store.allTrips.value.find((x) => x.id === id);
      if (t) {
        form.value = {
          id: t.id,
          type: t.type,
          date: t.date,
          code: t.code,
          from: t.originId,
          to: t.destId,
          notes: t.notes || "",
          aircraft: t.aircraft || "",
          registration: t.registration || "",
          cabin: t.cabin || "经济",
          seat: t.seat || "",
          trainModel: t.trainModel || "",
          seatClass: t.seatClass || "二等座",
          departTime: t.departTime || "",
          durationMin: t.durationEstimated ? undefined : t.durationMin,
        };
        const all = [
          ...AIRCRAFT_PRESETS.宽体,
          ...AIRCRAFT_PRESETS.窄体,
        ] as string[];
        customAircraft.value = !!t.aircraft && !all.includes(t.aircraft);
      }
    } else {
      const p = ui.entryPrefill.value;
      if (p.type) form.value.type = p.type;
      if (p.from) form.value.from = p.from;
      if (p.to) form.value.to = p.to;
    }
  },
);

const isFlight = computed(() => form.value.type === "FLIGHT");

watch(
  () => form.value.type,
  () => {
    if (!ui.editingId.value) {
      form.value.from = "";
      form.value.to = "";
    }
  },
);

const normCode = () => {
  form.value.code = form.value.code.toUpperCase().replace(/\s+/g, "");
};

const codeValid = computed(() =>
  !form.value.code ||
  (isFlight.value ? FLIGHT_CODE_RE : TRAIN_CODE_RE).test(form.value.code),
);

const trainKind = computed(() =>
  form.value.code && TRAIN_CODE_RE.test(form.value.code)
    ? classifyTrain(form.value.code) === "HSR"
      ? form.value.code.startsWith("D")
        ? "动车"
        : "高铁"
      : "普速"
    : "",
);

const sameEnds = computed(
  () => !!form.value.from && form.value.from === form.value.to,
);

// 实时测距
const preview = computed(() => {
  const { from, to } = form.value;
  if (!from || !to || from === to) return null;
  if (isFlight.value) {
    const a = airportById(from);
    const b = airportById(to);
    return a && b ? { km: flightKm(a, b), label: "大圆距离" } : null;
  }
  const a = stationByName(from);
  const b = stationByName(to);
  return a && b ? { km: railKm(a, b), label: "轨道折算里程" } : null;
});

const bodyHint = computed(() =>
  form.value.aircraft
    ? aircraftBody(form.value.aircraft) === "WIDE"
      ? "宽体"
      : "窄体"
    : "",
);

const familyHint = computed(() =>
  form.value.trainModel ? railFamily(form.value.trainModel) : "",
);

const seatHint = computed(() => {
  const m = /^(\d{1,3})([A-L])$/i.exec(form.value.seat || "");
  if (!m) return "";
  const c = m[2].toUpperCase();
  const wide =
    form.value.aircraft && aircraftBody(form.value.aircraft) === "WIDE";
  const windows = wide ? "AK" : "AF";
  const aisles = wide ? "CDGH" : "CD";
  return windows.includes(c) ? "靠窗" : aisles.includes(c) ? "靠过道" : "中间";
});

const close = () => ui.closeEntry();

const submit = async () => {
  errorMsg.value = "";
  normCode();
  saving.value = true;
  try {
    const res = await store.saveTrip({ ...form.value });
    if (!res.ok) {
      errorMsg.value = res.error || "保存失败";
      return;
    }
    ui.closeEntry();
  } finally {
    saving.value = false;
  }
};

const aircraftOptions = computed(() => [
  { header: "宽体客机" },
  ...AIRCRAFT_PRESETS.宽体.map((m) => ({ title: m, value: m })),
  { header: "窄体客机" },
  ...AIRCRAFT_PRESETS.窄体.map((m) => ({ title: m, value: m })),
  { title: "自定义机型…", value: "__custom" },
]);

const trainModelOptions = computed(() => {
  const res: any[] = [];
  for (const g of TRAIN_MODELS) {
    res.push({ header: g.group });
    for (const m of g.items) {
      res.push({ title: m, value: m });
    }
  }
  return res;
});

const cabinList = [...CABINS] as string[];
const seatClassList = [...SEAT_CLASSES] as string[];

const onAircraftChange = (v: string) => {
  if (v === "__custom") {
    customAircraft.value = true;
    form.value.aircraft = "";
  } else {
    customAircraft.value = false;
    form.value.aircraft = v;
  }
};
</script>

<template>
  <v-dialog
    v-model="ui.entryOpen.value"
    max-width="600"
    scrollable
    persistent
  >
    <v-card rounded="xl" elevation="16">
      <v-card-item class="border-b">
        <template #prepend>
          <v-icon
            :icon="isFlight ? 'mdi-airplane' : 'mdi-train'"
            :color="isFlight ? 'primary' : 'secondary'"
            class="mr-2"
          />
        </template>
        <v-card-title class="font-weight-bold">
          {{ ui.editingId.value ? "编辑行程" : "记录新旅程" }}
        </v-card-title>
        <template #append>
          <v-btn icon="mdi-close" variant="text" size="small" @click="close" />
        </template>
      </v-card-item>

      <v-card-text class="pt-4">
        <!-- 交通类型切换 -->
        <div class="mb-4">
          <v-btn-toggle
            v-model="form.type"
            mandatory
            density="compact"
            color="primary"
            class="w-100"
            variant="tonal"
            divided
          >
            <v-btn value="FLIGHT" class="flex-grow-1" prepend-icon="mdi-airplane">
              航班
            </v-btn>
            <v-btn value="HSR" class="flex-grow-1" prepend-icon="mdi-train">
              列车 / 高铁
            </v-btn>
          </v-btn-toggle>
        </div>

        <v-row dense>
          <!-- 日期 -->
          <v-col cols="12" sm="6">
            <v-text-field
              v-model="form.date"
              type="date"
              label="出行日期 *"
              density="compact"
              variant="outlined"
            />
          </v-col>

          <!-- 航班号 / 车次 -->
          <v-col cols="12" sm="6">
            <v-text-field
              v-model="form.code"
              :label="isFlight ? '航班号 (如 CA1501)' : '车次 (如 G1)'"
              :hint="!isFlight && trainKind ? `列车性质: ${trainKind}` : undefined"
              :error="!codeValid"
              :error-messages="!codeValid ? '格式不合规' : undefined"
              persistent-hint
              density="compact"
              variant="outlined"
              @input="normCode"
            />
          </v-col>

          <!-- 起点 -->
          <v-col cols="12" sm="6">
            <PlaceInput
              :kind="isFlight ? 'airport' : 'station'"
              v-model="form.from"
              :label="isFlight ? '出发机场 *' : '出发车站 *'"
              :error="sameEnds"
              :error-messages="sameEnds ? '起点终点不能相同' : undefined"
            />
          </v-col>

          <!-- 终点 -->
          <v-col cols="12" sm="6">
            <PlaceInput
              :kind="isFlight ? 'airport' : 'station'"
              v-model="form.to"
              :label="isFlight ? '到达机场 *' : '到达车站 *'"
              :error="sameEnds"
              :error-messages="sameEnds ? '起点终点不能相同' : undefined"
            />
          </v-col>
        </v-row>

        <!-- 距离预估徽章 -->
        <v-alert
          v-if="preview"
          type="info"
          variant="tonal"
          density="compact"
          rounded="lg"
          class="my-3 font-weight-bold"
        >
          预估 {{ preview.label }}: {{ preview.km.toLocaleString() }} km
        </v-alert>

        <!-- 航班专属表单项 -->
        <template v-if="isFlight">
          <v-row dense class="mt-1">
            <v-col cols="12" sm="6">
              <v-select
                :model-value="customAircraft ? '__custom' : form.aircraft"
                @update:model-value="onAircraftChange"
                :items="aircraftOptions"
                label="执飞机型"
                :hint="bodyHint ? `机型级别: ${bodyHint}客机` : undefined"
                persistent-hint
                density="compact"
                variant="outlined"
                clearable
              />
              <v-text-field
                v-if="customAircraft"
                v-model="form.aircraft"
                label="输入自定义机型"
                placeholder="如 A330-200"
                density="compact"
                variant="outlined"
                class="mt-2"
              />
            </v-col>

            <v-col cols="12" sm="6">
              <v-text-field
                v-model="form.registration"
                label="机身注册号"
                placeholder="如 B-1234"
                :error="!!form.registration && !REG_RE.test(form.registration.toUpperCase())"
                density="compact"
                variant="outlined"
              />
            </v-col>

            <v-col cols="12" sm="6">
              <v-select
                v-model="form.cabin"
                :items="cabinList"
                label="客舱等级"
                density="compact"
                variant="outlined"
              />
            </v-col>

            <v-col cols="12" sm="6">
              <v-text-field
                v-model="form.seat"
                label="座位号"
                placeholder="如 41K"
                :hint="seatHint ? `位置: ${seatHint}` : undefined"
                persistent-hint
                density="compact"
                variant="outlined"
              />
            </v-col>
          </v-row>
        </template>

        <!-- 列车专属表单项 -->
        <template v-else>
          <v-row dense class="mt-1">
            <v-col cols="12" sm="6">
              <v-select
                v-model="form.trainModel"
                :items="trainModelOptions"
                label="车型"
                :hint="familyHint ? `谱系: ${familyHint}` : undefined"
                persistent-hint
                density="compact"
                variant="outlined"
                clearable
              />
            </v-col>

            <v-col cols="12" sm="6">
              <v-select
                v-model="form.seatClass"
                :items="seatClassList"
                label="席别"
                density="compact"
                variant="outlined"
              />
            </v-col>
          </v-row>
        </template>

        <!-- 出发时刻与耗时 -->
        <v-row dense class="mt-1">
          <v-col cols="12" sm="6">
            <v-text-field
              v-model="form.departTime"
              type="time"
              label="出发时刻 (可选)"
              density="compact"
              variant="outlined"
            />
          </v-col>

          <v-col cols="12" sm="6">
            <v-text-field
              v-model.number="form.durationMin"
              type="number"
              min="1"
              label="耗时 (分钟，可选)"
              placeholder="默认按里程算法自动估算"
              density="compact"
              variant="outlined"
            />
          </v-col>
        </v-row>

        <v-text-field
          v-model="form.notes"
          label="行程备注 (可选)"
          placeholder="如：出差商务、旅行度假"
          density="compact"
          variant="outlined"
          class="mt-1"
        />

        <v-alert
          v-if="errorMsg"
          type="error"
          variant="tonal"
          density="compact"
          class="mt-2"
        >
          {{ errorMsg }}
        </v-alert>
      </v-card-text>

      <v-divider />

      <v-card-actions class="pa-3">
        <v-spacer />
        <v-btn variant="text" @click="close">取消</v-btn>
        <v-btn
          color="primary"
          variant="flat"
          :loading="saving"
          @click="submit"
        >
          保存并上图
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
