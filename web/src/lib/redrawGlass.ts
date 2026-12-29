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
  for (const header of list.querySelectorAll('section > header')) header.toggleAttribute('data-glass-skip', header.getBoundingClientRect().top < top - 0.5)
}

/** Has floating glass picture the page on every frame that something scrolls beneath it. By itself the kit only does so for a scroll of the window or of a box around the glass, and otherwise waits until the page has come to rest. */
export function followScrolling(): () => void {
  const follow = (event: Event) => {
    if (!event.isTrusted || !(event.target instanceof Element)) return
    if (event.target.matches('[data-scroller]')) leaveOutCutOff(event.target)
    for (const floating of document.querySelectorAll('.tabs, .update-notice, [data-slot="toast-region"]')) {
      if (!floating.contains(event.target)) pageChanged(floating)
    }
  }
  window.addEventListener('scroll', follow, { passive: true, capture: true })
  return () => window.removeEventListener('scroll', follow, { capture: true })
}
