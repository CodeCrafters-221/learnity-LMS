'use client';

import { Globe, Sparkles } from 'lucide-react';
import { CodeBlock } from '@/components/shared/CodeBlock';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import {
  getBlogAccentStyle,
  type BlogDraftState,
} from '@/lib/core/blog-ai-stream';
import { absoluteUrl } from '@/lib/seo/config';

interface BlogLivePreviewProps {
  draft: BlogDraftState;
  authorName?: string;
  associatedCourse?: {
    slug: string;
    title: string;
    iconText: string;
  } | null;
  isStreaming: boolean;
}

export function BlogLivePreview({
  draft,
  authorName = 'Équipe Learnity',
  associatedCourse,
  isStreaming,
}: BlogLivePreviewProps) {
  const accent = getBlogAccentStyle(draft.accentVariant);
  const seoTitle =
    draft.seo.metaTitle.trim() || draft.title.trim() || 'Titre de l’article | Learnity';
  const seoDescription =
    draft.seo.metaDescription.trim() ||
    draft.excerpt.trim() ||
    'Le résumé et la meta description apparaîtront ici en direct.';
  const previewSlug = draft.slug.trim() || 'mon-article';

  const hasContent = draft.sections.some(
    (s) =>
      s.heading?.trim() ||
      s.body.trim() ||
      s.code?.trim() ||
      s.calloutBody?.trim()
  );

  return (
    <div className="space-y-6">
      {/* Live Article Preview Card (mirrors app/blog/[slug]/page.tsx) */}
      <article className="rounded-3xl bg-background border border-border p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <span>Blog</span>
            <span>›</span>
            <span className="text-foreground font-medium">
              {draft.category || 'Tutoriels'}
            </span>
          </div>
          {isStreaming && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF1EB] border border-[#FFD8C7] px-2.5 py-0.5 text-[10px] font-bold text-[#FF5218]">
              <Sparkles className="w-3 h-3 animate-pulse" />
              Rédaction en direct…
            </span>
          )}
        </div>

        <h1 className="text-2xl sm:text-[32px] font-extrabold tracking-tight leading-[1.15] text-foreground">
          {draft.title.trim() || (
            <span className="text-[#B8B4AC]">Titre de ton article…</span>
          )}
        </h1>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Avatar className="size-6 rounded-md">
            <AvatarFallback className="rounded-md bg-[#141413] text-white font-bold text-[11px]">
              {(authorName.trim()[0] || 'L').toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <span className="font-semibold text-foreground">{authorName}</span>
          <span>·</span>
          <span>Aujourd’hui</span>
          <span>·</span>
          <span>{draft.readTime || 'Lecture 1 min'}</span>
        </div>

        {/* Cover Graphic */}
        <div
          className={`rounded-2xl ${accent.coverBg} relative h-44 sm:h-52 p-6 flex items-end overflow-hidden transition-colors`}
        >
          <span
            className={`font-sans font-extrabold text-[72px] sm:text-[84px] leading-none ${accent.iconColor}`}
          >
            {draft.iconText.trim() || '</>'}
          </span>
          <div
            className={`absolute bottom-5 right-0 w-1/2 h-8 ${accent.stripeBg}`}
            aria-hidden="true"
          />
        </div>

        {/* Excerpt preview */}
        {draft.excerpt.trim() && (
          <p className="text-sm sm:text-base font-medium text-[#5C5953] leading-relaxed border-l-2 border-[#FF5218] pl-4">
            {draft.excerpt}
          </p>
        )}

        {/* Sections */}
        {hasContent ? (
          <div className="space-y-5 pt-1">
            {draft.sections.map((sec, idx) => (
              <div key={idx} className="space-y-3">
                {sec.heading?.trim() && (
                  <h2 className="text-lg sm:text-xl font-extrabold text-foreground pt-2">
                    {sec.heading}
                  </h2>
                )}
                {sec.body.trim() && (
                  <p className="text-sm sm:text-[15px] text-[#3D3B37] leading-relaxed whitespace-pre-line">
                    {sec.body}
                  </p>
                )}
                {sec.code?.trim() && (
                  <CodeBlock
                    language={sec.codeLanguage || 'JAVASCRIPT'}
                    code={sec.code}
                  />
                )}
                {sec.calloutBody?.trim() && (
                  <Card className="rounded-2xl bg-muted border border-border ring-0 p-4 gap-1 shadow-none">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5218]">
                      {sec.calloutTitle?.trim() || 'MÉTHODE'}
                    </p>
                    <p className="text-sm text-[#3D3B37] leading-relaxed whitespace-pre-line">
                      {sec.calloutBody}
                    </p>
                  </Card>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-input bg-white/60 p-8 text-center space-y-1.5">
            <p className="text-xs font-bold text-muted-foreground">
              Aperçu vide pour l’instant
            </p>
            <p className="text-[11px] text-[#8E8A83]">
              Commence à écrire ou clique sur « Automatiser avec l’IA » pour voir ton article se construire ici mot à mot.
            </p>
          </div>
        )}

        {draft.tags.length > 0 && (
          <>
            <Separator className="bg-secondary" />
            <div className="flex flex-wrap gap-2">
              {draft.tags.map((tag) => (
                <Badge
                  key={tag}
                  variant="secondary"
                  className="h-auto px-3 py-1 rounded-lg bg-muted text-xs font-medium text-[#5C5953]"
                >
                  {tag}
                </Badge>
              ))}
            </div>
          </>
        )}

        {associatedCourse && (
          <Card className="rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 gap-0 overflow-hidden shadow-none">
            <div className="flex items-center justify-between px-5 py-4 gap-4">
              <div className="space-y-0.5 min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5218]">
                  COURS ASSOCIÉ
                </p>
                <p className="text-sm font-extrabold truncate">
                  {associatedCourse.title}
                </p>
                <p className="text-[11px] text-[#A6A199]">
                  /cours/{associatedCourse.slug}
                </p>
              </div>
              <div className="w-12 h-12 rounded-xl bg-[#FF5218] text-[#141413] font-mono font-extrabold text-base flex items-center justify-center shrink-0">
                {associatedCourse.iconText}
              </div>
            </div>
          </Card>
        )}
      </article>

      {/* Google SERP SEO Preview */}
      <Card className="rounded-2xl bg-white border border-border ring-0 p-5 gap-2 shadow-none">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          <Globe className="w-3.5 h-3.5 text-[#FF5218]" />
          <span>Aperçu Google (SEO)</span>
        </div>
        <div className="space-y-1 pt-1">
          <p className="text-[11px] text-success-foreground truncate">
            {absoluteUrl(`/blog/${previewSlug}`)}
          </p>
          <p className="text-[16px] font-semibold text-info-foreground leading-snug line-clamp-1">
            {seoTitle}
          </p>
          <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
            {seoDescription}
          </p>
          {draft.seo.keywords.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1.5">
              {draft.seo.keywords.map((kw) => (
                <span
                  key={kw}
                  className="text-[10px] font-medium px-2 py-0.5 rounded bg-muted text-[#5C5953]"
                >
                  {kw}
                </span>
              ))}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
