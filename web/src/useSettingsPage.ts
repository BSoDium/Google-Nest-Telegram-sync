import { useCallback, useEffect, useRef, useState } from 'react'

const HASH = '#settings'

/** Whether the settings are open. In the address, so that the phone's back gesture closes them. */
export function useSettingsPage() {
  const [open, setOpen] = useState(location.hash === HASH)
  // Some browsers show the previous page during the back gesture. Closing the settings again after it would look like a glitch.
  const [shown, setShown] = useState(false)
  const openedHere = useRef(false)

  useEffect(() => {
    const read = (event: PopStateEvent) => {
      setShown(event.hasUAVisualTransition)
      setOpen(location.hash === HASH)
      if (location.hash !== HASH) openedHere.current = false
    }
    window.addEventListener('popstate', read)
    return () => window.removeEventListener('popstate', read)
  }, [])

  const show = useCallback(() => {
    history.pushState(null, '', HASH)
    openedHere.current = true
    setShown(false)
    setOpen(true)
  }, [])

  const close = useCallback(() => {
    if (openedHere.current) return history.back()
    history.replaceState(null, '', location.pathname)
    setShown(false)
    setOpen(false)
  }, [])

  return { open, shown, show, close }
}
