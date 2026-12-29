import { useCallback, useEffect, useRef, useState } from 'react'

const COVERS = ['live', 'days', 'settings'] as const

export type Section = 'clips' | (typeof COVERS)[number]

const sectionInAddress = (): Section => COVERS.find((section) => location.hash === `#${section}`) ?? 'clips'

/** Which part of the app is open. In the address, so that the phone's back gesture returns to the clips. */
export function useSection() {
  const [section, setSection] = useState(sectionInAddress)
  // Some browsers show the previous page during the back gesture. Fading to it after that would look like a glitch.
  const [shown, setShown] = useState(false)
  const openedHere = useRef(false)
  // The browser goes back a moment after it was asked to. Asking again in between would leave the app.
  const leaving = useRef(false)

  useEffect(() => {
    const read = (event: PopStateEvent) => {
      leaving.current = false
      setShown(event.hasUAVisualTransition)
      setSection(sectionInAddress())
      if (sectionInAddress() === 'clips') openedHere.current = false
    }
    window.addEventListener('popstate', read)
    return () => window.removeEventListener('popstate', read)
  }, [])

  const go = useCallback((next: Section) => {
    const current = sectionInAddress()
    if (next === current) return
    if (next === 'clips' && openedHere.current) {
      if (!leaving.current) history.back()
      leaving.current = true
      return
    }
    // One step back always leads to the clips, however many tabs were visited.
    if (next !== 'clips' && current === 'clips') {
      history.pushState(null, '', `#${next}`)
      openedHere.current = true
    } else {
      history.replaceState(null, '', next === 'clips' ? location.pathname : `#${next}`)
    }
    setShown(false)
    setSection(next)
  }, [])

  return { section, shown, go }
}
