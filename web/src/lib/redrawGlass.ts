/** Asks the glass in an element to picture what is behind it again, once something there has stopped moving. */
export function redrawGlass(container: Element | null) {
  for (const glass of container?.querySelectorAll('[data-glass-host]') ?? []) glass.dispatchEvent(new Event('glass-measure'))
}

/** Has the glass in an element that floats over the page picture it again. Glass like the tab bar's keeps its picture for as long as it stays where it is, and only drops it when a box around it scrolls. */
export function pageChanged(floating: Element | null) {
  floating?.dispatchEvent(new Event('scroll'))
}
