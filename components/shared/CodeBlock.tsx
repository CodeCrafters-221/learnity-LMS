'use client';

import {
  CodeBlock as ShadcnCodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle,
} from '@/components/ui/code-block';
import { useHighlightedCode } from '@/hooks/use-highlighted-code';

export function CodeBlock({
  language = 'JAVASCRIPT',
  code,
}: {
  language?: string;
  code: string;
}) {
  const lines = useHighlightedCode(code, language);

  return (
    <ShadcnCodeBlock className="dark rounded-xl border-[#2A2926] bg-[#141413] text-[#F5F3EE]">
      <CodeBlockHeader className="justify-between border-b border-[#262522] px-4 py-2.5 pt-2.5">
        <CodeBlockTitle className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9C978F]">
          {language}
        </CodeBlockTitle>
        <CodeBlockActions className="my-0 me-0">
          <CodeBlockCopyButton
            value={code}
            title="Copier le code"
            className="h-7 w-7 cursor-pointer rounded-md bg-[#262522] text-[#E8E5DE] hover:bg-[#35332F] hover:text-white"
          />
        </CodeBlockActions>
      </CodeBlockHeader>
      <CodeBlockContent
        lineNumbers={lines.length > 1}
        className="dark-scrollbar px-4 py-3.5 text-[13px] leading-relaxed text-[#F5F3EE] group-has-data-[slot=code-block-header]/code-block:pt-3.5"
      >
        {lines.map((line, index) => (
          <CodeBlockLine
            key={index}
            className="-mx-4 px-4 before:text-[#6E6B65]"
          >
            {line}
          </CodeBlockLine>
        ))}
      </CodeBlockContent>
    </ShadcnCodeBlock>
  );
}
