import { useState, useCallback } from "react";

/**
 * A locally editable text field that follows an external value (document
 * state) and commits on blur or on demand.
 *
 * `commit` calls `onCommit` only when the local text differs from the external
 * value, with a missing external value counting as `""` (so blurring an empty
 * field whose value is `null` dispatches nothing), and only while `editable`
 * is true: committing into a locked invoice would only be rejected.
 */
export function useSyncedField(
  externalValue: string | undefined | null,
  onCommit: (value: string) => void,
  editable = true,
) {
  const [localValue, setLocalValue] = useState(externalValue ?? "");
  const [syncedExternalValue, setSyncedExternalValue] = useState(externalValue);

  // Sync from external when it changes (necessary for document-driven updates).
  // Adjusted during render so the new value shows without an extra commit.
  if (externalValue !== syncedExternalValue) {
    setSyncedExternalValue(externalValue);
    if (externalValue !== undefined) {
      setLocalValue(externalValue || "");
    }
  }

  const commit = useCallback(() => {
    if (!editable) return;
    if (localValue !== (externalValue ?? "")) {
      onCommit(localValue);
    }
  }, [editable, localValue, externalValue, onCommit]);

  return {
    value: localValue,
    setValue: setLocalValue,
    commit,
  };
}
