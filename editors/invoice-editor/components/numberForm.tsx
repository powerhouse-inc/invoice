import { TextInput } from "@powerhousedao/document-engineering/ui";
import { twMerge } from "tailwind-merge";

interface NumberFormProps {
  /** The text the input shows. */
  value: string;
  /** Called with the typed text (thousands separators removed). */
  onValueChange: (raw: string) => void;
  /** Keystrokes producing text this rejects are ignored. */
  isAllowed?: (raw: string) => boolean;
  onBlur?: () => void;
  placeholder?: string;
  className?: string;
}

/**
 * A controlled numeric text input. It shows exactly `value`, so a parent that
 * derives one number from another always controls what is on screen, and the
 * user's own text ("12.", "0.0") stays as typed.
 */
export const NumberForm = ({
  value,
  onValueChange,
  isAllowed,
  onBlur,
  placeholder,
  className,
}: NumberFormProps) => {
  return (
    <TextInput
      type="text"
      inputMode="decimal"
      autoComplete={false}
      value={value}
      onChange={(event) => {
        const raw = event.target.value.replace(/,/g, "");
        if (isAllowed && !isAllowed(raw)) return;
        onValueChange(raw);
      }}
      onBlur={onBlur}
      placeholder={placeholder}
      aria-label={placeholder}
      className={twMerge(
        "text-foreground placeholder:text-muted-foreground",
        className,
      )}
    />
  );
};
