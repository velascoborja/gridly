export const COMMAND_HOLD_DELAY_MS = 600;

export type PrimaryModifierKey = "Meta" | "Control";
export type PrimaryModifierLabel = "⌘" | "Ctrl";

export type ShortcutGroupKey = "groupGlobal" | "groupMonthNav" | "groupEntries";

export type ShortcutActionKey =
  | "openSearch"
  | "openAssistant"
  | "viewMonths"
  | "viewYears"
  | "viewEvolution"
  | "openMonthNavigation"
  | "prevMonth"
  | "nextMonth"
  | "goToCurrentMonth"
  | "addExpense"
  | "addIncome"
  | "createGroup"
  | "toggleGroups"
  | "toggleFixed";

export interface ShortcutDefinition {
  id: ShortcutActionKey;
  keys: string[];
}

export interface ShortcutGroupDefinition {
  groupKey: ShortcutGroupKey;
  shortcuts: ShortcutDefinition[];
}

export type AppShellView = "overview" | "summary" | "movements" | "settings" | "evolution";

export interface ShortcutAvailabilityContext {
  view: AppShellView;
  inYearContext: boolean;
  assistantEnabled: boolean;
  isHistoricalYearSelected: boolean;
  canJumpToCurrentMonth: boolean;
  canStepPrevMonth?: boolean;
  canStepNextMonth?: boolean;
  hasExpenseGroups?: boolean;
  readOnly?: boolean;
}

export type CommandHoldState = "idle" | "pending" | "open";

export interface ModifierKeyEventLike {
  key: string;
  repeat?: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export interface CommandHoldContext {
  isMac: boolean;
  isTyping: boolean;
  hasOpenDialog: boolean;
}

export function isMacUserAgent(userAgent: string): boolean {
  return userAgent.includes("Mac");
}

export function getPrimaryModifierKey(isMac: boolean): PrimaryModifierKey {
  return isMac ? "Meta" : "Control";
}

export function getPrimaryModifierLabel(isMac: boolean): PrimaryModifierLabel {
  return isMac ? "⌘" : "Ctrl";
}

function isPrimaryModifierPressed(event: ModifierKeyEventLike, isMac: boolean): boolean {
  return isMac ? event.metaKey : event.ctrlKey;
}

function hasOtherModifierPressed(event: ModifierKeyEventLike, isMac: boolean): boolean {
  const oppositePrimary = isMac ? event.ctrlKey : event.metaKey;
  return event.shiftKey || event.altKey || oppositePrimary;
}

export function transitionCommandHoldOnKeyDown(
  state: CommandHoldState,
  event: ModifierKeyEventLike,
  context: CommandHoldContext,
): CommandHoldState {
  const primaryKey = getPrimaryModifierKey(context.isMac);

  if (state === "idle") {
    if (event.key !== primaryKey) return "idle";
    if (event.repeat) return "idle";
    if (context.isTyping || context.hasOpenDialog) return "idle";
    if (hasOtherModifierPressed(event, context.isMac)) return "idle";
    return "pending";
  }

  if (state === "pending") {
    if (event.key === primaryKey && event.repeat) {
      return "pending";
    }
    return "idle";
  }

  // state === "open"
  if (event.key === primaryKey && event.repeat) {
    return "open";
  }

  if (event.key === "Shift" && isPrimaryModifierPressed(event, context.isMac)) {
    return "open";
  }

  return "idle";
}

export function transitionCommandHoldOnKeyUp(
  state: CommandHoldState,
  event: ModifierKeyEventLike,
  isMac: boolean,
): CommandHoldState {
  if (state === "idle") return "idle";

  const primaryKey = getPrimaryModifierKey(isMac);
  if (event.key === primaryKey || !isPrimaryModifierPressed(event, isMac)) {
    return "idle";
  }

  return state;
}

export function transitionCommandHoldOnTimer(
  state: CommandHoldState,
  context: Pick<CommandHoldContext, "isTyping" | "hasOpenDialog">,
): CommandHoldState {
  if (state !== "pending") return state;
  if (context.isTyping || context.hasOpenDialog) return "idle";
  return "open";
}

export function getAvailableShortcutGroups(
  context: ShortcutAvailabilityContext,
  mod: string,
): ShortcutGroupDefinition[] {
  const isMonthOverview = context.inYearContext && context.view === "overview";
  const canEditEntries = isMonthOverview && !context.readOnly;
  const canStepPrev = isMonthOverview && (context.canStepPrevMonth ?? true);
  const canStepNext = isMonthOverview && (context.canStepNextMonth ?? true);
  const canToggleGroups = isMonthOverview && (context.hasExpenseGroups ?? true);

  const groups: ShortcutGroupDefinition[] = [
    {
      groupKey: "groupGlobal",
      shortcuts: [
        ...(context.inYearContext
          ? [{ id: "openSearch" as const, keys: [mod, "K"] }]
          : []),
        ...(context.assistantEnabled
          ? [{ id: "openAssistant" as const, keys: [mod, "J"] }]
          : []),
        ...(!context.isHistoricalYearSelected
          ? [
              { id: "viewMonths" as const, keys: [mod, "1"] },
              { id: "viewYears" as const, keys: [mod, "2"] },
            ]
          : []),
        { id: "viewEvolution", keys: [mod, "3"] },
      ],
    },
    {
      groupKey: "groupMonthNav",
      shortcuts: [
        ...(context.inYearContext
          ? [{ id: "openMonthNavigation" as const, keys: [mod, "⇧", "K"] }]
          : []),
        ...(canStepPrev
          ? [{ id: "prevMonth" as const, keys: [mod, "⇧", "←"] }]
          : []),
        ...(canStepNext
          ? [{ id: "nextMonth" as const, keys: [mod, "⇧", "→"] }]
          : []),
        ...(context.inYearContext && context.canJumpToCurrentMonth
          ? [{ id: "goToCurrentMonth" as const, keys: [mod, "B"] }]
          : []),
      ],
    },
    {
      groupKey: "groupEntries",
      shortcuts: [
        ...(canEditEntries
          ? [
              { id: "addExpense" as const, keys: [mod, "⇧", "E"] },
              { id: "addIncome" as const, keys: [mod, "⇧", "I"] },
              { id: "createGroup" as const, keys: [mod, "⇧", "G"] },
            ]
          : []),
        ...(canToggleGroups
          ? [{ id: "toggleGroups" as const, keys: [mod, "⇧", "."] }]
          : []),
        ...(isMonthOverview
          ? [{ id: "toggleFixed" as const, keys: [mod, "."] }]
          : []),
      ],
    },
  ];

  return groups.filter((group) => group.shortcuts.length > 0);
}
