import { useRef, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useGlideHeight } from '@/lib/useGlideHeight';
import { FADE_IN_AFTER, FADE_OUT, RISE_PX } from '../motion.ts';

interface CrossFadeProps {
  // The contents fade into each other when this changes; anything else updates them in place.
  phase: string;
  className?: string;
  children: ReactNode;
}

/** Contents that take each other's place: the old one lifts away, then the new one rises in, since two texts on top of each other can't be read. What is below slides to its new place. */
export function CrossFade({ phase, className, children }: CrossFadeProps) {
  const ref = useRef<HTMLDivElement>(null);
  useGlideHeight(ref, phase);
  return (
    <div ref={ref} className="relative">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={phase}
          initial={{ opacity: 0, y: RISE_PX }}
          animate={{ opacity: 1, y: 0, transition: FADE_IN_AFTER }}
          exit={{ opacity: 0, y: -RISE_PX, transition: FADE_OUT }}
          className={className}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
