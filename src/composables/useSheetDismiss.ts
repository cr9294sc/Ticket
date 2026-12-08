import { computed, ref } from "vue";

/**
 * Enables vertical swipe-to-dismiss on mobile bottom sheets (< 768px).
 */
export function useSheetDismiss(onDismiss: () => void, thresholdPx = 64) {
  const startY = ref<number | null>(null);
  const dragY = ref(0);
  const isDragging = ref(false);

  const sheetStyle = computed<Record<string, string>>(() => {
    if (dragY.value <= 0) {
      const empty: Record<string, string> = {};
      return empty;
    }
    return {
      transform: `translateY(${Math.round(dragY.value)}px)`,
      transition: isDragging.value ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
    };
  });

  function onTouchStart(ev: TouchEvent): void {
    if (typeof window !== "undefined" && window.innerWidth >= 768) return;
    if (ev.touches.length !== 1) return;
    startY.value = ev.touches[0].clientY;
    isDragging.value = true;
  }

  function onTouchMove(ev: TouchEvent): void {
    if (!isDragging.value || startY.value === null || ev.touches.length !== 1) return;
    const dy = ev.touches[0].clientY - startY.value;
    dragY.value = Math.max(0, dy);
  }

  function onTouchEnd(): void {
    if (!isDragging.value) return;
    const shouldClose = dragY.value >= thresholdPx;
    isDragging.value = false;
    startY.value = null;
    dragY.value = 0;
    if (shouldClose) {
      onDismiss();
    }
  }

  return {
    dragY,
    isDragging,
    sheetStyle,
    onTouchStart,
    onTouchMove,
    onTouchEnd,
  };
}
