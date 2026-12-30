'use client';

import { ChevronDown, ChevronUp, Globe } from 'lucide-react';
import type { Course } from '@/lib/core/types';
import {
  BLOG_ACCENT_STYLES,
  BLOG_CATEGORIES,
  type BlogAccentVariant,
  type BlogDraftState,
} from '@/lib/core/blog-ai-stream';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

const ACCENT_KEYS = Object.keys(BLOG_ACCENT_STYLES) as BlogAccentVariant[];

interface BlogMetadataCardProps {
  draft: BlogDraftState;
  courses: Course[];
  articleStreaming: boolean;
  settingsOpen: boolean;
  setSettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  seoOpen: boolean;
  setSeoOpen: React.Dispatch<React.SetStateAction<boolean>>;
  tagsText: string;
  setTagsText: (value: string) => void;
  seoKeywordsText: string;
  setSeoKeywordsText: (value: string) => void;
  autoReadTime: boolean;
  setAutoReadTime: (value: boolean) => void;
  applyDraftUpdate: (updater: (prev: BlogDraftState) => BlogDraftState) => void;
}

export function BlogMetadataCard({
  draft,
  courses,
  articleStreaming,
  settingsOpen,
  setSettingsOpen,
  seoOpen,
  setSeoOpen,
  tagsText,
  setTagsText,
  seoKeywordsText,
  setSeoKeywordsText,
  autoReadTime,
  setAutoReadTime,
  applyDraftUpdate,
}: BlogMetadataCardProps) {
  return (
    <div className="rounded-2xl bg-white border border-border p-5 space-y-4">
      <div className="space-y-1.5">
        <Label className="text-[11px] font-bold uppercase tracking-wider text-[#7A766F]">
          Titre de l’article
        </Label>
        <Input
          value={draft.title}
          disabled={articleStreaming}
          onChange={(e) => applyDraftUpdate((p) => ({ ...p, title: e.target.value }))}
          placeholder="Ex. Comprendre async/await avec un exemple concret en JS"
          className="h-11 bg-background border-input rounded-xl text-base font-extrabold text-foreground"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-[11px] font-bold uppercase tracking-wider text-[#7A766F]">
          Résumé (affiché sur /blog)
        </Label>
        <Textarea
          rows={2}
          value={draft.excerpt}
          disabled={articleStreaming}
          onChange={(e) => applyDraftUpdate((p) => ({ ...p, excerpt: e.target.value }))}
          placeholder="1 à 2 phrases qui donnent envie de lire l’article…"
          className="bg-background border-input rounded-xl text-xs leading-relaxed"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-[11px] font-bold text-[#5C5953]">Catégorie</Label>
          <div className="relative">
            <select
              value={draft.category}
              disabled={articleStreaming}
              onChange={(e) => applyDraftUpdate((p) => ({ ...p, category: e.target.value }))}
              className="w-full h-9 appearance-none rounded-xl border border-input bg-white pl-3 pr-8 text-xs font-semibold text-foreground cursor-pointer"
            >
              {BLOG_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#7A766F] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-[11px] font-bold text-[#5C5953]">Cours associé</Label>
          <div className="relative">
            <select
              value={draft.associatedCourseSlug}
              disabled={articleStreaming}
              onChange={(e) =>
                applyDraftUpdate((p) => ({
                  ...p,
                  associatedCourseSlug: e.target.value,
                }))
              }
              className="w-full h-9 appearance-none rounded-xl border border-input bg-white pl-3 pr-8 text-xs font-semibold text-foreground cursor-pointer"
            >
              <option value="">Aucun cours associé</option>
              {courses.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.title}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#7A766F] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
          </div>
        </div>
      </div>

      {/* Collapsible Appearance & Slug */}
      <div className="border-t border-border pt-3">
        <button
          type="button"
          onClick={() => setSettingsOpen((prev) => !prev)}
          className="w-full flex items-center justify-between text-xs font-bold text-[#5C5953] hover:text-foreground cursor-pointer"
        >
          <span>Apparence, slug, tags &amp; lecture</span>
          {settingsOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {settingsOpen && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3.5">
            <div className="space-y-1.5">
              <Label className="text-[11px] font-semibold">Slug URL</Label>
              <Input
                value={draft.slug}
                onChange={(e) => applyDraftUpdate((p) => ({ ...p, slug: e.target.value }))}
                placeholder="auto-généré depuis le titre"
                className="h-9 bg-white border-input rounded-xl text-xs font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] font-semibold">Symbole de couverture</Label>
              <Input
                value={draft.iconText}
                onChange={(e) => applyDraftUpdate((p) => ({ ...p, iconText: e.target.value }))}
                placeholder="</>"
                className="h-9 bg-white border-input rounded-xl text-xs font-mono"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-[11px] font-semibold">Couleur de couverture</Label>
              <div className="flex flex-wrap gap-2">
                {ACCENT_KEYS.map((key) => {
                  const style = BLOG_ACCENT_STYLES[key];
                  const active = draft.accentVariant === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => applyDraftUpdate((p) => ({ ...p, accentVariant: key }))}
                      className={`inline-flex items-center gap-2 h-8 px-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'border-[#141413] bg-background text-foreground'
                          : 'border-border bg-card text-muted-foreground hover:border-input'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/10"
                        style={{ backgroundColor: style.swatchBg }}
                      />
                      {style.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-[11px] font-semibold">Tags (séparés par des virgules)</Label>
              <Input
                value={tagsText}
                onChange={(e) => {
                  const raw = e.target.value;
                  setTagsText(raw);
                  applyDraftUpdate((p) => ({
                    ...p,
                    tags: raw
                      .split(',')
                      .map((t) => t.trim())
                      .filter(Boolean),
                  }));
                }}
                placeholder="JavaScript, React, Débutant"
                className="h-9 bg-white border-input rounded-xl text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] font-semibold">Temps de lecture</Label>
              <Input
                value={draft.readTime}
                disabled={autoReadTime}
                onChange={(e) => applyDraftUpdate((p) => ({ ...p, readTime: e.target.value }))}
                className="h-9 bg-white border-input rounded-xl text-xs"
              />
            </div>

            <div className="flex flex-col justify-end gap-2 pb-1">
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <Switch checked={autoReadTime} onCheckedChange={setAutoReadTime} />
                <span>Calcul auto du temps de lecture</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <Switch
                  checked={draft.featured}
                  onCheckedChange={(checked) =>
                    applyDraftUpdate((p) => ({ ...p, featured: checked }))
                  }
                />
                <span>Mettre à la une sur /blog</span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Collapsible SEO Drawer */}
      <div className="border-t border-border pt-3">
        <button
          type="button"
          onClick={() => setSeoOpen((prev) => !prev)}
          className="w-full flex items-center justify-between text-xs font-bold text-[#5C5953] hover:text-foreground cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-[#FF5218]" />
            Métadonnées SEO
            {draft.seo.metaTitle.trim() && draft.seo.metaDescription.trim() && (
              <span className="text-[10px] font-bold text-[#065F46] bg-[#ECFDF5] px-1.5 py-0.5 rounded">
                OK
              </span>
            )}
          </span>
          {seoOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {seoOpen && (
          <div className="space-y-3 pt-3.5">
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <Label className="font-semibold">Meta title</Label>
                <span className="text-[#8E8A83] tabular-nums">{draft.seo.metaTitle.length}/60</span>
              </div>
              <Input
                value={draft.seo.metaTitle}
                onChange={(e) =>
                  applyDraftUpdate((p) => ({
                    ...p,
                    seo: { ...p.seo, metaTitle: e.target.value },
                  }))
                }
                placeholder="Titre optimisé pour Google"
                className="h-9 bg-white border-input rounded-xl text-xs"
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <Label className="font-semibold">Meta description</Label>
                <span className="text-[#8E8A83] tabular-nums">
                  {draft.seo.metaDescription.length}/155
                </span>
              </div>
              <Textarea
                rows={2}
                value={draft.seo.metaDescription}
                onChange={(e) =>
                  applyDraftUpdate((p) => ({
                    ...p,
                    seo: { ...p.seo, metaDescription: e.target.value },
                  }))
                }
                placeholder="Description affichée dans les résultats de recherche…"
                className="bg-white border-input rounded-xl text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold">
                Mots-clés SEO (séparés par des virgules)
              </Label>
              <Input
                value={seoKeywordsText}
                onChange={(e) => {
                  const raw = e.target.value;
                  setSeoKeywordsText(raw);
                  applyDraftUpdate((p) => ({
                    ...p,
                    seo: {
                      ...p.seo,
                      keywords: raw
                        .split(',')
                        .map((k) => k.trim())
                        .filter(Boolean),
                    },
                  }));
                }}
                placeholder="tutoriel javascript, apprendre code sénégal…"
                className="h-9 bg-white border-input rounded-xl text-xs"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
