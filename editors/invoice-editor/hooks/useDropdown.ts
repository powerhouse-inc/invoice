import { useState, useRef, useEffect, useCallback } from "react";

/**
 * State of a dropdown menu whose toggle and menu live inside the element `ref`
 * is attached to. It closes on a press outside that element and on Escape; on
 * Escape, focus goes back to the toggle (the element with `aria-expanded`)
 * when it was inside the menu.
 */
export function useDropdown() {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const toggle = useCallback(() => {
    setIsOpen((prev) => !prev);
  }, []);

  const close = useCallback(() => {
    setIsOpen(false);
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        ref.current &&
        event.target instanceof Node &&
        !ref.current.contains(event.target)
      ) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const container = ref.current;
      if (container?.contains(document.activeElement)) {
        container.querySelector<HTMLElement>("[aria-expanded]")?.focus();
      }
      setIsOpen(false);
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return {
    isOpen,
    toggle,
    close,
    ref,
    setIsOpen,
  };
}
