import { type Dispatch, type SetStateAction, useState } from "react";

/** `Object.keys`, typed with the object's own keys. */
export function keysOf<T extends object>(value: T): (keyof T)[] {
  return Object.keys(value).filter(
    (key): key is Extract<keyof T, string> => key in value,
  );
}

/** The keys whose values differ between `previous` and `next`. */
export function changedFields<T extends object>(
  previous: T,
  next: T,
): (keyof T)[] {
  const keys = new Set([...keysOf(previous), ...keysOf(next)]);
  return [...keys].filter((key) => previous[key] !== next[key]);
}

/**
 * A local, editable copy of a form's stored fields (flat, one value per
 * input). Inputs edit the copy and dispatch on blur.
 *
 * When the stored values change (a blurred field's dispatch landing, an
 * import, another tab), only the fields whose stored value changed are
 * overwritten. Text typed into any other field and not yet blurred stays.
 * Parents may pass a new object with the same values on every render.
 */
export function useStoredFieldsDraft<T extends object>(
  stored: T,
): [T, Dispatch<SetStateAction<T>>] {
  const [local, setLocal] = useState<T>(stored);
  const [previous, setPrevious] = useState<T>(stored);

  if (previous !== stored) {
    const changed = changedFields(previous, stored);
    if (changed.length > 0) {
      setPrevious(stored);
      setLocal((current) => {
        const next = { ...current };
        for (const key of changed) next[key] = stored[key];
        return next;
      });
    }
  }

  return [local, setLocal];
}
