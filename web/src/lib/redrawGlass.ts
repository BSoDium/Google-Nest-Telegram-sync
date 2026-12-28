/** Asks the glass in an element to picture what is behind it again, once something there has stopped moving. */
export function redrawGlass(container: Element | null) {
  for (const glass of container?.querySelectorAll('[data-glass-host]') ?? []) glass.dispatchEvent(new Event('glass-measure'))
}
