import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { SPACE } from '../motion.ts';

const TIMING = { duration: SPACE.duration * 1000, easing: `cubic-bezier(${SPACE.ease.join(',')})` };

/** Glides an element from its last height to its new one when `phase` changes. Anything else resizes it at once. */
export function useGlideHeight(ref: RefObject<HTMLElement | null>, phase: string) {
  const shownHeight = useRef<number | null>(null);

  // Observed rather than read on change: by then the old content is gone. Midway through a glide this holds the height on screen, so a new one starts there.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => (shownHeight.current = element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  useLayoutEffect(() => {
    const element = ref.current;
    const from = shownHeight.current;
    if (!element || from === null) return;
    const to = element.offsetHeight;
    if (from === to || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const glide = element.animate({ height: [`${from}px`, `${to}px`], overflow: ['clip', 'clip'] }, TIMING);
    return () => glide.cancel();
  }, [ref, phase]);
}
