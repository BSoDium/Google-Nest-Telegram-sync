import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { FADE_IN_AFTER, FADE_OUT, SPACE, SPACE_AWAY } from '../motion.ts';

interface RevealProps {
  show: boolean;
  // The gaps around it, which open and close with it.
  marginTop?: string;
  marginBottom?: string;
  children: ReactNode;
}

/** Something that comes and goes between other things: its space opens first and it fades in once there is room, and the reverse when it leaves. */
export function Reveal({ show, marginTop = '0rem', marginBottom = '0rem', children }: RevealProps) {
  const closed = { height: 0, marginTop: '0rem', marginBottom: '0rem', opacity: 0 };
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          initial={closed}
          animate={{ height: 'auto', marginTop, marginBottom, opacity: 1, transition: { default: SPACE, opacity: FADE_IN_AFTER }, transitionEnd: { overflow: 'visible' } }}
          exit={{ ...closed, overflow: 'clip', transition: { default: SPACE_AWAY, opacity: FADE_OUT, overflow: { duration: 0 } } }}
          style={{ overflow: 'clip' }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
