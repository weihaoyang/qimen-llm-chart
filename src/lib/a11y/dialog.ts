"use client";

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"])',
  'button:not(:disabled):not([tabindex="-1"])',
  'input:not(:disabled):not([type="hidden"]):not([tabindex="-1"])',
  'select:not(:disabled):not([tabindex="-1"])',
  'textarea:not(:disabled):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

let bodyScrollLockCount = 0;
let savedBodyOverflow = "";

/**
 * Reference-counted scroll lock so overlapping dialogs/drawers never clobber
 * each other's overflow state on close.
 */
export function lockBodyScroll(): () => void {
  if (typeof document === "undefined") return () => {};
  if (bodyScrollLockCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  bodyScrollLockCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    bodyScrollLockCount = Math.max(0, bodyScrollLockCount - 1);
    if (bodyScrollLockCount === 0) {
      document.body.style.overflow = savedBodyOverflow;
    }
  };
}

// LIFO stack of active dialogs so a single listener always dispatches to the
// topmost modal (in earliest registration order) and Escape stops sibling listeners.
type ActiveDialogEntry = {
  id: symbol;
  onKeyDown: (event: KeyboardEvent) => void;
};

const activeDialogStack: ActiveDialogEntry[] = [];

function dispatchTopmostDialogKeyDown(event: KeyboardEvent) {
  const top = activeDialogStack[activeDialogStack.length - 1];
  top?.onKeyDown(event);
}

export function hasActiveDialog(): boolean {
  return activeDialogStack.length > 0;
}

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return candidates
    .filter((node) => {
      if (node.hasAttribute("disabled") || node.getAttribute("aria-disabled") === "true") {
        return false;
      }
      if (node.closest('[hidden], [aria-hidden="true"], [inert]')) {
        return false;
      }
      if (typeof window !== "undefined") {
        const style = window.getComputedStyle(node);
        if (style.display === "none" || style.visibility === "hidden") {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      if (a === b) return 0;
      return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });
}

export type UseDialogAccessibilityOptions = {
  open: boolean;
  containerRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  lockScroll?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  restoreFocus?: boolean;
};

/**
 * Provides WCAG 2.1 dialog keyboard accessibility:
 * - Reference-counted body scroll lock
 * - Initial focus into the dialog on open
 * - Tab / Shift+Tab focus trapping inside the dialog
 * - Topmost-dialog Escape handling
 * - Focus restoration to the triggering element on close
 */
export function useDialogAccessibility({
  open,
  containerRef,
  onClose,
  lockScroll = true,
  initialFocusRef,
  restoreFocus = true,
}: UseDialogAccessibilityOptions): void {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;

    const dialogId = Symbol("dialog");

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const unlockScroll = lockScroll ? lockBodyScroll() : null;

    const container = containerRef.current;
    if (container && !container.contains(document.activeElement)) {
      const target =
        initialFocusRef?.current ??
        container.querySelector<HTMLElement>("[autofocus]") ??
        getFocusableElements(container)[0] ??
        container;
      if (target === container && !container.hasAttribute("tabindex")) {
        container.setAttribute("tabindex", "-1");
      }
      target.focus({ preventScroll: true });
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        onCloseRef.current();
        return;
      }

      if (event.key === "Tab") {
        const host = containerRef.current;
        if (!host) return;
        const focusables = getFocusableElements(host);
        if (focusables.length === 0) {
          event.preventDefault();
          host.focus({ preventScroll: true });
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const current = document.activeElement as HTMLElement | null;
        if (!current || !host.contains(current)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
          return;
        }
        if (event.shiftKey && current === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && current === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    if (activeDialogStack.length === 0) {
      document.addEventListener("keydown", dispatchTopmostDialogKeyDown);
    }
    activeDialogStack.push({ id: dialogId, onKeyDown: handleKeyDown });

    return () => {
      const idx = activeDialogStack.findIndex((entry) => entry.id === dialogId);
      const wasTopmost = idx >= 0 && idx === activeDialogStack.length - 1;
      if (idx >= 0) activeDialogStack.splice(idx, 1);
      if (activeDialogStack.length === 0) {
        document.removeEventListener("keydown", dispatchTopmostDialogKeyDown);
      }
      unlockScroll?.();
      if (
        restoreFocus &&
        wasTopmost &&
        previouslyFocused &&
        previouslyFocused.isConnected
      ) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [open, containerRef, lockScroll, initialFocusRef, restoreFocus]);
}
