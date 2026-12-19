'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface AdminPaginationProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: number[];
  itemLabel?: string;
}

function getVisiblePages(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: (number | 'ellipsis')[] = [1];
  if (current > 3) pages.push('ellipsis');
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let i = start; i <= end; i++) {
    pages.push(i);
  }
  if (current < total - 2) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

export function AdminPagination({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [5, 10, 20],
  itemLabel = 'élément',
}: AdminPaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);

  if (totalItems === 0) return null;

  const startIdx = (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(safePage * pageSize, totalItems);
  const pages = getVisiblePages(safePage, totalPages);
  const pluralLabel = totalItems > 1 ? `${itemLabel}s` : itemLabel;

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-[#F0EDE6]">
      <div className="flex flex-wrap items-center gap-3 text-xs text-[#6E6B65]">
        <span className="tabular-nums">
          <strong className="font-semibold text-[#141413]">
            {startIdx}–{endIdx}
          </strong>{' '}
          sur{' '}
          <strong className="font-semibold text-[#141413]">{totalItems}</strong>{' '}
          {pluralLabel}
        </span>

        {onPageSizeChange && (
          <div className="flex items-center gap-1.5">
            <span className="text-[#8E8A82]">Afficher</span>
            <Select
              value={String(pageSize)}
              onValueChange={(v) => {
                if (v !== null) {
                  onPageSizeChange(Number(v));
                  onPageChange(1);
                }
              }}
            >
              <SelectTrigger className="!h-7 w-[68px] px-2 rounded-lg border-[#E2DFD8] bg-[#FAF8F5] text-xs font-medium text-[#141413]">
                <SelectValue>{pageSize}</SelectValue>
              </SelectTrigger>
              <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                {pageSizeOptions.map((opt) => (
                  <SelectItem key={opt} value={String(opt)} className="text-xs">
                    {opt}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <nav
          aria-label="Pagination"
          className="inline-flex items-center gap-1"
        >
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            aria-label="Page précédente"
            className="h-8 px-2.5 rounded-xl text-xs font-semibold text-[#4A4741] hover:bg-[#F3F0EA] hover:text-[#141413] disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5 mr-1" />
            <span className="hidden sm:inline">Précédent</span>
          </Button>

          <div className="flex items-center gap-1">
            {pages.map((p, idx) =>
              p === 'ellipsis' ? (
                <span
                  key={`ellipsis-${idx}`}
                  className="px-1.5 text-xs text-[#A6A199] select-none"
                >
                  …
                </span>
              ) : (
                <button
                  key={p}
                  type="button"
                  onClick={() => onPageChange(p)}
                  aria-current={p === safePage ? 'page' : undefined}
                  className={`min-w-8 h-8 px-2 rounded-xl text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                    p === safePage
                      ? 'bg-[#141413] text-white shadow-xs'
                      : 'text-[#6E6B65] hover:bg-[#F3F0EA] hover:text-[#141413]'
                  }`}
                >
                  {p}
                </button>
              )
            )}
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            aria-label="Page suivante"
            className="h-8 px-2.5 rounded-xl text-xs font-semibold text-[#4A4741] hover:bg-[#F3F0EA] hover:text-[#141413] disabled:opacity-40 cursor-pointer"
          >
            <span className="hidden sm:inline">Suivant</span>
            <ChevronRight className="w-3.5 h-3.5 ml-1" />
          </Button>
        </nav>
      )}
    </div>
  );
}
