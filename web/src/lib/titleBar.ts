/** The part of the installed app's title bar that the window buttons leave free, in page coordinates. */
export interface TitleBarArea {
  x: number;
  width: number;
  height: number;
}

/** null unless the page lies under the window buttons. */
export function titleBarArea(): TitleBarArea | null {
  // Chromium on a computer only, so it is missing from TypeScript's DOM types.
  const { windowControlsOverlay: overlay } = navigator as Navigator & { windowControlsOverlay?: { visible: boolean; getTitlebarAreaRect: () => DOMRect } };
  return overlay?.visible ? overlay.getTitlebarAreaRect() : null;
}

/** How far a box in the title bar can move to one side before it is under the window buttons. Endless where there are none. */
export function roomToButtons(area: TitleBarArea | null, box: { top: number; left: number; right: number }, side: 'left' | 'right'): number {
  if (!area || box.top >= area.height) return Infinity;
  if (side === 'left') return area.x > 0 ? box.left - area.x : Infinity;
  return area.x + area.width - box.right;
}
