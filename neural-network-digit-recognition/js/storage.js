/** A browser may refuse even to hand the storage over, so nobody touches it directly. */
export function openStorage(name) {
  try {
    return globalThis[name] ?? null;
  } catch {
    return null;
  }
}

/** What lies under a key. "The browser did not let us look" is not the same as "nothing is there". */
export function lookUp(storage, key) {
  try {
    if (storage) return { known: true, value: storage.getItem(key) };
  } catch { // reason: the caller learns from `known` that the storage did not answer
  }
  return { known: false, value: null };
}

export const readItem = (storage, key) => lookUp(storage, key).value;

/** True only when the value is really there: a full or read-only storage may keep the old one. */
export function writeItem(storage, key, value) {
  try {
    if (!storage) return false;
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
    return storage.getItem(key) === value;
  } catch {
    return false;
  }
}
