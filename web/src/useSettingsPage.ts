import { useCallback, useEffect, useRef, useState } from 'react'

const HASH = '#settings'

/** Whether the settings are open. In the address, so that the phone's back gesture closes them. */
export function useSettingsPage() {
  const [open, setOpen] = useState(location.hash === HASH)
  const openedHere = useRef(false)

  useEffect(() => {
    const read = () => {
      setOpen(location.hash === HASH)
      if (location.hash !== HASH) openedHere.current = false
    }
    window.addEventListener('popstate', read)
    return () => window.removeEventListener('popstate', read)
  }, [])

  const show = useCallback(() => {
    history.pushState(null, '', HASH)
    openedHere.current = true
    setOpen(true)
  }, [])

  const close = useCallback(() => {
    if (openedHere.current) return history.back()
    history.replaceState(null, '', location.pathname)
    setOpen(false)
  }, [])

  return { open, show, close }
}
