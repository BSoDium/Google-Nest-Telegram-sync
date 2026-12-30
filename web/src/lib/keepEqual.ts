/** `next`, with every part of it that is the same as in `known` taken from there. What came once more from the server then doesn't count as new, and isn't rendered again. Fills `next` in, so it must not be in use yet. */
export function keepEqual<T>(known: unknown, next: T): T {
  if (Object.is(known, next)) return next
  if (typeof known !== 'object' || typeof next !== 'object' || !known || !next || Array.isArray(known) !== Array.isArray(next)) return next
  const before = known as Record<string, unknown>
  const after = next as Record<string, unknown>
  const keys = Object.keys(after)
  let same = keys.length === Object.keys(before).length
  for (const key of keys) {
    after[key] = keepEqual(before[key], after[key])
    same &&= key in before && Object.is(before[key], after[key])
  }
  return same ? (known as T) : next
}
