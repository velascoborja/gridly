"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { CalendarArrowUp, FileUp, FolderInput, FolderPlus, Loader2, Plus, Repeat, Tag as TagIcon, Trash2, TrendingUp } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { AdditionalEntryGroupRow } from "./additional-entry-group-row";
import { EntryFormRow, EntryFormSelectorItem, EntryFormSelectorList } from "./entry-form-row";
import { EntryHeightTransition } from "./entry-height-transition";
import { TagPickerContent } from "./tag-picker";
import { CompletionLockButton, CompletionLockIcon } from "./completion-lock-button";
import { sortAdditionalEntriesDesc, sumAdditionalEntries } from "@/lib/additional-entries";
import { parseMoneyExpression } from "@/lib/currency-input";
import { TAG_COLORS } from "@/lib/tags";
import { cn, formatCurrency, formatMonthName } from "@/lib/utils";
import type { AdditionalEntry, AdditionalEntryGroup, Tag } from "@/lib/types";

const NO_GROUPS: AdditionalEntryGroup[] = [];
type EntryEditFocusTarget = "label" | "amount";
type TemporalContext = "past" | "current" | "future";

type MonthMoveTarget = {
  id: number;
  month: number;
};

interface Props {
  tags: Tag[];
  onCreateTag: (name: string, color: string) => Promise<Tag>;
  monthId: number;
  type: "income" | "expense";
  entries: AdditionalEntry[];
  onEntriesChange: (entries: AdditionalEntry[]) => void;
  groups?: AdditionalEntryGroup[];
  onGroupsChange?: (groups: AdditionalEntryGroup[]) => void;
  onEntryGroupChanged?: (entry: AdditionalEntry, toGroupId: number | null) => void;
  readOnly?: boolean;
  temporalContext?: TemporalContext;
  title: string;
  movingEntryId?: number | null;
  movingGroupId?: number | null;
  moveTargets?: MonthMoveTarget[];
  onEntryMoveToMonth?: (entry: AdditionalEntry, targetMonthId: number) => void;
  onGroupMoveToMonth?: (group: AdditionalEntryGroup, targetMonthId: number) => void;
  onEntryDragStart?: (entry: AdditionalEntry) => void;
  onGroupDragStart?: (group: AdditionalEntryGroup) => void;
  onEntryDragEnd?: () => void;
  onGroupDragEnd?: () => void;
  highlightId?: string | null;
  openAddFormRef?: { current: (() => void) | null };
  openAddGroupFormRef?: { current: (() => void) | null };
  toggleAllGroupsRef?: { current: (() => void) | null };
  onOpenStatementImport?: () => void;
}

export function AdditionalEntriesCard({
  tags,
  onCreateTag: handleCreateTag,
  monthId,
  type,
  entries,
  onEntriesChange,
  groups = NO_GROUPS,
  onGroupsChange,
  onEntryGroupChanged,
  readOnly = false,
  temporalContext = "current",
  title,
  movingEntryId = null,
  movingGroupId = null,
  moveTargets = [],
  onEntryMoveToMonth,
  onGroupMoveToMonth,
  onEntryDragStart,
  onGroupDragStart,
  onEntryDragEnd,
  onGroupDragEnd,
  highlightId = null,
  openAddFormRef,
  openAddGroupFormRef,
  toggleAllGroupsRef,
  onOpenStatementImport,
}: Props) {
  const t = useTranslations("Monthly.additionalEntries");
  const tOverview = useTranslations("Monthly.overview");
  const common = useTranslations("Common");
  const locale = useLocale();
  const [addingFormOpen, setAddingFormOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [newLabel, setNewLabel] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [newAmountError, setNewAmountError] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editFocusTarget, setEditFocusTarget] = useState<EntryEditFocusTarget>("label");
  const [editLabel, setEditLabel] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editAmountError, setEditAmountError] = useState(false);
  const [addingGroupOpen, setAddingGroupOpen] = useState(false);
  const [isAddingGroup, setIsAddingGroup] = useState(false);
  const [newGroupLabel, setNewGroupLabel] = useState("");
  const [movingToGroupId, setMovingToGroupId] = useState<number | null>(null);
  const [draggedUngroupedExpense, setDraggedUngroupedExpense] = useState<AdditionalEntry | null>(null);
  const [dropPendingGroupId, setDropPendingGroupId] = useState<number | null>(null);
  const [moveToGroupError, setMoveToGroupError] = useState<string | null>(null);
  const [newRecurring, setNewRecurring] = useState(false);
  const [editRecurring, setEditRecurring] = useState(false);
  const [newInvestment, setNewInvestment] = useState(false);
  const [editInvestment, setEditInvestment] = useState(false);
  const [newSaveError, setNewSaveError] = useState(false);
  const [editSaveError, setEditSaveError] = useState(false);
  const [newTagId, setNewTagId] = useState<number | null>(null);
  const [editTagId, setEditTagId] = useState<number | null>(null);
  const [completionSavingId, setCompletionSavingId] = useState<number | null>(null);
  const [completionConfirmationId, setCompletionConfirmationId] = useState<number | null>(null);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const [groupCollapsedState, setGroupCollapsedState] = useState<Record<number, boolean>>(
    () => Object.fromEntries(groups.map(g => [g.id, true]))
  );
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const groupCollapsedStateRef = useRef(groupCollapsedState);
  groupCollapsedStateRef.current = groupCollapsedState;

  useEffect(() => {
    setGroupCollapsedState(prev =>
      Object.fromEntries(groups.map(g => [g.id, g.id in prev ? prev[g.id] : true]))
    );
  }, [groups]);

  useEffect(() => {
    if (!toggleAllGroupsRef) return;
    toggleAllGroupsRef.current = () => {
      const currentGroups = groupsRef.current;
      if (currentGroups.length === 0) return;
      const currentState = groupCollapsedStateRef.current;
      const allExpanded = currentGroups.every(g => currentState[g.id] === false);
      setGroupCollapsedState(Object.fromEntries(currentGroups.map(g => [g.id, allExpanded])));
    };
    return () => { toggleAllGroupsRef.current = null; };
  }, [toggleAllGroupsRef]);

  useEffect(() => {
    if (!openAddFormRef) return;
    openAddFormRef.current = readOnly ? null : () => setAddingFormOpen(true);
    return () => { openAddFormRef.current = null; };
  }, [openAddFormRef, readOnly]);

  useEffect(() => {
    if (!openAddGroupFormRef) return;
    openAddGroupFormRef.current = readOnly ? null : () => setAddingGroupOpen(true);
    return () => { openAddGroupFormRef.current = null; };
  }, [openAddGroupFormRef, readOnly]);

  const sortedEntries = [
    ...sortAdditionalEntriesDesc(entries.filter((e) => e.isRecurring)),
    ...sortAdditionalEntriesDesc(entries.filter((e) => !e.isRecurring)),
  ];
  const sortedGroups = [...groups].sort(
    (a, b) => sumAdditionalEntries(b.entries) - sumAdditionalEntries(a.entries)
  );
  const groupedTotal = groups.reduce((sum, g) => sum + sumAdditionalEntries(g.entries), 0);
  const entriesTotal = sumAdditionalEntries(entries) + groupedTotal;

  const closeAddForm = () => {
    setAddingFormOpen(false);
    setNewLabel("");
    setNewAmount("");
    setNewAmountError(false);
    setNewRecurring(false);
    setNewInvestment(false);
    setNewSaveError(false);
    setNewTagId(null);
  };

  const openEditForm = (entry: AdditionalEntry, focusTarget: EntryEditFocusTarget = "label") => {
    if (completionSavingId === entry.id || completionConfirmationId !== null) return;
    setEditingId(entry.id);
    setEditFocusTarget(focusTarget);
    setEditLabel(entry.label);
    setEditAmount(String(entry.amount));
    setEditAmountError(false);
    setEditRecurring(entry.isRecurring);
    setEditInvestment(entry.isInvestment);
    setEditSaveError(false);
    setEditTagId(entry.tagId);
  };

  const canMoveEntry = (entry: AdditionalEntry) =>
    !readOnly && !entry.isCompleted && completionSavingId !== entry.id && completionConfirmationId === null && editingId !== entry.id && deletingId !== entry.id && savingId !== entry.id && movingEntryId !== entry.id && movingToGroupId === null;

  const handleDragStart = (event: React.DragEvent<HTMLDivElement>, entry: AdditionalEntry) => {
    if (!canMoveEntry(entry)) {
      event.preventDefault();
      return;
    }

    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(entry.id));
    if (type === "expense") setDraggedUngroupedExpense(entry);
    setMoveToGroupError(null);
    onEntryDragStart?.(entry);
  };

  const handleDragEnd = () => {
    setDraggedUngroupedExpense(null);
    onEntryDragEnd?.();
  };

  const getAmountPreview = (value: string) => {
    const parsed = parseMoneyExpression(value);
    return parsed.ok && parsed.isExpression ? `= ${formatCurrency(parsed.value, locale)}` : null;
  };

  const parseEntryAmount = (value: string, onInvalid: () => void): number | null => {
    const parsed = parseMoneyExpression(value);
    if (!parsed.ok) {
      onInvalid();
      return null;
    }

    return parsed.value;
  };

  const newAmountPreview = getAmountPreview(newAmount);
  const editAmountPreview = getAmountPreview(editAmount);

  const handleAdd = async () => {
    if (isAdding) return;
    const amount = parseEntryAmount(newAmount, () => setNewAmountError(true));
    if (!newLabel.trim() || amount === null) return;

    setNewAmountError(false);
    setNewSaveError(false);
    setIsAdding(true);
    try {
      const res = await fetch(`/api/months/${monthId}/entries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, label: newLabel.trim(), amount, isRecurring: newRecurring, tagId: newTagId, isInvestment: type === "expense" && newInvestment }),
      });
      if (!res.ok) throw new Error("entry save failed");
      const raw = await res.json();
      const entry: AdditionalEntry = {
        ...raw,
        amount: parseFloat(raw.amount),
        isCompleted: raw.isCompleted ?? false,
        tagId: raw.tagId ?? null,
        tag: resolveTag(raw.tagId ?? null),
      };
      onEntriesChange(sortAdditionalEntriesDesc([...entriesRef.current, entry]));
      closeAddForm();
    } catch {
      setNewSaveError(true);
    } finally {
      setIsAdding(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (deletingId === id) return;

    setDeletingId(id);
    try {
      const res = await fetch(`/api/months/${monthId}/entries/${id}`, { method: "DELETE" });
      if (!res.ok) return;
      onEntriesChange(sortAdditionalEntriesDesc(entries.filter((e) => e.id !== id)));
    } finally {
      setDeletingId(null);
    }
  };

  const handleEdit = async (id: number) => {
    if (savingId === id) return;
    const amount = parseEntryAmount(editAmount, () => setEditAmountError(true));
    if (!editLabel.trim() || amount === null) return;

    setEditAmountError(false);
    setEditSaveError(false);
    setSavingId(id);
    try {
      const body: Record<string, unknown> = { label: editLabel.trim(), amount, isRecurring: editRecurring, tagId: editTagId, isInvestment: type === "expense" && editInvestment };

      const res = await fetch(`/api/months/${monthId}/entries/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("entry save failed");
      const updated = await res.json();
      const updatedEntry: AdditionalEntry = {
        ...updated,
        amount: parseFloat(updated.amount),
        tagId: updated.tagId ?? null,
        tag: resolveTag(updated.tagId ?? null),
      };

      onEntriesChange(
        sortAdditionalEntriesDesc(
          entriesRef.current.map((e) => e.id === id ? updatedEntry : e)
        )
      );
      setEditingId(null);
    } catch {
      setEditSaveError(true);
    } finally {
      setSavingId(null);
    }
  };

  const handleCompletionToggle = async (entry: AdditionalEntry) => {
    if (completionSavingId !== null || completionConfirmationId !== null) return;

    const nextCompleted = !entry.isCompleted;
    setCompletionError(null);
    setCompletionSavingId(entry.id);
    if (nextCompleted) setEditingId(null);
    onEntriesChange(entriesRef.current.map((item) =>
      item.id === entry.id ? { ...item, isCompleted: nextCompleted } : item
    ));

    try {
      const res = await fetch(`/api/months/${monthId}/entries/${entry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isCompleted: nextCompleted }),
      });
      if (!res.ok) throw new Error("completion update failed");

      const raw = await res.json();
      onEntriesChange(entriesRef.current.map((item) => item.id === entry.id ? {
        ...item,
        ...raw,
        amount: parseFloat(raw.amount),
        isCompleted: raw.isCompleted,
        tagId: raw.tagId ?? null,
        tag: resolveTag(raw.tagId ?? null),
      } : item));
      setCompletionConfirmationId(entry.id);
    } catch {
      onEntriesChange(entriesRef.current.map((item) =>
        item.id === entry.id ? { ...item, isCompleted: entry.isCompleted } : item
      ));
      if (nextCompleted) setEditingId(entry.id);
      setCompletionError(t("completionError"));
    } finally {
      setCompletionSavingId(null);
    }
  };

  const handleMoveToGroup = async (
    entry: AdditionalEntry,
    toGroupId: number | null,
    source: "menu" | "drop" = "menu"
  ) => {
    if (movingToGroupId === entry.id) return;
    if (toGroupId !== null && entry.isInvestment) {
      setMoveToGroupError(t("investmentGroupBlocked"));
      return;
    }

    setMoveToGroupError(null);
    setMovingToGroupId(entry.id);
    if (source === "drop") {
      setDropPendingGroupId(toGroupId);
      setDraggedUngroupedExpense(null);
    }
    try {
      const res = await fetch(`/api/months/${monthId}/entries/${entry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId: toGroupId }),
      });
      if (!res.ok) throw new Error("group move failed");
      const updated = await res.json();
      const updatedEntry: AdditionalEntry = {
        ...updated,
        amount: parseFloat(updated.amount),
        tagId: updated.tagId ?? null,
        tag: resolveTag(updated.tagId ?? null),
      };

      onEntriesChange(sortAdditionalEntriesDesc(entries.filter((e) => e.id !== entry.id)));
      onEntryGroupChanged?.(updatedEntry, toGroupId);
    } catch {
      setMoveToGroupError(t("moveToGroupError"));
    } finally {
      setMovingToGroupId(null);
      setDropPendingGroupId(null);
    }
  };

  const resolveTag = (tagId: number | null): Tag | null =>
    tagId != null ? (tags.find((t) => t.id === tagId) ?? null) : null;

  const handleAddGroup = async () => {
    if (isAddingGroup) return;
    const label = newGroupLabel.trim();
    if (!label) return;
    setIsAddingGroup(true);
    try {
      const res = await fetch(`/api/months/${monthId}/entry-groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label }),
      });
      if (!res.ok) return;
      const group = await res.json();
      const newGroup: AdditionalEntryGroup = { id: group.id, monthId: group.monthId, label: group.label, isCompleted: group.isCompleted ?? false, tagId: group.tagId ?? null, tag: group.tag ?? null, entries: [] };
      onGroupsChange?.([...groups, newGroup]);
      setAddingGroupOpen(false);
      setNewGroupLabel("");
    } finally {
      setIsAddingGroup(false);
    }
  };

  return (
    <Card
      size="sm"
      className={cn(
        "transition-[border-color,background-color,box-shadow] duration-300",
        temporalContext === "past"
          ? "border-month-past/20 bg-month-past/[0.04]"
          : temporalContext === "future"
            ? "border-dashed border-month-future/35 bg-month-future/[0.03]"
            : "border-border/70 bg-card/95"
      )}
    >
      <CardHeader className="pb-3">
        <div className="flex min-w-0 items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <CardTitle className="text-sm font-medium">{title}</CardTitle>
              {temporalContext !== "current" ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 text-xs font-medium",
                    temporalContext === "past"
                      ? "text-muted-foreground"
                      : "text-month-future"
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-1.5 rounded-full",
                      temporalContext === "past"
                        ? "bg-month-past/50"
                        : "bg-month-future/70"
                    )}
                  />
                  {tOverview(temporalContext === "past" ? "pastMonth" : "futureMonth")}
                </span>
              ) : null}
            </div>
            <CardDescription>
              {t(type === "income" ? "descriptionIncome" : "descriptionExpense")}
            </CardDescription>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-xs font-medium text-muted-foreground">
              {t("total")}
            </p>
            <p className={`text-sm font-medium finance-number ${type === "income" ? "finance-number-positive" : "finance-number-negative"}`}>
              {formatCurrency(entriesTotal, locale)}
            </p>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2.5">
        <div className="@container">
          {!readOnly && !addingFormOpen && !addingGroupOpen ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pb-1">
              <button
                className={cn(
                  "inline-flex items-center rounded-md text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground",
                  type === "expense" && onOpenStatementImport
                    ? "size-7 justify-center border border-border/70 bg-muted/35 text-foreground @sm:size-auto @sm:justify-start @sm:gap-2 @sm:border-0 @sm:bg-transparent @sm:text-muted-foreground"
                    : "gap-2"
                )}
                aria-label={t("addEntry")}
                title={type === "expense" && onOpenStatementImport ? t("addEntry") : undefined}
                onClick={() => setAddingFormOpen(true)}
                type="button"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className={type === "expense" && onOpenStatementImport ? "hidden @sm:inline" : undefined}>
                  {t("addEntry")}
                </span>
              </button>
              {type === "expense" && (
                <>
                  <div aria-hidden="true" className="h-3.5 w-px shrink-0 bg-border" />
                  <button
                    className="inline-flex items-center gap-1.5 rounded-md text-xs font-medium whitespace-nowrap text-muted-foreground/70 transition-colors hover:text-muted-foreground"
                    onClick={() => setAddingGroupOpen(true)}
                    type="button"
                  >
                    <FolderPlus className="h-3 w-3 shrink-0" aria-hidden="true" /> {t("addGroup")}
                  </button>
                  {onOpenStatementImport ? (
                    <>
                      <div aria-hidden="true" className="h-3.5 w-px shrink-0 bg-border" />
                      <button
                        className="inline-flex items-center gap-1.5 rounded-md text-xs font-medium whitespace-nowrap text-muted-foreground/70 transition-colors hover:text-muted-foreground"
                        onClick={onOpenStatementImport}
                        type="button"
                      >
                        <FileUp className="h-3 w-3 shrink-0" aria-hidden="true" /> {t("importStatement")}
                      </button>
                    </>
                  ) : null}
                </>
              )}
            </div>
          ) : null}

          {!readOnly && addingFormOpen ? (
            <div className="rounded-md border border-border/70 bg-muted/20 p-1.5" aria-busy={isAdding}>
              <EntryFormRow
                labelValue={newLabel}
                onLabelChange={setNewLabel}
                labelPlaceholder={t("descriptionPlaceholder")}
                amountValue={newAmount}
                onAmountChange={(value) => {
                  setNewAmount(value);
                  setNewAmountError(false);
                }}
                amountMode="expression"
                amountPreview={newAmountPreview}
                amountError={newAmountError ? t("amountExpressionInvalid") : null}
                amountPlaceholder="0.00"
                onSave={handleAdd}
                onCancel={closeAddForm}
                disabled={isAdding}
                isSaving={isAdding}
                saveLabel={t("add")}
                savingLabel={t("adding")}
                cancelLabel={t("cancel")}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleAdd();
                  if (e.key === "Escape" && !isAdding) closeAddForm();
                }}
                autoFocus
                actions={[
                  ...(type === "expense" ? [{
                    id: "tag" as const,
                    kind: "selector" as const,
                    label: t("tagButton"),
                    icon: <TagIcon className="h-3.5 w-3.5" />,
                    active: newTagId !== null,
                    disabled: isAdding,
                    renderPanel: ({ close }: { close: () => void }) => (
                      <TagPickerContent
                        tags={tags}
                        value={newTagId}
                        onChange={setNewTagId}
                        onCreateTag={handleCreateTag}
                        disabled={isAdding}
                        onClose={close}
                      />
                    ),
                  }] : []),
                  {
                    id: "recurring",
                    kind: "command",
                    label: t(newRecurring ? "recurringActive" : "recurringToggle"),
                    icon: <Repeat className="h-3.5 w-3.5" />,
                    active: newRecurring,
                    disabled: isAdding,
                    onSelect: () => setNewRecurring((value) => !value),
                  },
                  ...(type === "expense" ? [{
                    id: "investment" as const,
                    kind: "command" as const,
                    label: t(newInvestment ? "investmentActive" : "investmentToggle"),
                    icon: <TrendingUp className="h-3.5 w-3.5" />,
                    active: newInvestment,
                    disabled: isAdding,
                    onSelect: () => setNewInvestment((value) => !value),
                  }] : []),
                ]}
              />
              {newSaveError ? <p role="alert" className="px-2 pb-1 text-xs text-destructive">{t("entrySaveError")}</p> : null}
            </div>
          ) : null}

          {!readOnly && type === "expense" && addingGroupOpen ? (
            <div className="rounded-md border border-border/70 bg-muted/20 p-1.5" aria-busy={isAddingGroup}>
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
                <Input
                  className="h-9 min-w-0 text-sm"
                  placeholder={t("groupNamePlaceholder")}
                  value={newGroupLabel}
                  onChange={(e) => setNewGroupLabel(e.target.value)}
                  disabled={isAddingGroup}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleAddGroup();
                    if (e.key === "Escape" && !isAddingGroup) { setAddingGroupOpen(false); setNewGroupLabel(""); }
                  }}
                  autoFocus
                />
                <Button size="sm" className="h-9 w-full px-3 sm:w-auto" onClick={handleAddGroup} disabled={isAddingGroup}>
                  {isAddingGroup ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  {isAddingGroup ? t("addingGroup") : t("add")}
                </Button>
                <Button size="sm" variant="ghost" className="h-9 w-full px-3 sm:w-auto" onClick={() => { setAddingGroupOpen(false); setNewGroupLabel(""); }} disabled={isAddingGroup}>
                  {t("cancel")}
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        {completionError ? (
          <p
            role="alert"
            className="rounded-md border border-destructive/20 bg-destructive/[0.06] px-2.5 py-2 text-xs text-destructive"
          >
            {completionError}
          </p>
        ) : null}

        {moveToGroupError ? (
          <p
            role="alert"
            className="rounded-md border border-destructive/20 bg-destructive/[0.06] px-2.5 py-2 text-xs text-destructive"
          >
            {moveToGroupError}
          </p>
        ) : null}

        {type === "expense" && groups.length > 0 && (
          <div className="flex flex-col gap-2">
            {sortedGroups.map((group) => (
              <AdditionalEntryGroupRow
                key={group.id}
                monthId={monthId}
                group={group}
                allGroups={groups}
                moveTargets={moveTargets}
                movingGroupId={movingGroupId}
                onGroupUpdate={(updated) =>
                  onGroupsChange?.(groups.map((g) => (g.id === updated.id ? updated : g)))
                }
                onGroupDelete={(groupId) =>
                  onGroupsChange?.(groups.filter((g) => g.id !== groupId))
                }
                onGroupMoveToMonth={onGroupMoveToMonth}
                onGroupDragStart={onGroupDragStart}
                onGroupDragEnd={onGroupDragEnd}
                onEntryGroupChanged={onEntryGroupChanged ?? (() => {})}
                draggedUngroupedExpense={draggedUngroupedExpense?.isInvestment ? null : draggedUngroupedExpense}
                dropPending={dropPendingGroupId === group.id}
                onUngroupedExpenseDrop={(entry) => {
                  void handleMoveToGroup(entry, group.id, "drop");
                }}
                readOnly={readOnly}
                highlightId={highlightId}
                collapsed={groupCollapsedState[group.id] ?? true}
                onCollapsedChange={(v) => setGroupCollapsedState(prev => ({ ...prev, [group.id]: v }))}
                tags={tags}
                onCreateTag={handleCreateTag}
              />
            ))}
          </div>
        )}

        {type === "expense" && groups.length > 0 && sortedEntries.length > 0 ? (
          <div
            aria-hidden="true"
            className="expense-group-divider mx-3 h-px shrink-0"
          />
        ) : null}

        <div className="flex flex-col gap-2">
          {sortedEntries.length === 0 && groups.length === 0 && (readOnly || !addingFormOpen) && (
            <div className="rounded-md border border-dashed border-border/70 bg-muted/20 px-3 py-3 text-sm text-muted-foreground">
              {t("noEntries")}
            </div>
          )}
          {sortedEntries.map((entry) => {
            const displayTag = resolveTag(entry.tagId) ?? entry.tag;
            const completionPending = completionSavingId === entry.id;
            const completionConfirming = completionConfirmationId === entry.id;
            const isEditing = !readOnly && editingId === entry.id;
            const investmentBadge = entry.isInvestment ? (
              <span
                className="inline-flex max-w-full shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-xs font-medium leading-none text-primary"
                title={t("investmentBadge")}
              >
                <TrendingUp className="size-3 shrink-0" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">{t("investmentBadge")}</span>
              </span>
            ) : null;
            return (
              <EntryHeightTransition
                key={entry.id}
                stateKey={isEditing ? "editing" : "resting"}
              >
                {isEditing ? (
                  <div className="rounded-md border border-border/70 bg-muted/20 p-1.5">
                <EntryFormRow
                  labelValue={editLabel}
                  onLabelChange={setEditLabel}
                  amountValue={editAmount}
                  onAmountChange={(value) => {
                    setEditAmount(value);
                    setEditAmountError(false);
                  }}
                  amountMode="expression"
                  amountPreview={editAmountPreview}
                  amountError={editAmountError ? t("amountExpressionInvalid") : null}
                  onSave={() => handleEdit(entry.id)}
                  onCancel={() => {
                    setEditingId(null);
                    setEditAmountError(false);
                  }}
                  disabled={savingId === entry.id || movingToGroupId === entry.id || movingEntryId === entry.id || completionPending}
                  fieldsDisabled={entry.isCompleted || completionPending}
                  saveDisabled={entry.isCompleted || completionPending || savingId === entry.id || movingToGroupId === entry.id || movingEntryId === entry.id}
                  showSaveAction={!entry.isCompleted && !completionPending}
                  isSaving={savingId === entry.id}
                  saveLabel={common("save")}
                  savingLabel={t("saving")}
                  cancelLabel={entry.isCompleted ? t("exit") : t("cancel")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleEdit(entry.id);
                    if (e.key === "Escape" && savingId !== entry.id) {
                      setEditingId(null);
                      setEditAmountError(false);
                    }
                  }}
                  autoFocus={entry.isCompleted ? false : editFocusTarget}
                  actions={[
                    ...(type === "expense" && !entry.isCompleted && !completionPending ? [{
                      id: "tag" as const,
                      kind: "selector" as const,
                      label: t("tagButton"),
                      icon: <TagIcon className="h-3.5 w-3.5" />,
                      active: editTagId !== null,
                      disabled: savingId === entry.id || movingToGroupId === entry.id || movingEntryId === entry.id,
                      renderPanel: ({ close }: { close: () => void }) => (
                        <TagPickerContent
                          tags={tags}
                          value={editTagId}
                          onChange={setEditTagId}
                          onCreateTag={handleCreateTag}
                          onClose={close}
                        />
                      ),
                    }] : []),
                    ...(!entry.isCompleted && !completionPending ? [{
                      id: "recurring" as const,
                      kind: "command" as const,
                      label: t(editRecurring ? "recurringActive" : "recurringToggle"),
                      icon: <Repeat className="h-3.5 w-3.5" />,
                      active: editRecurring,
                      disabled: savingId === entry.id || movingToGroupId === entry.id || movingEntryId === entry.id,
                      onSelect: () => setEditRecurring((value) => !value),
                    }] : []),
                    ...(type === "expense" && !entry.isCompleted && !completionPending ? [{
                      id: "investment" as const,
                      kind: "command" as const,
                      label: t(editInvestment ? "investmentActive" : "investmentToggle"),
                      icon: <TrendingUp className="h-3.5 w-3.5" />,
                      active: editInvestment,
                      disabled: savingId === entry.id || movingToGroupId === entry.id || movingEntryId === entry.id,
                      onSelect: () => setEditInvestment((value) => !value),
                    }] : []),
                    {
                      id: "completion",
                      kind: "command",
                      label: t(entry.isCompleted ? "reopen" : "markCompleted"),
                      icon: <CompletionLockIcon completed={entry.isCompleted} />,
                      active: entry.isCompleted,
                      activeTone: "success",
                      pending: completionPending,
                      disabled: savingId === entry.id || movingToGroupId === entry.id || movingEntryId === entry.id || (completionSavingId !== null && !completionPending),
                      onSelect: () => handleCompletionToggle(entry),
                    },
                    ...(!entry.isCompleted && !completionPending && onEntryMoveToMonth && moveTargets.length > 0 ? [{
                      id: "month" as const,
                      kind: "selector" as const,
                      label: t("moveToMonth"),
                      icon: <CalendarArrowUp className="h-3.5 w-3.5" />,
                      pending: movingEntryId === entry.id,
                      disabled: savingId === entry.id || movingToGroupId === entry.id || movingEntryId === entry.id,
                      renderPanel: ({ close }: { close: () => void }) => (
                        <EntryFormSelectorList>
                          {moveTargets.map((target) => (
                            <EntryFormSelectorItem
                              key={target.id}
                              selected={target.id === monthId}
                              onSelect={() => {
                                onEntryMoveToMonth(entry, target.id);
                                close();
                              }}
                            >
                              <span className="capitalize">{formatMonthName(target.month, locale)}</span>
                            </EntryFormSelectorItem>
                          ))}
                        </EntryFormSelectorList>
                      ),
                    }] : []),
                    ...(!entry.isCompleted && !completionPending && type === "expense" && groups.length > 0 ? [{
                      id: "group" as const,
                      kind: "selector" as const,
                      label: t(entry.isInvestment || editInvestment ? "investmentGroupBlocked" : "moveToGroup"),
                      icon: <FolderInput className="h-3.5 w-3.5" />,
                      pending: movingToGroupId === entry.id,
                      disabled: entry.isInvestment || editInvestment || savingId === entry.id || movingToGroupId === entry.id || movingEntryId === entry.id,
                      renderPanel: ({ close }: { close: () => void }) => (
                        <EntryFormSelectorList>
                          <EntryFormSelectorItem selected disabled onSelect={() => {}}>{t("noGroup")}</EntryFormSelectorItem>
                          {groups.map((targetGroup) => (
                            <EntryFormSelectorItem
                              key={targetGroup.id}
                              onSelect={async () => {
                                await handleMoveToGroup(entry, targetGroup.id);
                                close();
                              }}
                            >
                              {targetGroup.label}
                            </EntryFormSelectorItem>
                          ))}
                        </EntryFormSelectorList>
                      ),
                    }] : []),
                  ]}
                />
                {editSaveError ? <p role="alert" className="px-2 pb-1 text-xs text-destructive">{t("entrySaveError")}</p> : null}
                {groups.length > 0 && (entry.isInvestment || editInvestment) ? (
                  <p className="px-2 pb-1 text-xs text-muted-foreground">{t("investmentGroupBlocked")}</p>
                ) : null}
              </div>
            ) : (
              <div
                data-highlight-id={`entry-${entry.id}`}
                aria-busy={movingToGroupId === entry.id}
                draggable={canMoveEntry(entry)}
                onDragStart={(event) => handleDragStart(event, entry)}
                onDragEnd={handleDragEnd}
                className={cn(
                  "min-h-10 rounded-lg border border-transparent px-2 py-1.5 transition-[border-color,background-color,box-shadow,opacity] duration-150 hover:border-border/70 hover:bg-muted/40",
                  entry.isCompleted && "border-financial-positive/10 bg-muted/45 hover:border-financial-positive/15 hover:bg-muted/55",
                  canMoveEntry(entry) && "cursor-grab active:cursor-grabbing",
                  (deletingId === entry.id || movingEntryId === entry.id) && "pointer-events-none opacity-60",
                  highlightId === `entry-${entry.id}` && "animate-entry-highlight"
                )}
              >
                <div className="flex min-w-0 items-center justify-between gap-2">
                  {readOnly || completionPending || completionConfirming ? (
                    <span className={cn(
                      "min-w-0 flex-1 truncate text-left text-sm font-medium text-foreground",
                      entry.isCompleted && "text-muted-foreground/65"
                    )} title={entry.label}>
                      <span className={cn("flex min-w-0 items-center gap-1.5", entry.isInvestment && "sm:flex-wrap")}>
                        <span className="truncate">{entry.label}</span>
                        {investmentBadge}
                        {displayTag && TAG_COLORS[displayTag.color] && (
                          <span
                            className="shrink-0 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium leading-none"
                            style={{
                              background: TAG_COLORS[displayTag.color].bg,
                              borderColor: TAG_COLORS[displayTag.color].border,
                              color: TAG_COLORS[displayTag.color].text,
                            }}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ background: TAG_COLORS[displayTag.color].text }}
                            />
                            <span className="hidden sm:inline">{displayTag.name}</span>
                          </span>
                        )}
                        {entry.isRecurring && (
                          <>
                            {displayTag && (
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary sm:hidden"
                                title={t("recurringBadge")}
                              />
                            )}
                            <span className={cn(
                              "shrink-0 rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-xs font-medium leading-none text-primary",
                              displayTag && "hidden sm:inline-block"
                            )}>
                              {t("recurringBadge")}
                            </span>
                          </>
                        )}
                      </span>
                    </span>
                  ) : (
                    <button
                      className={cn(
                        "min-w-0 flex-1 truncate text-left text-sm font-medium text-foreground transition-colors hover:text-primary focus-visible:text-primary",
                        entry.isCompleted && "text-muted-foreground/65"
                      )}
                      onClick={() => openEditForm(entry, "label")}
                      type="button"
                      aria-label={`${t("edit")} ${entry.label}`}
                      title={entry.label}
                      disabled={deletingId === entry.id}
                    >
                      <span className={cn("flex min-w-0 items-center gap-1.5", entry.isInvestment && "sm:flex-wrap")}>
                        <span className="truncate">{entry.label}</span>
                        {investmentBadge}
                        {displayTag && TAG_COLORS[displayTag.color] && (
                          <span
                            className="shrink-0 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium leading-none"
                            style={{
                              background: TAG_COLORS[displayTag.color].bg,
                              borderColor: TAG_COLORS[displayTag.color].border,
                              color: TAG_COLORS[displayTag.color].text,
                            }}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ background: TAG_COLORS[displayTag.color].text }}
                            />
                            <span className="hidden sm:inline">{displayTag.name}</span>
                          </span>
                        )}
                        {entry.isRecurring && (
                          <>
                            {displayTag && (
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary sm:hidden"
                                title={t("recurringBadge")}
                              />
                            )}
                            <span className={cn(
                              "shrink-0 rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-xs font-medium leading-none text-primary",
                              displayTag && "hidden sm:inline-block"
                            )}>
                              {t("recurringBadge")}
                            </span>
                          </>
                        )}
                      </span>
                    </button>
                  )}
                  <div className="flex shrink-0 items-center gap-1.5">
                    {movingToGroupId === entry.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
                    ) : null}
                    {readOnly || completionPending || completionConfirming ? (
                      <span className={cn(
                        "inline-flex h-7 items-center whitespace-nowrap rounded-md px-2 text-sm font-medium finance-number",
                        entry.isCompleted && "text-muted-foreground/65"
                      )}>
                        {formatCurrency(entry.amount, locale)}
                      </span>
                    ) : (
                      <button
                        className={cn(
                          "whitespace-nowrap rounded-md px-2 py-1 text-sm font-medium finance-number text-foreground transition-colors hover:bg-background hover:text-primary",
                          entry.isCompleted && "text-muted-foreground/65"
                        )}
                        onClick={() => openEditForm(entry, "amount")}
                        type="button"
                        aria-label={`${t("edit")} ${entry.label}`}
                        disabled={deletingId === entry.id}
                      >
                        {formatCurrency(entry.amount, locale)}
                      </button>
                    )}
                    {!readOnly && !entry.isCompleted && !completionPending && !completionConfirming ? (
                      <AlertDialog>
                        <AlertDialogTrigger
                          render={
                            <Button
                              size="icon-xs"
                              variant="ghost"
                              className="text-muted-foreground hover:text-destructive"
                              aria-label={`${t("delete")} ${entry.label}`}
                              disabled={deletingId === entry.id}
                            >
                              {deletingId === entry.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                            </Button>
                          }
                        />
                        <AlertDialogContent size="sm">
                          <AlertDialogHeader>
                            <AlertDialogTitle>{t("confirmDeleteTitle")}</AlertDialogTitle>
                            <AlertDialogDescription>
                              {t("confirmDeleteDescription", { label: entry.label })}
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel variant="ghost" disabled={deletingId === entry.id}>{t("cancel")}</AlertDialogCancel>
                            <AlertDialogAction variant="destructive" onClick={() => handleDelete(entry.id)} disabled={deletingId === entry.id}>
                              {deletingId === entry.id ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                              {deletingId === entry.id ? t("deleting") : t("confirmDeleteAction")}
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    ) : !readOnly && (entry.isCompleted || completionPending || completionConfirming) ? (
                      <CompletionLockButton
                        completed={entry.isCompleted || completionPending}
                        pending={completionPending}
                        animateConfirmation={completionConfirming}
                        onConfirmationAnimationEnd={() => setCompletionConfirmationId(null)}
                        disabled={
                          savingId === entry.id
                          || movingToGroupId === entry.id
                          || movingEntryId === entry.id
                          || (completionSavingId !== null && !completionPending)
                        }
                        onToggle={() => void handleCompletionToggle(entry)}
                        completeLabel={t("markCompleted")}
                        reopenLabel={t("reopen")}
                        className="h-6 w-6"
                      />
                    ) : null}
                  </div>
                </div>
              </div>
                )}
              </EntryHeightTransition>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
