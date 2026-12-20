'use client';

import React from 'react';
import { CodeBlock } from '@/components/shared/CodeBlock';

/**
 * Renders inline markdown: **bold**, *italic*, and `inline code`.
 */
function renderInline(
  text: string,
  keyPrefix: string,
  isDark: boolean
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Match **bold**, `code`, or *italic*
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong
          key={key}
          className={isDark ? 'font-bold text-[#FAF8F5]' : 'font-bold text-[#141413]'}
        >
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className={
            isDark
              ? 'px-1.5 py-0.5 mx-0.5 rounded-md bg-[#2A2824] border border-[#3B3832] text-[#FFAD8E] font-mono text-[11px] sm:text-[12px] font-semibold'
              : 'px-1.5 py-0.5 mx-0.5 rounded-md bg-[#EFECE6] border border-[#E2DDD3] text-[#141413] font-mono text-[11px] sm:text-[12px] font-semibold'
          }
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em
          key={key}
          className={isDark ? 'italic text-[#D8D3C9]' : 'italic text-[#3D3B37]'}
        >
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [text];
}

type Block =
  | { type: 'code'; language: string; code: string }
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'hr' }
  | { type: 'paragraph'; text: string };

function parseMarkdownBlocks(raw: string): Block[] {
  const normalized = raw.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const blocks: Block[] = [];
  const lines = normalized.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // 1. Fenced code block
    const fenceMatch = trimmed.match(/^```([a-zA-Z0-9_-]*)$/);
    if (fenceMatch) {
      const lang = (fenceMatch[1] || 'code').toUpperCase();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // consume closing ```
      blocks.push({ type: 'code', language: lang, code: codeLines.join('\n') });
      continue;
    }

    // 2. Empty line
    if (!trimmed) {
      i++;
      continue;
    }

    // 3. Horizontal rule
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // 4. Headings (#, ##, ###)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = Math.min(3, headingMatch[1].length) as 1 | 2 | 3;
      blocks.push({ type: 'heading', level, text: headingMatch[2].trim() });
      i++;
      continue;
    }

    // 5. Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // 6. Unordered list (- , * , • )
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // 7. Ordered list (1. , 2. )
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // 8. Paragraph (accumulate contiguous normal lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('```') &&
      !/^#{1,4}\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('>') &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+[.)]\s+/.test(lines[i].trim()) &&
      !/^(-{3,}|\*{3,})$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
    }
  }

  return blocks;
}

export function AiRichResponse({
  content,
  className = '',
  variant = 'light',
}: {
  content: string;
  className?: string;
  variant?: 'light' | 'dark';
}) {
  const blocks = parseMarkdownBlocks(content);
  const isDark = variant === 'dark';

  if (blocks.length === 0) {
    return null;
  }

  return (
    <div
      className={`space-y-3 text-xs sm:text-[13.5px] leading-relaxed ${
        isDark ? 'text-[#D8D3C9]' : 'text-[#2D2B28]'
      } ${className}`}
    >
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'code':
            return (
              <div key={idx} className="my-2">
                <CodeBlock language={block.language} code={block.code} />
              </div>
            );

          case 'heading':
            if (block.level === 1) {
              return (
                <h3
                  key={idx}
                  className={`text-sm sm:text-base font-extrabold pt-1 pb-0.5 border-b ${
                    isDark
                      ? 'text-[#FAF8F5] border-[#2E2C27]'
                      : 'text-[#141413] border-[#E8E5DE]'
                  }`}
                >
                  {renderInline(block.text, `h1-${idx}`, isDark)}
                </h3>
              );
            }
            if (block.level === 2) {
              return (
                <h4
                  key={idx}
                  className={`text-[13px] sm:text-sm font-extrabold flex items-center gap-2 pt-1 ${
                    isDark ? 'text-[#FAF8F5]' : 'text-[#141413]'
                  }`}
                >
                  <span className="w-1.5 h-4 rounded-full bg-[#FF5218] shrink-0" aria-hidden="true" />
                  <span>{renderInline(block.text, `h2-${idx}`, isDark)}</span>
                </h4>
              );
            }
            return (
              <h5
                key={idx}
                className={`text-xs sm:text-[13px] font-bold pt-0.5 ${
                  isDark ? 'text-[#FAF8F5]' : 'text-[#141413]'
                }`}
              >
                {renderInline(block.text, `h3-${idx}`, isDark)}
              </h5>
            );

          case 'blockquote':
            return (
              <div
                key={idx}
                className={`rounded-xl border-l-3 border-[#FF5218] px-3.5 py-2.5 text-xs sm:text-[13px] space-y-1 ${
                  isDark
                    ? 'bg-[#FF5218]/10 text-[#EAE5DC]'
                    : 'bg-[#FFF8F4] text-[#3D3B37]'
                }`}
              >
                {block.lines.map((line, lIdx) => (
                  <p key={lIdx}>{renderInline(line, `bq-${idx}-${lIdx}`, isDark)}</p>
                ))}
              </div>
            );

          case 'ul':
            return (
              <ul key={idx} className="space-y-1.5 pl-1">
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx} className="flex items-start gap-2.5">
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-[#FF5218] shrink-0 mt-2"
                      aria-hidden="true"
                    />
                    <span className="flex-1">
                      {renderInline(item, `ul-${idx}-${itemIdx}`, isDark)}
                    </span>
                  </li>
                ))}
              </ul>
            );

          case 'ol':
            return (
              <ol key={idx} className="space-y-2 pl-0.5">
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx} className="flex items-start gap-2.5">
                    <span
                      className={`w-5 h-5 rounded-md font-mono text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums ${
                        isDark
                          ? 'bg-[#2A2824] text-[#FAF8F5]'
                          : 'bg-[#EFECE6] text-[#141413]'
                      }`}
                    >
                      {itemIdx + 1}
                    </span>
                    <span className="flex-1">
                      {renderInline(item, `ol-${idx}-${itemIdx}`, isDark)}
                    </span>
                  </li>
                ))}
              </ol>
            );

          case 'hr':
            return (
              <hr
                key={idx}
                className={isDark ? 'border-[#2E2C27] my-2' : 'border-[#E8E5DE] my-2'}
              />
            );

          case 'paragraph':
            return (
              <p key={idx} className="leading-relaxed">
                {renderInline(block.text, `p-${idx}`, isDark)}
              </p>
            );
        }
      })}
    </div>
  );
}
