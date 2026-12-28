import type { ReactNode } from "react";

function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={`b-${keyIdx++}`} className="font-semibold text-[#0F3828]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={`c-${keyIdx++}`}
          className="rounded bg-[#EFF4F1] px-1 py-0.5 font-mono text-[11px] text-[#0F3828]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }
  return parts;
}

/**
 * Lightweight, XSS-safe Markdown renderer for structured EcoBot replies.
 * Supports paragraphs, headings, bold spans, inline code, and bulleted/numbered lists.
 */
export function EcoBotMarkdown({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const elements: ReactNode[] = [];
  let listItems: { ordered: boolean; text: string }[] = [];
  let blockKey = 0;

  const flushList = () => {
    if (!listItems.length) return;
    const isOrdered = listItems[0].ordered;
    const Tag = isOrdered ? "ol" : "ul";
    elements.push(
      <Tag
        key={`list-${blockKey++}`}
        className={`my-1 space-y-1 pl-4 ${isOrdered ? "list-decimal" : "list-disc"}`}
      >
        {listItems.map((item, idx) => (
          <li key={`li-${idx}`} className="leading-relaxed">
            {renderInline(item.text)}
          </li>
        ))}
      </Tag>
    );
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    const orderedMatch = line.match(/^\d+[.)]\s+(.*)$/);

    if (bulletMatch) {
      if (listItems.length && listItems[0].ordered) flushList();
      listItems.push({ ordered: false, text: bulletMatch[1] });
      continue;
    }
    if (orderedMatch) {
      if (listItems.length && !listItems[0].ordered) flushList();
      listItems.push({ ordered: true, text: orderedMatch[1] });
      continue;
    }

    flushList();

    if (line.startsWith("### ") || line.startsWith("## ") || line.startsWith("# ")) {
      const cleanHeading = line.replace(/^#{1,3}\s+/, "");
      elements.push(
        <p key={`h-${blockKey++}`} className="font-display pt-1 text-xs font-bold text-[#0F3828]">
          {renderInline(cleanHeading)}
        </p>
      );
      continue;
    }

    elements.push(
      <p key={`p-${blockKey++}`} className="leading-relaxed">
        {renderInline(line)}
      </p>
    );
  }

  flushList();

  return <div className="space-y-1.5">{elements}</div>;
}
