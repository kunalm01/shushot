/**
 * localStorage wrapped so the app keeps working when storage is blocked (private windows,
 * strict browser settings). Reads fall back to null and writes report whether they stuck.
 */

export function readItem(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeItem(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** True when this browser lets the page store anything. */
export function storageAvailable() {
  const probe = 'shushot:probe';
  if (!writeItem(probe, '1')) return false;
  try {
    localStorage.removeItem(probe);
  } catch {
    return false;
  }
  return true;
}
