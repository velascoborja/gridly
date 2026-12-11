import test from "node:test";
import assert from "node:assert/strict";
import {
  COMMAND_HOLD_DELAY_MS,
  getAvailableShortcutGroups,
  getPrimaryModifierKey,
  getPrimaryModifierLabel,
  isMacUserAgent,
  transitionCommandHoldOnKeyDown,
  transitionCommandHoldOnKeyUp,
  transitionCommandHoldOnTimer,
  type ModifierKeyEventLike,
} from "./keyboard-shortcuts.ts";

function makeKeyEvent(
  key: string,
  overrides: Partial<ModifierKeyEventLike> = {},
): ModifierKeyEventLike {
  return {
    key,
    repeat: false,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    ...overrides,
  };
}

test("platform helpers detect macOS and primary modifier", () => {
  assert.strictEqual(COMMAND_HOLD_DELAY_MS, 600);
  assert.strictEqual(isMacUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"), true);
  assert.strictEqual(isMacUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), false);
  assert.strictEqual(getPrimaryModifierKey(true), "Meta");
  assert.strictEqual(getPrimaryModifierKey(false), "Control");
  assert.strictEqual(getPrimaryModifierLabel(true), "⌘");
  assert.strictEqual(getPrimaryModifierLabel(false), "Ctrl");
});

test("hold state machine arms on primary modifier alone and opens on timer", () => {
  const macContext = { isMac: true, isTyping: false, hasOpenDialog: false };

  const pending = transitionCommandHoldOnKeyDown(
    "idle",
    makeKeyEvent("Meta", { metaKey: true }),
    macContext,
  );
  assert.strictEqual(pending, "pending");

  // Repeated Meta keydown while held keeps it pending
  const stillPending = transitionCommandHoldOnKeyDown(
    pending,
    makeKeyEvent("Meta", { metaKey: true, repeat: true }),
    macContext,
  );
  assert.strictEqual(stillPending, "pending");

  // Timer firing opens the dialog
  const open = transitionCommandHoldOnTimer(stillPending, {
    isTyping: false,
    hasOpenDialog: false,
  });
  assert.strictEqual(open, "open");

  // Releasing Meta closes the dialog
  const closed = transitionCommandHoldOnKeyUp(
    open,
    makeKeyEvent("Meta", { metaKey: false }),
    true,
  );
  assert.strictEqual(closed, "idle");
});

test("hold state machine supports Ctrl on non-Mac and ignores opposite modifier", () => {
  const winContext = { isMac: false, isTyping: false, hasOpenDialog: false };

  assert.strictEqual(
    transitionCommandHoldOnKeyDown("idle", makeKeyEvent("Meta", { metaKey: true }), winContext),
    "idle",
  );
  assert.strictEqual(
    transitionCommandHoldOnKeyDown(
      "idle",
      makeKeyEvent("Control", { ctrlKey: true }),
      winContext,
    ),
    "pending",
  );
});

test("pressing any other key while pending cancels the hold", () => {
  const macContext = { isMac: true, isTyping: false, hasOpenDialog: false };

  assert.strictEqual(
    transitionCommandHoldOnKeyDown(
      "pending",
      makeKeyEvent("k", { metaKey: true }),
      macContext,
    ),
    "idle",
  );

  // Even pressing Shift before the hold delay elapses cancels opening
  assert.strictEqual(
    transitionCommandHoldOnKeyDown(
      "pending",
      makeKeyEvent("Shift", { metaKey: true, shiftKey: true }),
      macContext,
    ),
    "idle",
  );
});

test("while open, Shift stays open for Cmd+Shift combos and action keys close the dialog", () => {
  const macContext = { isMac: true, isTyping: false, hasOpenDialog: false };

  // Pressing Shift while still holding Meta keeps the dialog visible
  assert.strictEqual(
    transitionCommandHoldOnKeyDown(
      "open",
      makeKeyEvent("Shift", { metaKey: true, shiftKey: true }),
      macContext,
    ),
    "open",
  );

  // Releasing Shift while still holding Meta keeps it open
  assert.strictEqual(
    transitionCommandHoldOnKeyUp(
      "open",
      makeKeyEvent("Shift", { metaKey: true, shiftKey: false }),
      true,
    ),
    "open",
  );

  // Pressing a command key closes the dialog immediately so the shortcut can execute
  assert.strictEqual(
    transitionCommandHoldOnKeyDown(
      "open",
      makeKeyEvent("e", { metaKey: true, shiftKey: true }),
      macContext,
    ),
    "idle",
  );

  // Pressing Escape closes the dialog
  assert.strictEqual(
    transitionCommandHoldOnKeyDown(
      "open",
      makeKeyEvent("Escape", { metaKey: true }),
      macContext,
    ),
    "idle",
  );
});

test("hold state machine suppresses when typing, when another dialog is open, or on repeat from idle", () => {
  assert.strictEqual(
    transitionCommandHoldOnKeyDown("idle", makeKeyEvent("Meta", { metaKey: true }), {
      isMac: true,
      isTyping: true,
      hasOpenDialog: false,
    }),
    "idle",
  );

  assert.strictEqual(
    transitionCommandHoldOnKeyDown("idle", makeKeyEvent("Meta", { metaKey: true }), {
      isMac: true,
      isTyping: false,
      hasOpenDialog: true,
    }),
    "idle",
  );

  assert.strictEqual(
    transitionCommandHoldOnKeyDown(
      "idle",
      makeKeyEvent("Meta", { metaKey: true, repeat: true }),
      { isMac: true, isTyping: false, hasOpenDialog: false },
    ),
    "idle",
  );

  assert.strictEqual(
    transitionCommandHoldOnTimer("pending", { isTyping: false, hasOpenDialog: true }),
    "idle",
  );
});

test("getAvailableShortcutGroups returns all 14 shortcuts on full month overview", () => {
  const groups = getAvailableShortcutGroups(
    {
      view: "overview",
      inYearContext: true,
      assistantEnabled: true,
      isHistoricalYearSelected: false,
      canJumpToCurrentMonth: true,
      canStepPrevMonth: true,
      canStepNextMonth: true,
      hasExpenseGroups: true,
      readOnly: false,
    },
    "⌘",
  );

  assert.deepStrictEqual(
    groups.map((g) => g.groupKey),
    ["groupGlobal", "groupMonthNav", "groupEntries"],
  );
  assert.deepStrictEqual(
    groups.flatMap((g) => g.shortcuts.map((s) => s.id)),
    [
      "openSearch",
      "openAssistant",
      "viewMonths",
      "viewYears",
      "viewEvolution",
      "openMonthNavigation",
      "prevMonth",
      "nextMonth",
      "goToCurrentMonth",
      "addExpense",
      "addIncome",
      "createGroup",
      "toggleGroups",
      "toggleFixed",
    ],
  );
});

test("getAvailableShortcutGroups filters shortcuts on annual summary view", () => {
  const groups = getAvailableShortcutGroups(
    {
      view: "summary",
      inYearContext: true,
      assistantEnabled: false,
      isHistoricalYearSelected: false,
      canJumpToCurrentMonth: true,
    },
    "⌘",
  );

  assert.deepStrictEqual(
    groups.map((g) => g.groupKey),
    ["groupGlobal", "groupMonthNav"],
  );
  assert.deepStrictEqual(
    groups[0].shortcuts.map((s) => s.id),
    ["openSearch", "viewMonths", "viewYears", "viewEvolution"],
  );
  assert.deepStrictEqual(
    groups[1].shortcuts.map((s) => s.id),
    ["openMonthNavigation", "goToCurrentMonth"],
  );
});

test("getAvailableShortcutGroups filters shortcuts on standalone pages and historical years", () => {
  const evolutionGroups = getAvailableShortcutGroups(
    {
      view: "evolution",
      inYearContext: false,
      assistantEnabled: true,
      isHistoricalYearSelected: true,
      canJumpToCurrentMonth: false,
    },
    "Ctrl",
  );

  assert.deepStrictEqual(
    evolutionGroups.map((g) => g.groupKey),
    ["groupGlobal"],
  );
  assert.deepStrictEqual(
    evolutionGroups[0].shortcuts.map((s) => s.id),
    ["openAssistant", "viewEvolution"],
  );
  assert.deepStrictEqual(evolutionGroups[0].shortcuts[0].keys, ["Ctrl", "J"]);
});

test("getAvailableShortcutGroups omits unavailable boundary, group, and read-only actions", () => {
  const groups = getAvailableShortcutGroups(
    {
      view: "overview",
      inYearContext: true,
      assistantEnabled: false,
      isHistoricalYearSelected: false,
      canJumpToCurrentMonth: false,
      canStepPrevMonth: false,
      canStepNextMonth: true,
      hasExpenseGroups: false,
      readOnly: true,
    },
    "⌘",
  );

  assert.deepStrictEqual(
    groups.flatMap((g) => g.shortcuts.map((s) => s.id)),
    [
      "openSearch",
      "viewMonths",
      "viewYears",
      "viewEvolution",
      "openMonthNavigation",
      "nextMonth",
      "toggleFixed",
    ],
  );
});
