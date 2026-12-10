export const DESKTOP_BREAKPOINT_PX = 768;

export function isDesktopViewport(): boolean {
  return typeof window !== "undefined" && window.innerWidth >= DESKTOP_BREAKPOINT_PX;
}

export function isMobileViewport(): boolean {
  return typeof window !== "undefined" && window.innerWidth < DESKTOP_BREAKPOINT_PX;
}

export function isCoarsePointerDevice(): boolean {
  return (
    typeof window !== "undefined" &&
    (window.matchMedia?.("(pointer: coarse)").matches ?? false)
  );
}
