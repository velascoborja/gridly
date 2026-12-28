"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Loader2, Save, Tag as TagIcon, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { TAG_COLORS, TAG_COLOR_KEYS } from "@/lib/tags";
import type { Tag } from "@/lib/types";

interface TagDraft {
  name: string;
  color: string;
}

function createDrafts(tags: Tag[]): Record<number, TagDraft> {
  return tags.reduce<Record<number, TagDraft>>((drafts, tag) => {
    drafts[tag.id] = { name: tag.name, color: tag.color };
    return drafts;
  }, {});
}

function hasTagChanged(tag: Tag, draft: TagDraft | undefined) {
  if (!draft) return false;
  return tag.name !== draft.name.trim() || tag.color !== draft.color;
}

export function TagManagerCard() {
  const t = useTranslations("Settings.tags");
  const router = useRouter();
  const [tags, setTags] = useState<Tag[]>([]);
  const [drafts, setDrafts] = useState<Record<number, TagDraft>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [savingTagId, setSavingTagId] = useState<number | null>(null);
  const [deletingTagId, setDeletingTagId] = useState<number | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<Tag | null>(null);
  const [expandedColorTagId, setExpandedColorTagId] = useState<number | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function loadTags() {
      setIsLoading(true);
      setLoadError("");
      try {
        const response = await fetch("/api/tags");
        if (!response.ok) {
          throw new Error(`Failed to fetch tags: ${response.status}`);
        }
        const payload = (await response.json()) as Tag[];
        if (!isMounted) return;
        setTags(payload);
        setDrafts(createDrafts(payload));
      } catch (error) {
        console.error("Failed to load tags:", error);
        if (isMounted) {
          setLoadError(t("loadError"));
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    void loadTags();

    return () => {
      isMounted = false;
    };
  }, [t]);

  function updateDraft(tagId: number, patch: Partial<TagDraft>) {
    setDrafts((current) => ({
      ...current,
      [tagId]: {
        ...current[tagId],
        ...patch,
      },
    }));
  }

  async function handleSave(tag: Tag) {
    const draft = drafts[tag.id];
    if (!draft || !hasTagChanged(tag, draft) || !(draft.name.trim().length > 0)) {
      return;
    }

    setActionError("");
    setSavingTagId(tag.id);
    try {
      const response = await fetch(`/api/tags/${tag.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: draft.name.trim(), color: draft.color }),
      });

      if (!response.ok) {
        throw new Error(`Failed to update tag: ${response.status}`);
      }

      const updated = (await response.json()) as Tag;
      setTags((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setDrafts((current) => ({
        ...current,
        [updated.id]: { name: updated.name, color: updated.color },
      }));
    } catch (error) {
      console.error("Failed to save tag:", error);
      setActionError(t("saveError"));
    } finally {
      setSavingTagId(null);
    }
  }

  async function handleDeleteConfirmed() {
    if (!deleteCandidate) return;

    setActionError("");
    setDeletingTagId(deleteCandidate.id);
    try {
      const response = await fetch(`/api/tags/${deleteCandidate.id}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error(`Failed to delete tag: ${response.status}`);
      }

      setTags((current) => current.filter((tag) => tag.id !== deleteCandidate.id));
      setDrafts((current) => {
        const next = { ...current };
        delete next[deleteCandidate.id];
        return next;
      });
      setDeleteCandidate(null);
      router.refresh();
    } catch (error) {
      console.error("Failed to delete tag:", error);
      setActionError(t("deleteError"));
    } finally {
      setDeletingTagId(null);
    }
  }

  return (
    <Card className="gap-0 border-border bg-card py-0 shadow-sm">
      <CardHeader className="gap-3 border-b border-border/70 py-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <TagIcon className="size-4 text-primary" aria-hidden="true" />
              <CardTitle>{t("title")}</CardTitle>
            </div>
            <CardDescription>{t("description")}</CardDescription>
          </div>
          <span className="inline-flex w-fit items-center rounded-full border border-border bg-muted/50 px-2.5 py-0.5 text-xs font-medium text-muted-foreground finance-number">
            {t("count", { count: tags.length })}
          </span>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-5 pb-5">
        {loadError ? (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/[0.04] p-3 text-sm text-destructive" role="alert">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        ) : null}

        {actionError ? (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/[0.04] p-3 text-sm text-destructive" role="alert">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        ) : null}

        {isLoading ? (
          <div className="space-y-3" aria-busy="true" role="status">
            <span className="sr-only">{t("loading")}</span>
            {[1, 2, 3].map((row) => (
              <div key={row} className="grid gap-3 py-2 sm:grid-cols-[minmax(7rem,12rem)_1fr_auto] sm:items-center">
                <Skeleton className="h-9 w-full" />
                <div className="flex items-center justify-center gap-1.5">
                  {[1, 2, 3, 4, 5, 6].map((dot) => (
                    <Skeleton key={dot} className="size-3.5 rounded-full" />
                  ))}
                </div>
                <div className="hidden items-center justify-end gap-2 sm:flex">
                  <Skeleton className="h-8 w-20" />
                  <Skeleton className="size-8" />
                </div>
              </div>
            ))}
          </div>
        ) : tags.length === 0 && !loadError ? (
          <div className="rounded-md border border-dashed border-border bg-muted/35 p-5 text-sm text-muted-foreground">
            <p>{t("empty")}</p>
          </div>
        ) : (
          <div className="divide-y divide-border/70">
            {tags.map((tag) => {
              const draft = drafts[tag.id];
              const isSaving = savingTagId === tag.id;
              const isDeleting = deletingTagId === tag.id;
              const isRowPending = isSaving || isDeleting;
              const canSave = Boolean(
                draft && hasTagChanged(tag, draft) && draft.name.trim().length > 0 && !isRowPending
              );

              return (
                <div
                  key={tag.id}
                  className={cn(
                    "grid py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(7rem,12rem)_1fr_auto] sm:items-center sm:gap-2",
                    expandedColorTagId === tag.id && "gap-3"
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2 sm:max-w-48">
                    <label className="sr-only" htmlFor={`tag-name-${tag.id}`}>
                      {t("nameLabel")}
                    </label>
                    <Input
                      id={`tag-name-${tag.id}`}
                      value={draft?.name ?? tag.name}
                      onChange={(event) => updateDraft(tag.id, { name: event.target.value })}
                      disabled={isRowPending}
                      aria-invalid={draft ? draft.name.trim().length === 0 : false}
                      className="h-9 rounded-md bg-background text-sm font-medium"
                    />
                    <button
                      type="button"
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-md border bg-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:hidden",
                        isRowPending ? "cursor-not-allowed opacity-60" : ""
                      )}
                      style={{ borderColor: TAG_COLORS[draft?.color ?? tag.color].text }}
                      onClick={() => setExpandedColorTagId((current) => (current === tag.id ? null : tag.id))}
                      disabled={isRowPending}
                      aria-label={t("selectColor", { color: draft?.color ?? tag.color })}
                      aria-expanded={expandedColorTagId === tag.id}
                    >
                      <span
                        className="size-4 rounded-full shadow-sm"
                        style={{ background: TAG_COLORS[draft?.color ?? tag.color].text }}
                      />
                    </button>

                    <Button
                      type="button"
                      size="icon-sm"
                      onClick={() => void handleSave(tag)}
                      disabled={!canSave}
                      aria-busy={isSaving}
                      className="size-9 p-0 sm:hidden"
                    >
                      {isSaving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                      <span className="sr-only">{isSaving ? t("saving") : t("save")}</span>
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="destructive"
                      onClick={() => setDeleteCandidate(tag)}
                      disabled={isRowPending}
                      aria-label={t("deleteTag", { name: tag.name })}
                      className="sm:hidden"
                    >
                      {isDeleting ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                    </Button>
                  </div>

                  <div
                    className={cn(
                      "grid transition-[grid-template-rows] duration-200 ease-in-out sm:block",
                      expandedColorTagId === tag.id ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                    )}
                    aria-label={t("colorLabel")}
                  >
                    <div
                      className={cn(
                        "overflow-hidden transition-opacity duration-200 ease-in-out sm:overflow-visible",
                        expandedColorTagId === tag.id ? "opacity-100" : "opacity-0 sm:opacity-100"
                      )}
                    >
                      <div className="flex flex-nowrap items-center justify-center gap-1.5 py-1 sm:gap-1 sm:py-0">
                        {TAG_COLOR_KEYS.map((colorKey) => (
                          <button
                            key={colorKey}
                            type="button"
                            className={cn(
                              "size-3.5 rounded-full border-2 shadow-sm transition-all hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                              draft?.color === colorKey ? "border-foreground" : "border-transparent"
                            )}
                            style={{ background: TAG_COLORS[colorKey].text }}
                            onClick={() => {
                              updateDraft(tag.id, { color: colorKey });
                              setExpandedColorTagId(null);
                            }}
                            disabled={isRowPending}
                            aria-label={t("selectColor", { color: colorKey })}
                            aria-pressed={draft?.color === colorKey}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="hidden items-center justify-end gap-2 sm:flex">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void handleSave(tag)}
                      disabled={!canSave}
                      aria-busy={isSaving}
                      className="min-w-20 gap-1.5"
                    >
                      {isSaving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                      {isSaving ? t("saving") : t("save")}
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="destructive"
                      onClick={() => setDeleteCandidate(tag)}
                      disabled={isRowPending}
                      aria-label={t("deleteTag", { name: tag.name })}
                    >
                      {isDeleting ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>

      <AlertDialog open={deleteCandidate !== null} onOpenChange={(open) => !open && !deletingTagId && setDeleteCandidate(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteConfirmTitle", { name: deleteCandidate?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("deleteConfirmDescription", { name: deleteCandidate?.name ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingTagId !== null}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => void handleDeleteConfirmed()}
              disabled={deletingTagId !== null}
              aria-busy={deletingTagId !== null}
              className="gap-2"
            >
              {deletingTagId !== null ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
              {deletingTagId !== null ? t("deleting") : t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
