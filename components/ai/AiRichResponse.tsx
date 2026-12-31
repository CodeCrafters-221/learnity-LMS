'use client';

import React, { useState } from 'react';
import { X, ZoomIn } from 'lucide-react';
import { CodeBlock } from '@/components/shared/CodeBlock';

function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('/') ||
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)
  );
}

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
          className={isDark ? 'font-bold text-[#FAF8F5]' : 'font-bold text-foreground'}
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
              : 'px-1.5 py-0.5 mx-0.5 rounded-md bg-muted border border-border text-foreground font-mono text-[11px] sm:text-[12px] font-semibold'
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
  | { type: 'image'; alt: string; url: string }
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

    // 3b. Standalone image ![alt](url)
    const imageMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imageMatch && isSafeImageUrl(imageMatch[2])) {
      blocks.push({
        type: 'image',
        alt: imageMatch[1].trim() || 'Illustration de la leçon',
        url: imageMatch[2].trim(),
      });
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
      !/^!\[[^\]]*\]\([^)]+\)$/.test(lines[i].trim()) &&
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
  sectionIdPrefix,
}: {
  content: string;
  className?: string;
  variant?: 'light' | 'dark';
  sectionIdPrefix?: string;
}) {
  const [zoomedImage, setZoomedImage] = useState<{ url: string; alt: string } | null>(null);
  const blocks = parseMarkdownBlocks(content);
  const isDark = variant === 'dark';

  if (blocks.length === 0) {
    return null;
  }

  return (
    <>
    <div
      className={`space-y-3 text-xs sm:text-[13.5px] leading-relaxed ${
        isDark ? 'text-[#D8D3C9]' : 'text-[#2D2B28]'
      } ${className}`}
    >
      {blocks.map((block, idx) => {
        const sectionAttrs = sectionIdPrefix
          ? {
              'data-section-id': `${sectionIdPrefix}-${idx}`,
              'data-section-label':
                block.type === 'heading'
                  ? block.text.slice(0, 80)
                  : block.type === 'code'
                    ? `Code ${block.language}`
                    : undefined,
            }
          : {};

        switch (block.type) {
          case 'code':
            return (
              <div key={idx} className="my-2 scroll-mt-28" {...sectionAttrs}>
                <CodeBlock language={block.language} code={block.code} />
              </div>
            );

          case 'image':
            return (
              <figure
                key={idx}
                className={`my-2 rounded-2xl border p-2.5 sm:p-3 space-y-2 ${
                  isDark
                    ? 'bg-[#1C1B19] border-[#2E2C27]'
                    : 'bg-white border-border'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setZoomedImage({ url: block.url, alt: block.alt })}
                  className="group relative block w-full overflow-hidden rounded-xl border border-border/70 bg-background cursor-zoom-in text-left"
                  aria-label="Agrandir l'illustration"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={block.url}
                    alt={block.alt}
                    className="w-full h-auto max-h-[480px] object-contain mx-auto"
                  />
                  <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#141413]/85 text-white text-[10px] font-bold opacity-0 group-hover:opacity-100 transition-opacity">
                    <ZoomIn className="w-3 h-3" />
                    Agrandir
                  </span>
                </button>
                {block.alt && block.alt !== 'Illustration de la leçon' && (
                  <figcaption
                    className={`text-[11px] leading-relaxed px-1 ${
                      isDark ? 'text-[#A8A39B]' : 'text-muted-foreground'
                    }`}
                  >
                    {block.alt}
                  </figcaption>
                )}
              </figure>
            );

          case 'heading':
            if (block.level === 1) {
              return (
                <h3
                  key={idx}
                  {...sectionAttrs}
                  className={`scroll-mt-28 text-sm sm:text-base font-extrabold pt-1 pb-0.5 border-b ${
                    isDark
                      ? 'text-[#FAF8F5] border-[#2E2C27]'
                      : 'text-foreground border-border'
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
                  {...sectionAttrs}
                  className={`scroll-mt-28 text-[13px] sm:text-sm font-extrabold flex items-center gap-2 pt-1 ${
                    isDark ? 'text-[#FAF8F5]' : 'text-foreground'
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
                {...sectionAttrs}
                className={`scroll-mt-28 text-xs sm:text-[13px] font-bold pt-0.5 ${
                  isDark ? 'text-[#FAF8F5]' : 'text-foreground'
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
                          : 'bg-muted text-foreground'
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
                className={isDark ? 'border-[#2E2C27] my-2' : 'border-border my-2'}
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
    {zoomedImage && (
      <div
        className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
        onClick={() => setZoomedImage(null)}
        role="dialog"
        aria-modal="true"
        aria-label="Illustration agrandie"
      >
        <div
          className="relative max-w-5xl max-h-[90vh] bg-white rounded-2xl p-3 sm:p-4 space-y-2 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setZoomedImage(null)}
            className="absolute top-3 right-3 w-8 h-8 rounded-full bg-[#141413] text-white flex items-center justify-center hover:bg-[#FF5218] transition-colors cursor-pointer z-10"
            aria-label="Fermer l'image"
          >
            <X className="w-4 h-4" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={zoomedImage.url}
            alt={zoomedImage.alt}
            className="max-w-full max-h-[80vh] object-contain rounded-xl mx-auto"
          />
          {zoomedImage.alt && zoomedImage.alt !== 'Illustration de la leçon' && (
            <p className="text-xs text-muted-foreground text-center">{zoomedImage.alt}</p>
          )}
        </div>
      </div>
    )}
    </>
  );
}
