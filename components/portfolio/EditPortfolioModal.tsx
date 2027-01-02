'use client';

import { useMemo, useState, type KeyboardEvent } from 'react';
import {
  Briefcase,
  Check,
  Code2,
  Copy,
  Github,
  Globe,
  Link2,
  Linkedin,
  Lock,
  MapPin,
  Plus,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

const RESERVED_PUBLIC_SLUGS = new Set([
  'admin',
  'api',
  'portfolio',
  'profil',
  'connexion',
  'inscription',
  'cours',
  'projets',
  'verifier',
  'u',
]);

const MAX_HEADLINE = 140;
const MAX_BIO = 600;
const MAX_LOCATION = 80;
const MAX_SKILLS = 16;

export function normalizeSlugPreview(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
}

export function getSlugValidationError(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = normalizeSlugPreview(trimmed);
  if (normalized.length < 3 || normalized.length > 48) {
    return 'Le slug doit contenir entre 3 et 48 caractères (lettres, chiffres, tirets).';
  }
  if (RESERVED_PUBLIC_SLUGS.has(normalized)) {
    return 'Ce slug est réservé par la plateforme. Choisis un autre identifiant.';
  }
  return null;
}

export function normalizePortfolioUrl(raw: string): string {
  const trimmed = raw.trim().slice(0, 200);
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export interface PortfolioFormInitialValues {
  headline: string;
  bio: string;
  location: string;
  githubUrl: string;
  linkedinUrl: string;
  websiteUrl: string;
  customSkills: string[];
  availableForWork: boolean;
  isPublic: boolean;
  publicSlug: string;
}

export interface PortfolioFormSubmitPayload {
  headline: string;
  bio: string;
  location: string;
  githubUrl: string;
  linkedinUrl: string;
  websiteUrl: string;
  availableForWork: boolean;
  customSkills: string[];
  isPublic: boolean;
  publicSlug?: string;
}

interface EditPortfolioModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialValues: PortfolioFormInitialValues;
  saving: boolean;
  onSubmit: (payload: PortfolioFormSubmitPayload) => Promise<void>;
}

export function EditPortfolioModal({
  open,
  onOpenChange,
  initialValues,
  saving,
  onSubmit,
}: EditPortfolioModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="w-[calc(100%-1.5rem)] max-w-[calc(100%-1.5rem)] sm:max-w-2xl max-h-[min(90dvh,780px)] p-0 gap-0 overflow-hidden flex flex-col rounded-2xl border border-border bg-card text-foreground shadow-2xl"
      >
        {/* Sticky Editorial Header */}
        <header className="shrink-0 flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-border bg-card">
          <div className="space-y-1 min-w-0">
            <DialogTitle className="text-base sm:text-lg font-extrabold tracking-tight text-foreground">
              Modifier mon profil portfolio
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Personnalise ta présentation, tes compétences et les options de partage pour les recruteurs.
            </DialogDescription>
          </div>
          <DialogClose
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Fermer la fenêtre"
                className="shrink-0 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
              />
            }
          >
            <X className="w-4 h-4" />
          </DialogClose>
        </header>

        {open && (
          <EditPortfolioForm
            initialValues={initialValues}
            saving={saving}
            onCancel={() => onOpenChange(false)}
            onSubmit={onSubmit}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditPortfolioForm({
  initialValues,
  saving,
  onCancel,
  onSubmit,
}: {
  initialValues: PortfolioFormInitialValues;
  saving: boolean;
  onCancel: () => void;
  onSubmit: (payload: PortfolioFormSubmitPayload) => Promise<void>;
}) {
  const [headline, setHeadline] = useState(initialValues.headline);
  const [bio, setBio] = useState(initialValues.bio);
  const [location, setLocation] = useState(initialValues.location);
  const [githubUrl, setGithubUrl] = useState(initialValues.githubUrl);
  const [linkedinUrl, setLinkedinUrl] = useState(initialValues.linkedinUrl);
  const [websiteUrl, setWebsiteUrl] = useState(initialValues.websiteUrl);
  const [skills, setSkills] = useState<string[]>(() =>
    initialValues.customSkills.slice(0, MAX_SKILLS)
  );
  const [skillDraft, setSkillDraft] = useState('');
  const [availableForWork, setAvailableForWork] = useState(
    initialValues.availableForWork
  );
  const [isPublic, setIsPublic] = useState(initialValues.isPublic);
  const [publicSlug, setPublicSlug] = useState(initialValues.publicSlug);
  const [copiedSlug, setCopiedSlug] = useState(false);

  const normalizedSlugPreview = useMemo(
    () => normalizeSlugPreview(publicSlug),
    [publicSlug]
  );
  const slugValidationError = useMemo(
    () => getSlugValidationError(publicSlug),
    [publicSlug]
  );

  const commitSkillDraft = (rawValue: string) => {
    const incoming = rawValue
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    if (incoming.length === 0) return;

    setSkills((prev) => {
      const existingLower = new Set(prev.map((s) => s.toLowerCase()));
      const next = [...prev];
      for (const item of incoming) {
        if (next.length >= MAX_SKILLS) break;
        const clean = item.slice(0, 32);
        if (!existingLower.has(clean.toLowerCase())) {
          existingLower.add(clean.toLowerCase());
          next.push(clean);
        }
      }
      return next;
    });
    setSkillDraft('');
  };

  const handleSkillKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      commitSkillDraft(skillDraft);
    } else if (e.key === 'Backspace' && !skillDraft && skills.length > 0) {
      setSkills((prev) => prev.slice(0, -1));
    }
  };

  const removeSkill = (target: string) => {
    setSkills((prev) => prev.filter((item) => item !== target));
  };

  const handleCopyPreviewUrl = async () => {
    if (!normalizedSlugPreview || slugValidationError) return;
    const url = `${window.location.origin}/u/${encodeURIComponent(normalizedSlugPreview)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSlug(true);
      toast.success('Lien copié dans le presse-papiers.');
      window.setTimeout(() => setCopiedSlug(false), 1800);
    } catch {
      toast.error('Impossible de copier le lien.');
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (slugValidationError) {
      toast.error(slugValidationError);
      return;
    }

    // Merge any uncommitted skill currently in the input
    const finalSkills = [...skills];
    if (skillDraft.trim()) {
      const existingLower = new Set(finalSkills.map((s) => s.toLowerCase()));
      for (const raw of skillDraft.split(',')) {
        const clean = raw.trim().slice(0, 32);
        if (
          clean &&
          finalSkills.length < MAX_SKILLS &&
          !existingLower.has(clean.toLowerCase())
        ) {
          existingLower.add(clean.toLowerCase());
          finalSkills.push(clean);
        }
      }
    }

    const trimmedSlug = publicSlug.trim();
    await onSubmit({
      headline: headline.trim().slice(0, MAX_HEADLINE),
      bio: bio.trim().slice(0, MAX_BIO),
      location: location.trim().slice(0, MAX_LOCATION),
      githubUrl: normalizePortfolioUrl(githubUrl),
      linkedinUrl: normalizePortfolioUrl(linkedinUrl),
      websiteUrl: normalizePortfolioUrl(websiteUrl),
      availableForWork,
      customSkills: finalSkills.slice(0, MAX_SKILLS),
      isPublic,
      ...(trimmedSlug ? { publicSlug: trimmedSlug } : {}),
    });
  };

  return (
    <form
      id="edit-portfolio-form"
      onSubmit={(e) => void handleFormSubmit(e)}
      className="flex-1 min-h-0 flex flex-col overflow-hidden"
    >
          <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-5 space-y-6">
            {/* Section 1: Identity & Bio */}
            <section className="space-y-4">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <User className="w-3.5 h-3.5 text-[#FF5218]" />
                Identité &amp; présentation
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label
                    htmlFor="portfolio-headline"
                    className="text-xs font-bold text-foreground"
                  >
                    Titre / Accroche <span className="text-[#FF5218]">*</span>
                  </Label>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {headline.length}/{MAX_HEADLINE}
                  </span>
                </div>
                <Input
                  id="portfolio-headline"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  maxLength={MAX_HEADLINE}
                  required
                  placeholder="Ex. Développeur Full-Stack React & Next.js · Étudiant Learnity"
                  className="h-10 rounded-lg border-input bg-background/70 px-3 text-sm text-foreground placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label
                    htmlFor="portfolio-bio"
                    className="text-xs font-bold text-foreground"
                  >
                    Présentation
                  </Label>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {bio.length}/{MAX_BIO}
                  </span>
                </div>
                <Textarea
                  id="portfolio-bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  maxLength={MAX_BIO}
                  rows={3}
                  placeholder="Résume ton parcours, ce que tu construis et le type d’opportunités que tu recherches..."
                  className="min-h-24 rounded-lg border-input bg-background/70 px-3 py-2.5 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 resize-y"
                />
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="portfolio-location"
                  className="text-xs font-bold text-foreground"
                >
                  Ville / Pays
                </Label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    id="portfolio-location"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    maxLength={MAX_LOCATION}
                    placeholder="Ex. Dakar, Sénégal"
                    className="h-10 rounded-lg border-input bg-background/70 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
                  />
                </div>
              </div>
            </section>

            {/* Section 2: Interactive Skills Chips */}
            <section className="space-y-3 pt-5 border-t border-border">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <Code2 className="w-3.5 h-3.5 text-[#FF5218]" />
                  Compétences techniques
                </div>
                <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                  {skills.length}/{MAX_SKILLS}
                </span>
              </div>

              <div className="rounded-xl border border-input bg-background/60 p-3 space-y-2.5 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20 transition-shadow">
                {skills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {skills.map((skill) => (
                      <span
                        key={skill}
                        className="inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-md bg-card border border-border text-xs font-semibold text-foreground"
                      >
                        {skill}
                        <button
                          type="button"
                          onClick={() => removeSkill(skill)}
                          aria-label={`Retirer ${skill}`}
                          className="size-4 rounded inline-flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={skillDraft}
                    onChange={(e) => setSkillDraft(e.target.value)}
                    onKeyDown={handleSkillKeyDown}
                    disabled={skills.length >= MAX_SKILLS}
                    placeholder={
                      skills.length >= MAX_SKILLS
                        ? 'Limite de 16 compétences atteinte'
                        : 'Ajouter une compétence (Entrée ou virgule)...'
                    }
                    className="flex-1 min-w-0 h-8 bg-transparent text-xs sm:text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none disabled:opacity-50"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!skillDraft.trim() || skills.length >= MAX_SKILLS}
                    onClick={() => commitSkillDraft(skillDraft)}
                    className="h-7 px-2.5 rounded-md border-border bg-card text-xs font-bold text-foreground hover:bg-muted cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Ajouter
                  </Button>
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Les compétences de tes projets publiés sont aussi ajoutées automatiquement.
              </p>
            </section>

            {/* Section 3: External Links */}
            <section className="space-y-3.5 pt-5 border-t border-border">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <Link2 className="w-3.5 h-3.5 text-[#FF5218]" />
                Liens &amp; réseaux
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="portfolio-github"
                    className="text-xs font-bold text-foreground"
                  >
                    GitHub
                  </Label>
                  <div className="relative">
                    <Github className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="portfolio-github"
                      value={githubUrl}
                      onChange={(e) => setGithubUrl(e.target.value)}
                      placeholder="https://github.com/pseudo"
                      spellCheck={false}
                      className="h-10 rounded-lg border-input bg-background/70 pl-9 pr-3 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="portfolio-linkedin"
                    className="text-xs font-bold text-foreground"
                  >
                    LinkedIn
                  </Label>
                  <div className="relative">
                    <Linkedin className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="portfolio-linkedin"
                      value={linkedinUrl}
                      onChange={(e) => setLinkedinUrl(e.target.value)}
                      placeholder="https://linkedin.com/in/pseudo"
                      spellCheck={false}
                      className="h-10 rounded-lg border-input bg-background/70 pl-9 pr-3 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="portfolio-website"
                  className="text-xs font-bold text-foreground"
                >
                  Site web / Portfolio externe{' '}
                  <span className="font-normal text-muted-foreground">(optionnel)</span>
                </Label>
                <div className="relative">
                  <Globe className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    id="portfolio-website"
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    placeholder="https://mon-site.dev"
                    spellCheck={false}
                    className="h-10 rounded-lg border-input bg-background/70 pl-9 pr-3 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
                  />
                </div>
              </div>
            </section>

            {/* Section 4: Availability & Public Sharing */}
            <section className="space-y-3.5 pt-5 border-t border-border">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
                Disponibilité &amp; visibilité
              </div>

              {/* Availability Toggle Card */}
              <div
                className={cn(
                  'rounded-xl border p-3.5 transition-colors',
                  availableForWork
                    ? 'border-success-border bg-success-subtle/40'
                    : 'border-border bg-muted/30'
                )}
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={cn(
                        'size-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5',
                        availableForWork
                          ? 'bg-success-subtle text-success-foreground border border-success-border'
                          : 'bg-card text-muted-foreground border border-border'
                      )}
                    >
                      <Briefcase className="w-4 h-4" />
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <Label
                        htmlFor="portfolio-available-switch"
                        className="text-xs sm:text-sm font-bold text-foreground cursor-pointer"
                      >
                        Disponible pour un stage ou une opportunité
                      </Label>
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        Affiche un badge vert sur ton en-tête pour signaler ton ouverture aux recruteurs.
                      </p>
                    </div>
                  </div>
                  <Switch
                    id="portfolio-available-switch"
                    checked={availableForWork}
                    onCheckedChange={setAvailableForWork}
                    className="cursor-pointer shrink-0 data-checked:bg-[#1D9A56]"
                  />
                </div>
              </div>

              {/* Public Sharing Toggle Card */}
              <div className="rounded-xl border border-border bg-muted/35 p-4 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={cn(
                        'size-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 border',
                        isPublic
                          ? 'bg-[#FF5218]/12 text-[#FF5218] border-[#FF5218]/30'
                          : 'bg-card text-muted-foreground border-border'
                      )}
                    >
                      {isPublic ? (
                        <Globe className="w-4 h-4" />
                      ) : (
                        <Lock className="w-4 h-4" />
                      )}
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <Label
                        htmlFor="portfolio-public-switch"
                        className="text-xs sm:text-sm font-bold text-foreground cursor-pointer"
                      >
                        Activer le lien public partageable
                      </Label>
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        Permet à toute personne disposant du lien de consulter tes projets et certificats vérifiés.
                      </p>
                    </div>
                  </div>
                  <Switch
                    id="portfolio-public-switch"
                    checked={isPublic}
                    onCheckedChange={setIsPublic}
                    className="cursor-pointer shrink-0 data-checked:bg-[#FF5218]"
                  />
                </div>

                {/* Public Slug Input */}
                <div className="space-y-1.5 pt-3 border-t border-border/80">
                  <div className="flex items-center justify-between gap-2">
                    <Label
                      htmlFor="portfolio-slug"
                      className="text-xs font-bold text-foreground"
                    >
                      Adresse personnalisée (slug)
                    </Label>
                    {normalizedSlugPreview && !slugValidationError && (
                      <button
                        type="button"
                        onClick={() => void handleCopyPreviewUrl()}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                      >
                        {copiedSlug ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            Copié
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            Copier l’URL
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  <div
                    className={cn(
                      'flex items-center rounded-lg border bg-card overflow-hidden transition-[border-color,box-shadow]',
                      slugValidationError
                        ? 'border-destructive focus-within:ring-2 focus-within:ring-destructive/25'
                        : 'border-input focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/25'
                    )}
                  >
                    <span className="px-3 h-10 inline-flex items-center text-xs font-mono text-muted-foreground bg-muted/60 border-r border-border shrink-0 select-none">
                      learnity.app/u/
                    </span>
                    <input
                      id="portfolio-slug"
                      type="text"
                      value={publicSlug}
                      onChange={(e) => setPublicSlug(e.target.value)}
                      placeholder="mon-nom"
                      maxLength={48}
                      spellCheck={false}
                      autoCapitalize="none"
                      autoCorrect="off"
                      className="flex-1 min-w-0 h-10 px-3 bg-transparent text-xs sm:text-sm font-mono text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
                    />
                  </div>

                  {slugValidationError ? (
                    <p className="text-[11px] font-semibold text-destructive">
                      {slugValidationError}
                    </p>
                  ) : publicSlug.trim() ? (
                    <p className="text-[11px] text-muted-foreground">
                      Aperçu du lien :{' '}
                      <span className="font-mono font-semibold text-foreground">
                        /u/{normalizedSlugPreview}
                      </span>
                    </p>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      {isPublic
                        ? 'Laisse vide pour générer automatiquement un identifiant unique.'
                        : 'Choisis un identifiant personnalisé de 3 à 48 caractères.'}
                    </p>
                  )}
                </div>
              </div>
            </section>
          </div>

          {/* Sticky Footer */}
          <footer className="shrink-0 border-t border-border bg-muted/40 px-5 sm:px-6 py-3.5 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {isPublic ? (
                <Badge className="bg-success-subtle text-success-foreground border border-success-border text-[11px] font-bold h-auto py-0.5 px-2.5 gap-1">
                  <Globe className="w-3 h-3" />
                  Portfolio public
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="border-border bg-card text-muted-foreground text-[11px] font-bold h-auto py-0.5 px-2.5 gap-1"
                >
                  <Lock className="w-3 h-3" />
                  Mode privé
                </Badge>
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={onCancel}
                className="h-9 px-4 rounded-lg border-border bg-card text-xs font-bold text-foreground hover:bg-muted active:scale-[0.98] transition-transform cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                disabled={saving || Boolean(slugValidationError)}
                className="h-9 px-4 rounded-lg bg-foreground text-background hover:bg-foreground/90 text-xs font-bold active:scale-[0.98] transition-transform cursor-pointer"
              >
                {saving ? 'Enregistrement...' : 'Enregistrer'}
              </Button>
            </div>
          </footer>
        </form>
  );
}
