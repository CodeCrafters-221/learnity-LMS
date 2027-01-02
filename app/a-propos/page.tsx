import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import { InfoPageLayout } from '@/components/shared/InfoPageLayout';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { buildBreadcrumbJsonLd } from '@/lib/seo/jsonld';
import { buildStaticRouteMetadata } from '@/lib/seo/server';

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticRouteMetadata('/a-propos');
}

const TEAM = [
  { name: 'Ibrahima Diagne', role: 'Co-fondateur · Automatisation (IA) & Backend' },
  { name: 'Abdoul Aziz Diallo', role: 'Co-fondateur · Architecture  & Front-end' },
  { name: 'Cheikh M Ciss', role: 'Co-fondateur · Coach Dev. Mobile & Projets pratiques' },
  { name: 'Joseph J.D Sagna', role: 'Co-fondateur · Pédagogie & Accompagnement étudiant' },
  { name: 'Fatima  Diallo', role: 'Co-fondatrice · Finance & Marketing' },

];

export default function AProposPage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: 'Accueil', path: '/' },
          { name: 'À propos', path: '/a-propos' },
        ])}
      />
      <InfoPageLayout activeKey="apropos">
      <div className="space-y-6">
        <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
          À PROPOS
        </p>
        <h1 className="text-3xl sm:text-[42px] font-extrabold tracking-tight leading-[1.1] text-foreground">
          Apprendre ensemble. <span className="highlight-yellow">Grandir</span> pour toujours.
        </h1>
        <p className="text-base text-[#3D3B37] leading-relaxed max-w-2xl">
          Learnity est né à Dakar, créé par une équipe de développeurs web et mobile qui veut
          rendre la tech accessible en français, avec des cours concrets et un vrai suivi.
        </p>
        <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">
          De nos premières séances d&apos;entraide entre étudiants jusqu&apos;aux formations
          pratiques en React, Next.js, Node.js et Flutter, notre mission reste la même : expliquer
          simplement, avec du code réel, et accompagner chaque apprenant jusqu&apos;à son premier
          projet concret.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4">
          {TEAM.map((m) => (
            <Card
              key={m.name}
              className="rounded-2xl bg-white border border-border ring-0 p-5 gap-3 shadow-none"
            >
              <Avatar className="size-11">
                <AvatarFallback className="bg-muted font-bold text-xs text-foreground">
                  {m.name
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)}
                </AvatarFallback>
              </Avatar>
              <div>
                <h2 className="text-sm font-extrabold text-foreground">{m.name}</h2>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{m.role}</p>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </InfoPageLayout>
    </>
  );
}
