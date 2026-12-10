import { computed, ref } from "vue";
import { isDesktopViewport } from "@/core/viewport";

const DEFAULT_DISMISS_THRESHOLD_PX = 64;
const SHEET_SPRING_TRANSITION = "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * Enables vertical swipe-to-dismiss on mobile bottom sheets (< 768px).
 */
export function useSheetDismiss(
  onDismiss: () => void,
  thresholdPx = DEFAULT_DISMISS_THRESHOLD_PX
) {
  const startY = ref<number | null>(null);
  const dragY = ref(0);
  const isDragging = ref(false);

const EMPTY_STYLE: Record<string, string> = {};

  const sheetStyle = computed<Record<string, string>>(() => {
    if (dragY.value <= 0) {
      return EMPTY_STYLE;
    }
    return {
      transform: `translateY(${Math.round(dragY.value)}px)`,
      transition: isDragging.value ? "none" : SHEET_SPRING_TRANSITION,
    };
  });

  function handleTouchStart(ev: TouchEvent): void {
    if (isDesktopViewport()) return;
    if (ev.touches.length !== 1) return;
    startY.value = ev.touches[0].clientY;
    isDragging.value = true;
  }

  function handleTouchMove(ev: TouchEvent): void {
    if (!isDragging.value || startY.value === null || ev.touches.length !== 1) return;
    const deltaY = ev.touches[0].clientY - startY.value;
    dragY.value = Math.max(0, deltaY);
  }

  function handleTouchEnd(): void {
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
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
  };
}
