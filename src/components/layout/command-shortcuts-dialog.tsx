"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Keyboard } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Dialog, DialogOverlay, DialogPortal } from "@/components/ui/dialog";
import {
  COMMAND_HOLD_DELAY_MS,
  getAvailableShortcutGroups,
  getPrimaryModifierLabel,
  isMacUserAgent,
  transitionCommandHoldOnKeyDown,
  transitionCommandHoldOnKeyUp,
  transitionCommandHoldOnTimer,
  type CommandHoldState,
  type ShortcutAvailabilityContext,
} from "@/lib/keyboard-shortcuts";

interface Props {
  context: ShortcutAvailabilityContext;
  suppressed?: boolean;
}

function getIsMacSnapshot(): boolean {
  return isMacUserAgent(navigator.userAgent);
}

function subscribeToPlatform(): () => void {
  return () => {};
}

function isEditableElement(target: Element | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

function hasOtherOpenDialog(): boolean {
  return Boolean(
    document.querySelector(
      '[role="dialog"]:not([data-command-shortcuts-dialog]), [role="alertdialog"]'
    )
  );
}

export function CommandShortcutsDialog({ context, suppressed = false }: Props) {
  const t = useTranslations("KeyboardShortcuts");
  const isMac = useSyncExternalStore(subscribeToPlatform, getIsMacSnapshot, () => true);
  const mod = getPrimaryModifierLabel(isMac);

  const [open, setOpen] = useState(false);
  const holdStateRef = useRef<CommandHoldState>("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressedRef = useRef(suppressed);

  useEffect(() => {
    suppressedRef.current = suppressed;
  }, [suppressed]);

  const groups = useMemo(
    () => getAvailableShortcutGroups(context, mod),
    [context, mod]
  );

  const clearHoldTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const dismiss = useCallback(() => {
    clearHoldTimer();
    holdStateRef.current = "idle";
    setOpen(false);
  }, [clearHoldTimer]);

  useEffect(() => {
    if (groups.length === 0) return;

    function handleKeyDown(event: KeyboardEvent) {
      const nextState = transitionCommandHoldOnKeyDown(holdStateRef.current, event, {
        isMac,
        isTyping: isEditableElement(document.activeElement),
        hasOpenDialog: suppressedRef.current || hasOtherOpenDialog(),
      });

      if (nextState === holdStateRef.current) return;

      clearHoldTimer();
      holdStateRef.current = nextState;

      if (nextState === "pending") {
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          const afterTimer = transitionCommandHoldOnTimer(holdStateRef.current, {
            isTyping: isEditableElement(document.activeElement),
            hasOpenDialog: suppressedRef.current || hasOtherOpenDialog(),
          });
          holdStateRef.current = afterTimer;
          setOpen(afterTimer === "open");
        }, COMMAND_HOLD_DELAY_MS);
        return;
      }

      if (nextState === "idle") {
        setOpen(false);
      }
    }

    function handleKeyUp(event: KeyboardEvent) {
      const nextState = transitionCommandHoldOnKeyUp(holdStateRef.current, event, isMac);
      if (nextState === holdStateRef.current) return;

      clearHoldTimer();
      holdStateRef.current = nextState;
      if (nextState === "idle") {
        setOpen(false);
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState !== "visible") {
        dismiss();
      }
    }

    window.addEventListener("keydown", handleKeyDown, { capture: true });
    window.addEventListener("keyup", handleKeyUp, { capture: true });
    window.addEventListener("blur", dismiss);
    window.addEventListener("pointerdown", dismiss, { capture: true });
    window.addEventListener("wheel", dismiss, { passive: true });
    window.addEventListener("contextmenu", dismiss);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearHoldTimer();
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      window.removeEventListener("keyup", handleKeyUp, { capture: true });
      window.removeEventListener("blur", dismiss);
      window.removeEventListener("pointerdown", dismiss, { capture: true });
      window.removeEventListener("wheel", dismiss);
      window.removeEventListener("contextmenu", dismiss);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isMac, groups.length, clearHoldTimer, dismiss]);

  if (!open || groups.length === 0) return null;

  return (
    <Dialog
      open
      modal={false}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) dismiss();
      }}
    >
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Popup
          data-command-shortcuts-dialog=""
          initialFocus={false}
          finalFocus={false}
          className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-border/70 bg-popover text-popover-foreground shadow-floating ring-1 ring-foreground/10 outline-none duration-150 motion-reduce:duration-0 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
        >
          <div className="border-b border-border/70 px-5 py-4">
            <div className="flex items-center gap-2">
              <Keyboard className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <DialogPrimitive.Title className="font-heading text-base font-medium leading-none text-foreground">
                {t("overlayTitle")}
              </DialogPrimitive.Title>
            </div>
            <DialogPrimitive.Description className="mt-1.5 text-xs text-muted-foreground">
              {t("overlayDescription")}
            </DialogPrimitive.Description>
          </div>

          <div className="space-y-4 px-5 py-4">
            {groups.map((group) => (
              <section key={group.groupKey} className="space-y-1.5">
                <h3 className="text-xs font-medium text-muted-foreground">
                  {t(group.groupKey)}
                </h3>
                <div className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
                  {group.shortcuts.map((shortcut) => (
                    <div
                      key={shortcut.id}
                      className="flex items-center justify-between gap-3 rounded-md py-1.5"
                    >
                      <span className="min-w-0 text-sm text-foreground">
                        {t(shortcut.id)}
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        {shortcut.keys.map((key, index) => (
                          <kbd
                            key={`${shortcut.id}-${index}`}
                            className="inline-flex min-w-6 items-center justify-center rounded-sm border border-b-2 border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground/80 shadow-sm"
                          >
                            {key}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>

          <div className="border-t border-border/70 bg-muted/40 px-5 py-2.5 text-xs text-muted-foreground">
            {t("overlayHint", { mod })}
          </div>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  );
}
