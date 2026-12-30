/** Asks the glass in an element to picture what is behind it again, once something there has stopped moving. */
export function redrawGlass(container: Element | null) {
  for (const glass of container?.querySelectorAll('[data-glass-host]') ?? []) glass.dispatchEvent(new Event('glass-measure'))
}

/** Has the glass in an element that floats over the page picture it again. Glass like the tab bar's keeps its picture for as long as it stays where it is, and only drops it when a box around it scrolls. */
export function pageChanged(floating: Element | null) {
  floating?.dispatchEvent(new Event('scroll'))
}

/** The kit draws sticky boxes over its whole picture, even where a list cuts them off, so a day that is pushed out at the top would show again in the glass above it. */
function leaveOutCutOff(list: Element) {
  const top = list.getBoundingClientRect().top
  for (const section of list.children) {
    const header = section.firstElementChild
    if (section.localName !== 'section' || !header) continue
    // The header itself is only measured where it may be pushed out: in a day that is out of sight, that would lay the day out.
    const day = section.getBoundingClientRect()
    header.toggleAttribute('data-glass-skip', day.top < top && (day.bottom <= top || header.getBoundingClientRect().top < top - 0.5))
  }
}

// Kept up to date by the browser. Looking them up again on every frame would go through each clip in the list.
const FLOATING = ['tabs', 'update-notice', 'toasts'].map((name) => document.getElementsByClassName(name))

/** Has floating glass picture the page on every frame that something scrolls beneath it. By itself the kit only does so for a scroll of the window or of a box around the glass, and otherwise waits until the page has come to rest. */
export function followScrolling(): () => void {
  const follow = (event: Event) => {
    if (!event.isTrusted || !(event.target instanceof Element)) return
    if (event.target.matches('[data-scroller]')) leaveOutCutOff(event.target)
    for (const [floating] of FLOATING) {
      if (floating && !floating.contains(event.target)) pageChanged(floating)
    }
  }
  window.addEventListener('scroll', follow, { passive: true, capture: true })
  return () => window.removeEventListener('scroll', follow, { capture: true })
}
