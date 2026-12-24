import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import { InfoPageLayout } from '@/components/shared/InfoPageLayout';
import { Card } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { buildBreadcrumbJsonLd } from '@/lib/seo/jsonld';
import { buildStaticRouteMetadata } from '@/lib/seo/server';

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticRouteMetadata('/confidentialite');
}

export default function ConfidentialitePage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: 'Accueil', path: '/' },
          { name: 'Politique de confidentialité', path: '/confidentialite' },
        ])}
      />
      <InfoPageLayout activeKey="confidentialite">
      <div className="space-y-6 max-w-2xl">
        <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
          CONFIDENTIALITÉ
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight text-[#141413]">
          Politique de confidentialité
        </h1>
        <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-6 gap-5 text-sm text-[#3D3B37] leading-relaxed shadow-none">
          <section className="space-y-1.5">
            <h2 className="font-extrabold text-[#141413]">1. Conformité loi sénégalaise 2008-12</h2>
            <p>
              Learnity collecte uniquement les données nécessaires à ton apprentissage (nom,
              e-mail, progression, filière et semestre UNCHK le cas échéant) dans le respect
              de la loi sénégalaise n° 2008-12 relative à la protection des données
              personnelles (CDP).
            </p>
          </section>
          <Separator className="bg-[#F1EFEA]" />
          <section className="space-y-1.5">
            <h2 className="font-extrabold text-[#141413]">2. Tes droits</h2>
            <p>
              Tu peux à tout moment exporter tes données ou supprimer ton compte depuis la
              section « Compte et sécurité » de ton profil.
            </p>
          </section>
          <Separator className="bg-[#F1EFEA]" />
          <section className="space-y-1.5">
            <h2 className="font-extrabold text-[#141413]">3. Paiements sécurisés</h2>
            <p>
              Aucune donnée bancaire ou code PIN Wave / Orange Money n&apos;est stocké sur les
              serveurs Learnity.
            </p>
          </section>
        </Card>
      </div>
    </InfoPageLayout>
    </>
  );
}
