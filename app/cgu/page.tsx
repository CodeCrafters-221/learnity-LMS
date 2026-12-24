import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import { InfoPageLayout } from '@/components/shared/InfoPageLayout';
import { Card } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { buildBreadcrumbJsonLd } from '@/lib/seo/jsonld';
import { buildStaticRouteMetadata } from '@/lib/seo/server';

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticRouteMetadata('/cgu');
}

export default function CguPage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: 'Accueil', path: '/' },
          { name: 'Conditions générales d’utilisation', path: '/cgu' },
        ])}
      />
      <InfoPageLayout activeKey="cgu">
      <div className="space-y-6 max-w-2xl">
        <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
          CONDITIONS GÉNÉRALES D&apos;UTILISATION
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight text-[#141413]">
          Conditions générales d&apos;utilisation
        </h1>
        <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-6 gap-5 text-sm text-[#3D3B37] leading-relaxed shadow-none">
          <section className="space-y-1.5">
            <h2 className="font-extrabold text-[#141413]">1. Objet et éditeur</h2>
            <p>
              Learnity est une plateforme de formation en développement web, mobile et de
              renforcement universitaire basée à Dakar, Sénégal. Learnity est totalement
              indépendant de l&apos;UNCHK : tous les cours, guides et quiz sont rédigés
              par l&apos;équipe Learnity.
            </p>
          </section>
          <Separator className="bg-[#F1EFEA]" />
          <section className="space-y-1.5">
            <h2 className="font-extrabold text-[#141413]">2. Accès et abonnements prépayés</h2>
            <p>
              Les abonnements (Premium, Pass Renforcement, Premium + Renforcement) sont
              prépayés en FCFA par Wave, Orange Money ou Visa, sans prélèvement automatique.
              Une période de grâce de 5 jours est accordée après l&apos;échéance.
            </p>
          </section>
          <Separator className="bg-[#F1EFEA]" />
          <section className="space-y-1.5">
            <h2 className="font-extrabold text-[#141413]">3. Propriété intellectuelle</h2>
            <p>
              Les vidéos, textes, fiches PDF et exercices restent la propriété de Learnity.
              Les extraits de code pédagogiques peuvent être réutilisés dans tes projets
              personnels et ton portfolio.
            </p>
          </section>
        </Card>
      </div>
    </InfoPageLayout>
    </>
  );
}
