import { AnimatePresence, motion } from 'motion/react'
import type { ReactNode } from 'react'
import { isTailnetHost } from '@/lib/serverReachability'
import { useServerReachability } from '@/lib/useServerReachability'
import { ServerUnreachable } from './ServerUnreachable.tsx'
import { FADE_IN, FADE_OUT } from './motion.ts'

/**
 * Covers the app with an explanation while the server can't be reached. An app that had loaded stays mounted underneath,
 * so the place in the list survives. One that never did is mounted afresh once the server answers.
 */
export function ServerGate({ children }: { children: ReactNode }) {
  const { problem, reached, retry } = useServerReachability()
  return (
    <>
      {(reached || !problem) && <div inert={problem !== null}>{children}</div>}
      <AnimatePresence>
        {problem && (
          <motion.div key="unreachable" data-glass-skip="" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: FADE_IN }} exit={{ opacity: 0, transition: FADE_OUT }} className="pointer-events-auto fixed inset-0 z-[60] overflow-y-auto bg-background">
            <ServerUnreachable reason={problem} onTailnet={isTailnetHost(window.location.hostname)} onRetry={retry} />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
