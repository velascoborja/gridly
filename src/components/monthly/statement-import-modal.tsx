"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Loader2,
  Plus,
  RotateCcw,
  Tag as TagIcon,
  Trash2,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TagPicker } from "./tag-picker";
import { sanitizeMoneyExpressionInput } from "@/lib/currency-input";
import {
  computeSelectedStatementSummary,
  isSupportedStatementFilename,
  parseStatementAmountInput,
  STATEMENT_ACCEPT_ATTRIBUTE,
  STATEMENT_MAX_ENTRIES,
  STATEMENT_MAX_FILE_BYTES,
  type ScannedStatementItem,
  type StatementItemKind,
  type StatementScanResult,
  type StatementWarningCode,
} from "@/lib/statement-import";
import { TAG_COLORS } from "@/lib/tags";
import { cn, formatCurrency, formatMonthName } from "@/lib/utils";
import type { AdditionalEntryGroup, MonthData, Tag } from "@/lib/types";

interface StatementImportModalProps {
  month: MonthData;
  year: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  useSheet: boolean;
  tags: Tag[];
  onCreateTag: (name: string, color: string) => Promise<Tag>;
  onImported: (group: AdditionalEntryGroup) => void;
}

interface EditableStatementRow {
  id: string;
  label: string;
  rawDescription: string | null;
  amountText: string;
  date: string | null;
  kind: StatementItemKind;
  selected: boolean;
  outsideTargetMonth: boolean;
  possibleDuplicateOf: string | null;
  note: string | null;
}

type ModalPhase = "upload" | "scanning" | "review";

function formatInitialAmountText(amount: number, locale: string): string {
  const fixed = amount.toFixed(2);
  return locale === "es" ? fixed.replace(".", ",") : fixed;
}

function toEditableRow(item: ScannedStatementItem, locale: string): EditableStatementRow {
  return {
    id: item.id,
    label: item.label,
    rawDescription: item.rawDescription,
    amountText: formatInitialAmountText(item.amount, locale),
    date: item.date,
    kind: item.kind,
    selected: item.selected,
    outsideTargetMonth: item.outsideTargetMonth,
    possibleDuplicateOf: item.possibleDuplicateOf,
    note: item.note,
  };
}

function mapScanErrorKey(code: string | undefined, status: number): string {
  if (status === 429 || code === "monthlyLimitReached") return "errorLimitReached";
  if (status === 413 || code === "file_too_large") return "errorFileTooLarge";
  switch (code) {
    case "empty_file":
      return "errorEmptyFile";
    case "unsupported_format":
      return "errorUnsupportedFormat";
    case "encrypted_file":
      return "errorEncryptedFile";
    case "corrupt_file":
      return "errorCorruptFile";
    case "no_readable_content":
      return "errorNoReadableContent";
    default:
      return "errorScanFailed";
  }
}

function StatementImportWorkspace({
  month,
  useSheet,
  tags,
  onCreateTag,
  onImported,
  onClose,
}: Omit<StatementImportModalProps, "open" | "onOpenChange" | "year"> & {
  onClose: () => void;
}) {
  const t = useTranslations("Monthly.statementImport");
  const tEntries = useTranslations("Monthly.additionalEntries");
  const locale = useLocale();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const manualCounterRef = useRef(0);
  const titleInputId = useId();

  const [phase, setPhase] = useState<ModalPhase>("upload");
  const [isDragging, setIsDragging] = useState(false);
  const [activeFilename, setActiveFilename] = useState<string>("");
  const [scanError, setScanError] = useState<string | null>(null);

  const [sectionTitle, setSectionTitle] = useState("");
  const [sectionTagId, setSectionTagId] = useState<number | null>(null);
  const [scanMeta, setScanMeta] = useState<{
    currency: string;
    reportedTotal: number | null;
    warnings: StatementWarningCode[];
  } | null>(null);
  const [rows, setRows] = useState<EditableStatementRow[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const resetToUpload = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setPhase("upload");
    setScanError(null);
    setSaveError(null);
    setActiveFilename("");
    setRows([]);
    setScanMeta(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, []);

  const startScan = useCallback(
    async (file: File) => {
      setScanError(null);
      setSaveError(null);

      if (file.size === 0) {
        setScanError(t("errorEmptyFile"));
        return;
      }
      if (file.size > STATEMENT_MAX_FILE_BYTES) {
        setScanError(t("errorFileTooLarge"));
        return;
      }
      if (file.name && !isSupportedStatementFilename(file.name)) {
        setScanError(t("errorUnsupportedFormat"));
        return;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setActiveFilename(file.name);
      setPhase("scanning");

      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("locale", locale === "en" ? "en" : "es");

        const response = await fetch(`/api/months/${month.id}/statement-imports/scan`, {
          method: "POST",
          body: formData,
          signal: controller.signal,
        });

        if (!response.ok) {
          let errorCode: string | undefined;
          try {
            const data = (await response.json()) as { error?: string };
            errorCode = data.error;
          } catch {
            errorCode = undefined;
          }
          setPhase("upload");
          setScanError(t(mapScanErrorKey(errorCode, response.status)));
          return;
        }

        const result = (await response.json()) as StatementScanResult;
        setSectionTitle(result.suggestedTitle);
        setSectionTagId(result.suggestedTagId);
        setScanMeta({
          currency: result.currency,
          reportedTotal: result.reportedTotal,
          warnings: result.warnings,
        });
        setRows(result.items.map((item) => toEditableRow(item, locale)));
        setPhase("review");
      } catch (error) {
        if (controller.signal.aborted) {
          setPhase("upload");
          return;
        }
        console.error("Failed to scan statement:", error);
        setPhase("upload");
        setScanError(t("errorScanFailed"));
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [locale, month.id, t]
  );

  const handleFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void startScan(file);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (phase !== "upload") return;
    const file = event.dataTransfer.files?.[0];
    if (file) void startScan(file);
  };

  const parsedRowStates = useMemo(() => {
    return rows.map((row) => {
      const parsedAmount = parseStatementAmountInput(row.amountText);
      const labelValid = row.label.trim().length > 0;
      return {
        id: row.id,
        selected: row.selected,
        labelValid,
        amountValid: parsedAmount.ok,
        amount: parsedAmount.ok ? parsedAmount.value : Number.NaN,
      };
    });
  }, [rows]);

  const parsedById = useMemo(
    () => new Map(parsedRowStates.map((state) => [state.id, state])),
    [parsedRowStates]
  );

  const summary = useMemo(() => {
    const validSelected = parsedRowStates.map((state) => ({
      selected: state.selected,
      amount: state.amountValid ? state.amount : 0,
    }));
    return computeSelectedStatementSummary(validSelected, scanMeta?.reportedTotal ?? null);
  }, [parsedRowStates, scanMeta?.reportedTotal]);

  const hasInvalidSelectedRows = useMemo(
    () => parsedRowStates.some((state) => state.selected && (!state.labelValid || !state.amountValid)),
    [parsedRowStates]
  );

  const allSelected = rows.length > 0 && rows.every((row) => row.selected);
  const selectedTag = useMemo(
    () => (sectionTagId !== null ? tags.find((tag) => tag.id === sectionTagId) ?? null : null),
    [sectionTagId, tags]
  );

  const canConfirm =
    !isSaving &&
    sectionTitle.trim().length > 0 &&
    summary.selectedCount > 0 &&
    summary.selectedCount <= STATEMENT_MAX_ENTRIES &&
    !hasInvalidSelectedRows;

  const updateRow = (id: string, patch: Partial<EditableStatementRow>) => {
    setSaveError(null);
    setRows((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const removeRow = (id: string) => {
    setSaveError(null);
    setRows((prev) => prev.filter((row) => row.id !== id));
  };

  const addManualRow = () => {
    if (rows.length >= STATEMENT_MAX_ENTRIES) return;
    manualCounterRef.current += 1;
    setSaveError(null);
    setRows((prev) => [
      ...prev,
      {
        id: `manual-${manualCounterRef.current}`,
        label: "",
        rawDescription: null,
        amountText: "",
        date: null,
        kind: "expense",
        selected: true,
        outsideTargetMonth: false,
        possibleDuplicateOf: null,
        note: null,
      },
    ]);
  };

  const toggleAllRows = () => {
    const nextSelected = !allSelected;
    setRows((prev) => prev.map((row) => ({ ...row, selected: nextSelected })));
  };

  const handleConfirmImport = async () => {
    if (!canConfirm) return;
    setIsSaving(true);
    setSaveError(null);

    const payloadEntries: Array<{ label: string; amount: number }> = [];
    for (const row of rows) {
      if (!row.selected) continue;
      const state = parsedById.get(row.id);
      if (!state || !state.labelValid || !state.amountValid) {
        setIsSaving(false);
        setSaveError(t("errorInvalidRows"));
        return;
      }
      payloadEntries.push({
        label: row.label.trim(),
        amount: state.amount,
      });
    }

    try {
      const response = await fetch(`/api/months/${month.id}/statement-imports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: sectionTitle.trim(),
          tagId: sectionTagId,
          entries: payloadEntries,
        }),
      });

      if (!response.ok) {
        setSaveError(t("errorSaveFailed"));
        return;
      }

      const data = (await response.json()) as {
        group: { id: number; monthId: number; label: string; isCompleted?: boolean; tagId?: number | null };
        entries: Array<{
          id: number;
          monthId: number;
          type: "expense";
          label: string;
          amount: string | number;
          isRecurring?: boolean;
          isInvestment?: boolean;
          isCompleted?: boolean;
          tagId?: number | null;
        }>;
      };

      const resolvedTag =
        data.group.tagId != null
          ? tags.find((tag) => tag.id === data.group.tagId) ?? selectedTag
          : null;

      const hydratedGroup: AdditionalEntryGroup = {
        id: data.group.id,
        monthId: data.group.monthId,
        label: data.group.label,
        isCompleted: Boolean(data.group.isCompleted),
        tagId: data.group.tagId ?? null,
        tag: resolvedTag,
        entries: data.entries.map((entry) => ({
          id: entry.id,
          monthId: entry.monthId,
          type: "expense",
          label: entry.label,
          amount: typeof entry.amount === "number" ? entry.amount : Number.parseFloat(entry.amount),
          isRecurring: Boolean(entry.isRecurring),
          isInvestment: Boolean(entry.isInvestment),
          isCompleted: Boolean(entry.isCompleted),
          tagId: entry.tagId ?? null,
          tag: resolvedTag,
        })),
      };

      onImported(hydratedGroup);
      onClose();
    } catch {
      setSaveError(t("errorSaveFailed"));
    } finally {
      setIsSaving(false);
    }
  };

  const renderWarningText = (code: StatementWarningCode): string | null => {
    switch (code) {
      case "non_eur_currency":
        return t("warningNonEur", { currency: scanMeta?.currency ?? "—" });
      case "truncated_document":
        return t("warningTruncated");
      case "out_of_month_dates":
        return t("warningOutOfMonth");
      case "possible_duplicates":
        return t("warningDuplicates");
      case "payments_excluded":
        return t("warningPaymentsExcluded");
      case "refunds_included":
        return t("warningRefundsIncluded");
      case "total_mismatch":
        return null; // Displayed directly in the live summary reconciliation strip
    }
  };

  const visibleWarnings = useMemo(() => {
    if (!scanMeta) return [];
    return scanMeta.warnings
      .map((code) => ({ code, text: renderWarningText(code) }))
      .filter((item): item is { code: StatementWarningCode; text: string } => item.text !== null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanMeta, t]);

  const content = (
    <div className="space-y-4">
      {phase === "upload" ? (
        <div className="space-y-3">
          <input
            ref={fileInputRef}
            type="file"
            accept={STATEMENT_ACCEPT_ATTRIBUTE}
            className="sr-only"
            onChange={handleFileInputChange}
          />
          <div
            role="button"
            tabIndex={0}
            aria-label={t("dropzoneAria")}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-5 py-9 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              isDragging
                ? "border-primary bg-primary/5"
                : "border-border bg-muted/25 hover:border-primary/50 hover:bg-muted/40"
            )}
          >
            <FileUp className="size-6 text-muted-foreground" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">{t("dropzoneTitle")}</p>
              <p className="text-xs text-muted-foreground">{t("dropzoneFormats")}</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-2"
              onClick={(event) => {
                event.stopPropagation();
                fileInputRef.current?.click();
              }}
            >
              {t("chooseFile")}
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">{t("privacyNote")}</p>

          {scanError ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/20 bg-destructive/[0.06] px-3 py-2 text-xs text-destructive"
            >
              {scanError}
            </p>
          ) : null}
        </div>
      ) : null}

      {phase === "scanning" ? (
        <div
          className="flex flex-col items-center justify-center gap-3 rounded-lg bg-muted/30 px-5 py-12 text-center"
          aria-live="polite"
          aria-busy="true"
        >
          <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-foreground">{t("scanningTitle")}</p>
            <p className="max-w-sm truncate text-xs text-muted-foreground" title={activeFilename}>
              {activeFilename}
            </p>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={resetToUpload}>
            {t("cancelScan")}
          </Button>
        </div>
      ) : null}

      {phase === "review" ? (
        <div className="space-y-4">
          {/* Section title + section-level tag */}
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <div className="min-w-0 space-y-1.5">
              <label htmlFor={titleInputId} className="block text-xs font-medium text-muted-foreground">
                {t("sectionNameLabel")}
              </label>
              <Input
                id={titleInputId}
                value={sectionTitle}
                onChange={(event) => {
                  setSectionTitle(event.target.value);
                  setSaveError(null);
                }}
                placeholder={t("sectionNamePlaceholder")}
                disabled={isSaving}
                className="h-9"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-muted-foreground">
                {t("sectionTagLabel")}
              </span>
              <div className="flex h-9 items-center">
                <TagPicker
                  tags={tags}
                  value={sectionTagId}
                  onChange={(tagId) => setSectionTagId(tagId)}
                  onCreateTag={onCreateTag}
                  disabled={isSaving}
                  customTrigger={
                    selectedTag && TAG_COLORS[selectedTag.color] ? (
                      <button
                        type="button"
                        className="inline-flex h-9 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        style={{
                          background: TAG_COLORS[selectedTag.color].bg,
                          borderColor: TAG_COLORS[selectedTag.color].border,
                          color: TAG_COLORS[selectedTag.color].text,
                        }}
                      >
                        <span
                          className="size-1.5 rounded-full"
                          style={{ background: TAG_COLORS[selectedTag.color].text }}
                        />
                        <span className="max-w-36 truncate">{selectedTag.name}</span>
                      </button>
                    ) : (
                      <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5">
                        <TagIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                        <span>{tEntries("noTag")}</span>
                      </Button>
                    )
                  }
                />
              </div>
            </div>
          </div>

          {/* Live totals and reported total reconciliation well */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-muted/35 px-3.5 py-2.5">
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-medium text-muted-foreground">
                {t("selectedSummary", { count: summary.selectedCount })}
              </p>
              {scanMeta?.reportedTotal !== null && scanMeta?.reportedTotal !== undefined ? (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {summary.matchesReportedTotal ? (
                    <>
                      <CheckCircle2 className="size-3.5 shrink-0 text-financial-positive" aria-hidden="true" />
                      <span className="text-muted-foreground">
                        {t("matchesReportedTotal", {
                          amount: formatCurrency(scanMeta.reportedTotal, locale),
                        })}
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
                      <span className="text-foreground">
                        {t("mismatchReportedTotal", {
                          reported: formatCurrency(scanMeta.reportedTotal, locale),
                          diff: formatCurrency(Math.abs(summary.differenceFromReported ?? 0), locale),
                        })}
                      </span>
                    </>
                  )}
                </div>
              ) : null}
            </div>
            <p className="text-base font-medium finance-number finance-number-negative">
              {formatCurrency(summary.selectedTotal, locale)}
            </p>
          </div>

          {visibleWarnings.length > 0 ? (
            <div className="space-y-1 rounded-md border border-warning/25 bg-warning/10 px-3 py-2 text-xs text-foreground">
              {visibleWarnings.map(({ code, text }) => (
                <div key={code} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden="true" />
                  <span>{text}</span>
                </div>
              ))}
            </div>
          ) : null}

          {/* Row controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {rows.length > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-muted-foreground"
                  onClick={toggleAllRows}
                  disabled={isSaving}
                >
                  {allSelected ? t("deselectAll") : t("selectAll")}
                </Button>
              ) : null}
              <span className="text-xs text-muted-foreground">
                {t("detectedCount", { count: rows.length })}
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              onClick={addManualRow}
              disabled={isSaving || rows.length >= STATEMENT_MAX_ENTRIES}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              {t("addRow")}
            </Button>
          </div>

          {/* Editable rows */}
          {rows.length === 0 ? (
            <div className="rounded-md border border-dashed border-border/70 bg-muted/20 px-4 py-6 text-center text-sm text-muted-foreground">
              {t("emptyItems")}
            </div>
          ) : (
            <div className="divide-y divide-border/60 rounded-md border border-border/70">
              {rows.map((row) => {
                const state = parsedById.get(row.id);
                const labelInvalid = row.selected && state !== undefined && !state.labelValid;
                const amountInvalid = row.selected && state !== undefined && !state.amountValid;

                return (
                  <div
                    key={row.id}
                    className={cn(
                      "flex flex-col gap-2 px-3 py-2.5 transition-opacity sm:flex-row sm:items-start",
                      !row.selected && "bg-muted/20 opacity-60"
                    )}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(event) => updateRow(row.id, { selected: event.target.checked })}
                        disabled={isSaving}
                        aria-label={t("toggleRowAria", { label: row.label || t("rowPlaceholder") })}
                        className="mt-2.5 size-4 shrink-0 cursor-pointer rounded border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <Input
                          value={row.label}
                          onChange={(event) => updateRow(row.id, { label: event.target.value })}
                          placeholder={t("rowPlaceholder")}
                          aria-label={t("rowConceptAria")}
                          aria-invalid={labelInvalid || undefined}
                          disabled={isSaving}
                          className="h-8 text-sm"
                        />
                        {row.date ||
                        row.rawDescription ||
                        row.note ||
                        row.kind === "payment" ||
                        row.kind === "refund" ||
                        row.outsideTargetMonth ||
                        row.possibleDuplicateOf ? (
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            {row.date ? <span className="finance-number">{row.date}</span> : null}
                            {row.kind === "payment" ? (
                              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                                {t("badgePayment")}
                              </span>
                            ) : null}
                            {row.kind === "refund" ? (
                              <span className="rounded-full bg-financial-positive/10 px-2 py-0.5 text-xs font-medium text-financial-positive">
                                {t("badgeRefund")}
                              </span>
                            ) : null}
                            {row.outsideTargetMonth ? (
                              <span className="rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-foreground">
                                {t("badgeOtherMonth")}
                              </span>
                            ) : null}
                            {row.possibleDuplicateOf ? (
                              <span className="rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-foreground">
                                {t("badgeDuplicate", { existing: row.possibleDuplicateOf })}
                              </span>
                            ) : null}
                            {row.rawDescription ? (
                              <span className="max-w-full truncate" title={row.rawDescription}>
                                {row.rawDescription}
                              </span>
                            ) : null}
                            {row.note ? <span>{row.note}</span> : null}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center justify-end gap-1.5 pl-6 sm:pl-0">
                      <div className="relative w-28">
                        <Input
                          value={row.amountText}
                          onChange={(event) =>
                            updateRow(row.id, {
                              amountText: sanitizeMoneyExpressionInput(event.target.value),
                            })
                          }
                          placeholder="0,00"
                          inputMode="text"
                          autoComplete="off"
                          aria-label={t("rowAmountAria")}
                          aria-invalid={amountInvalid || undefined}
                          disabled={isSaving}
                          className="h-8 pr-6 text-right text-sm finance-number"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-xs text-muted-foreground"
                        >
                          €
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        className="text-muted-foreground hover:text-destructive"
                        aria-label={t("removeRowAria", { label: row.label || t("rowPlaceholder") })}
                        onClick={() => removeRow(row.id)}
                        disabled={isSaving}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {saveError ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/20 bg-destructive/[0.06] px-3 py-2 text-xs text-destructive"
            >
              {saveError}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  const footer =
    phase === "review" ? (
      <div className="flex flex-col-reverse gap-2 border-t border-border/60 bg-muted/20 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between md:px-6">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={resetToUpload}
          disabled={isSaving}
          className="gap-1.5"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          {t("uploadAnother")}
        </Button>
        <Button type="button" onClick={handleConfirmImport} disabled={!canConfirm}>
          {isSaving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          {isSaving
            ? t("importing")
            : t("confirmImport", {
                count: summary.selectedCount,
                total: formatCurrency(summary.selectedTotal, locale),
              })}
        </Button>
      </div>
    ) : null;

  if (useSheet) {
    return (
      <>
        <SheetBody>
          <div className="pt-4 pb-6">{content}</div>
        </SheetBody>
        {footer}
      </>
    );
  }

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 md:px-6">{content}</div>
      {footer}
    </>
  );
}

export function StatementImportModal({
  month,
  year,
  open,
  onOpenChange,
  useSheet,
  tags,
  onCreateTag,
  onImported,
}: StatementImportModalProps) {
  const t = useTranslations("Monthly.statementImport");
  const locale = useLocale();
  const title = t("title", { month: formatMonthName(month.month, locale), year });
  const description = t("description");

  if (useSheet) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent closeLabel={t("closeAria")}>
          <SheetHeader>
            <SheetTitle className="first-letter:uppercase">{title}</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>
          {open ? (
            <StatementImportWorkspace
              key={month.id}
              month={month}
              useSheet
              tags={tags}
              onCreateTag={onCreateTag}
              onImported={onImported}
              onClose={() => onOpenChange(false)}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-xl md:max-w-3xl">
        <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <DialogHeader className="shrink-0 border-b border-border/50 px-5 pt-5 pr-14 pb-4 md:px-6 md:pt-5 md:pr-16 md:pb-4">
            <DialogTitle className="first-letter:uppercase">{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {open ? (
            <StatementImportWorkspace
              key={month.id}
              month={month}
              useSheet={false}
              tags={tags}
              onCreateTag={onCreateTag}
              onImported={onImported}
              onClose={() => onOpenChange(false)}
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
