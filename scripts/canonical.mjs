/**
 * A value as JSON in which the order of a record's fields does not show: two battles with the same content read the
 * same, however the engine happens to build its records. `keep` works like a replacer: undefined leaves a field out.
 */
export function canonical(value, keep = (_, x) => x) {
  return JSON.stringify(value, function (key, x) {
    const kept = keep.call(this, key, x);
    if (!kept || typeof kept !== 'object' || Array.isArray(kept)) return kept;
    return Object.fromEntries(Object.entries(kept).sort(([a], [b]) => (a < b ? -1 : 1)));
  });
}
