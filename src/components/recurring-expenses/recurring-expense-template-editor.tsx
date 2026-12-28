"use client";

import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { RecurringExpenseInput } from "@/lib/recurring-expenses";
import { isValidRecurringExpenseAmount } from "@/lib/recurring-expenses";
import { cn } from "@/lib/utils";

interface Props {
  entries: RecurringExpenseInput[];
  onChange: (entries: RecurringExpenseInput[]) => void;
  disabled?: boolean;
  title: string;
  description: string;
  showCurrencySuffix?: boolean;
}

export function RecurringExpenseTemplateEditor({
  entries,
  onChange,
  disabled = false,
  title,
  description,
  showCurrencySuffix = false,
}: Props) {
  const t = useTranslations("RecurringExpenses.editor");

  const updateEntry = (index: number, patch: Partial<RecurringExpenseInput>) => {
    onChange(entries.map((entry, entryIndex) => entryIndex === index ? { ...entry, ...patch } : entry));
  };

  const removeEntry = (index: number) => {
    onChange(entries.filter((_, entryIndex) => entryIndex !== index));
  };

  return (
    <section className="rounded-lg border border-border/70 bg-muted/20 p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-sm font-medium text-foreground">{title}</h3>
          <p className="text-sm leading-6 text-muted-foreground">{description}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => onChange([...entries, { id: null, label: "", amount: 0 }])}
          className="shrink-0 border-primary/20 bg-background/80 text-primary hover:bg-primary/[0.06]"
        >
          <Plus className="h-3.5 w-3.5" />
          {t("add")}
        </Button>
      </div>

      <div className="mt-4 space-y-2">
        {entries.length === 0 ? (
          <div className="rounded-md border border-dashed border-border/70 bg-background/50 px-3 py-3 text-sm text-muted-foreground">
            {t("empty")}
          </div>
        ) : null}

        {entries.map((entry, index) => (
          <div key={entry.id ?? `new-${index}`} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
            <Input
              value={entry.label}
              placeholder={t("labelPlaceholder")}
              disabled={disabled}
              onChange={(event) => updateEntry(index, { label: event.target.value })}
              className="h-10 text-sm"
            />
            <div className="relative">
              <Input
                value={entry.amount === 0 ? "" : String(entry.amount)}
                placeholder="0.00"
                inputMode="decimal"
                min={0}
                disabled={disabled}
                onChange={(event) => {
                  const amount = parseFloat(event.target.value.replace(/€/g, "").replace(",", "."));
                  updateEntry(index, { amount: Number.isNaN(amount) ? 0 : amount });
                }}
                aria-invalid={!isValidRecurringExpenseAmount(entry.amount) || undefined}
                aria-describedby={!isValidRecurringExpenseAmount(entry.amount) ? `recurring-amount-error-${index}` : undefined}
                className={cn("h-10 text-right text-sm finance-number", showCurrencySuffix && "pr-8")}
              />
              {showCurrencySuffix ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground"
                >
                  €
                </span>
              ) : null}
              {!isValidRecurringExpenseAmount(entry.amount) ? (
                <p id={`recurring-amount-error-${index}`} role="alert" className="mt-1 text-xs text-destructive">
                  {t("amountInvalid")}
                </p>
              ) : null}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={disabled}
              onClick={() => removeEntry(index)}
              aria-label={t("remove")}
              className="h-10 w-full text-muted-foreground hover:text-destructive sm:w-10"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>
    </section>
  );
}
