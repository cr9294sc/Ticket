<script setup lang="ts">
import { ref, computed } from "vue";
import {
  searchAirports,
  searchStations,
  airportById,
  stationByName,
  getAirports,
  getStations,
} from "../core/catalog";

const props = defineProps<{
  kind: "airport" | "station";
  modelValue: string;
  label?: string;
  placeholder?: string;
  error?: boolean;
  errorMessages?: string | string[];
}>();

const emit = defineEmits<{ (e: "update:modelValue", v: string): void }>();

const search = ref("");

const items = computed(() => {
  if (props.kind === "airport") {
    const q = search.value?.trim();
    const list = q ? searchAirports(q, 15) : getAirports().slice(0, 25);
    if (props.modelValue && !list.some((a) => a.id === props.modelValue)) {
      const selected = airportById(props.modelValue);
      if (selected) list.unshift(selected);
    }
    return list.map((a) => ({
      title: `${a.id} · ${a.name} (${a.city})`,
      subtitle: a.country,
      value: a.id,
    }));
  } else {
    const q = search.value?.trim();
    const list = q ? searchStations(q, 15) : getStations().slice(0, 25);
    if (props.modelValue && !list.some((s) => s.n === props.modelValue)) {
      const selected = stationByName(props.modelValue);
      if (selected) list.unshift(selected);
    }
    return list.map((s) => ({
      title: `${s.n}站`,
      subtitle: "",
      value: s.n,
    }));
  }
});

const onSelect = (val: string) => {
  emit("update:modelValue", val || "");
};
</script>

<template>
  <v-autocomplete
    :model-value="modelValue"
    @update:model-value="onSelect"
    v-model:search="search"
    :items="items"
    item-title="title"
    item-value="value"
    :label="label"
    :placeholder="placeholder"
    :error="error"
    :error-messages="errorMessages"
    density="compact"
    variant="outlined"
    hide-no-data
    clearable
  />
</template>
