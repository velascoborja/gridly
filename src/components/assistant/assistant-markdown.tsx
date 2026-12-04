"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { resolveSafeGridlyHref, type ResolvedGridlyLink } from "@/lib/ai-chat";

interface Props {
  content: string;
  onNavigate: (link: ResolvedGridlyLink) => void;
}

export function AssistantMarkdown({ content, onNavigate }: Props) {
  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-foreground">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => <p className="m-0">{children}</p>,
          strong: ({ children }) => (
            <strong className="font-semibold text-foreground finance-number">{children}</strong>
          ),
          ul: ({ children }) => <ul className="my-1 list-disc space-y-1 pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="my-1 list-decimal space-y-1 pl-5">{children}</ol>,
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          h1: ({ children }) => <p className="m-0 text-base font-medium text-foreground">{children}</p>,
          h2: ({ children }) => <p className="m-0 text-sm font-semibold text-foreground">{children}</p>,
          h3: ({ children }) => <p className="m-0 text-sm font-medium text-foreground">{children}</p>,
          code: ({ children }) => (
            <code className="rounded-sm bg-muted px-1 py-0.5 font-mono text-xs text-foreground">
              {children}
            </code>
          ),
          hr: () => <hr className="my-2 border-border/70" />,
          table: ({ children }) => (
            <div className="my-2 overflow-x-auto rounded-lg border border-border/70">
              <table className="w-full border-collapse text-left text-xs">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-border/70 bg-muted/40 text-muted-foreground">
              {children}
            </thead>
          ),
          tbody: ({ children }) => <tbody className="divide-y divide-border/60">{children}</tbody>,
          tr: ({ children }) => <tr className="transition-colors hover:bg-muted/30">{children}</tr>,
          th: ({ children, style }) => (
            <th
              style={style}
              className="px-3 py-2 font-medium text-muted-foreground whitespace-nowrap"
            >
              {children}
            </th>
          ),
          td: ({ children, style }) => (
            <td style={style} className="px-3 py-2 text-foreground finance-number">
              {children}
            </td>
          ),
          a: ({ href, children }) => {
            const safe = resolveSafeGridlyHref(href);
            if (!safe) {
              return <span className="text-foreground">{children}</span>;
            }
            return (
              <button
                type="button"
                onClick={() => onNavigate(safe)}
                className="inline font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              >
                {children}
              </button>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
