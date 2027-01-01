'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { UnchkAccessGate } from '@/components/renforcement/UnchkAccessGate';
import { CodeBlock } from '@/components/shared/CodeBlock';
import { useAppState } from '@/components/providers/AppProvider';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import {
  formatFcfa,
  getPlanCtaLabel,
  getPlanDiscountPercent,
  getPlansForDisplay,
} from '@/lib/core/plans';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const SEMESTERS_BY_LEVEL: Record<'L1' | 'L2' | 'L3', ('S1' | 'S2' | 'S3' | 'S4' | 'S5')[]> = {
  L1: ['S1', 'S2'],
  L2: ['S3', 'S4'],
  L3: ['S5'],
};

const RENFO_FAQS = [
  {
    q: "Les cours sont-ils ceux de l'UNCHK ?",
    a: "Non : nous suivons le même programme avec nos propres cours, plus concrets. Aucun cours ni PDF officiel n'est republié.",
  },
  {
    q: 'Quelles filières sont couvertes ?',
    a: "Informatique, Développement d'Applications (IDA) de S1 à S5 est ouverte dès le lancement. Arts graphiques et numériques arrive bientôt.",
  },
  {
    q: 'Et le semestre 6 ?',
    a: 'En L3 IDA, le S6 est consacré au projet tutoré noté sans examen final. Il n’est donc pas proposé dans le renforcement V1.',
  },
  {
    q: 'Comment se passent les séances live ?',
    a: 'Chaque UE dispose de séances hebdomadaires sur Google Meet avec l’équipe Learnity. Le lien est visible dès que tu as un Pass actif, et le replay reste disponible.',
  },
  {
    q: 'Le Premium des formations donne-t-il accès au renforcement ?',
    a: 'Non, les deux univers sont séparés. Pour accéder aux deux en même temps, choisis la formule combinée Premium + Renforcement dans la section tarifs ci-dessus.',
  },
];

export default function RenforcementPage() {
  const router = useRouter();
  const { state } = useAppState();

  const filieres = state?.filieres ?? [];
  const defaultFiliereName =
    filieres.find((f) => f.status === 'Ouverte')?.name ??
    filieres[0]?.name ??
    "Informatique, Développement d'Applications (IDA)";

  const [university, setUniversity] = useState('UNCHK');
  const [selectedFiliere, setSelectedFiliere] = useState<string>('');
  const filiere =
    selectedFiliere && filieres.some((f) => f.name === selectedFiliere)
      ? selectedFiliere
      : defaultFiliereName;
  const [level, setLevel] = useState<'L1' | 'L2' | 'L3'>('L3');
  const [semester, setSemester] = useState<'S1' | 'S2' | 'S3' | 'S4' | 'S5'>('S5');

  const semestersByLevel: Record<'L1' | 'L2' | 'L3', ('S1' | 'S2' | 'S3' | 'S4' | 'S5')[]> = {
    L1: Array.from(
      new Set([
        ...SEMESTERS_BY_LEVEL.L1,
        ...(state?.ueDirectory ?? [])
          .filter((u) => u.level === 'L1')
          .map((u) => u.semester),
      ])
    ).sort() as ('S1' | 'S2' | 'S3' | 'S4' | 'S5')[],
    L2: Array.from(
      new Set([
        ...SEMESTERS_BY_LEVEL.L2,
        ...(state?.ueDirectory ?? [])
          .filter((u) => u.level === 'L2')
          .map((u) => u.semester),
      ])
    ).sort() as ('S1' | 'S2' | 'S3' | 'S4' | 'S5')[],
    L3: Array.from(
      new Set([
        ...SEMESTERS_BY_LEVEL.L3,
        ...(state?.ueDirectory ?? [])
          .filter((u) => u.level === 'L3')
          .map((u) => u.semester),
      ])
    ).sort() as ('S1' | 'S2' | 'S3' | 'S4' | 'S5')[],
  };

  const handleLevelClick = (lvl: 'L1' | 'L2' | 'L3') => {
    setLevel(lvl);
    setSemester(semestersByLevel[lvl][0] ?? SEMESTERS_BY_LEVEL[lvl][0]);
  };

  const ues = (state?.ueDirectory ?? []).filter(
    (u) => u.level === level && u.semester === semester
  );

  if (!state) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <Navbar />
        <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-12 text-sm text-muted-foreground">
          Chargement…
        </main>
        <Footer />
      </div>
    );
  }

  if (!canAccessUnchk(state.user)) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <Navbar />
        <main className="flex-1">
          <UnchkAccessGate user={state.user} callbackURL="/renforcement" />
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />

      <main className="flex-1">
        {/* HERO SECTION */}
        <section className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-6">
              <Badge
                variant="outline"
                className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border-border text-[11px] font-bold tracking-wider uppercase text-muted-foreground h-auto"
              >
                <span className="w-2 h-2 rounded-full bg-[#FF5218]" aria-hidden="true" />
                <span>RENFORCEMENT · UNCHK · IDA</span>
              </Badge>

              <h1 className="text-[38px] sm:text-[52px] font-extrabold tracking-tight leading-[1.05] text-foreground">
                Le <span className="highlight-yellow">déclic</span> avant tes examens à
                l&apos;UNCHK<span className="text-[#FF5218]">.</span>
              </h1>

              <p className="text-base text-[#5C5953] leading-relaxed max-w-xl">
                On suit le programme et le rythme de ton semestre, UE par UE, avec nos propres
                cours : plus concrets, avec du code, des quiz et une vraie prépa examen.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href={`/renforcement/mon-semestre?level=${level}&semester=${semester}`}
                      className="px-6 h-12 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold"
                    />
                  }
                >
                  Voir mon semestre
                </Button>
                <Button
                  nativeButton={false}
                  variant="outline"
                  render={
                    <a
                      href="#tarifs"
                      className="px-6 h-12 rounded-xl bg-white hover:bg-muted border-input text-foreground text-sm font-bold"
                    />
                  }
                >
                  Voir les tarifs
                </Button>
              </div>

              <p className="text-xs text-muted-foreground">
                Filière ouverte : Informatique, Développement d&apos;Applications (IDA), de S1 à
                S5. Autres filières bientôt.
              </p>
            </div>

            {/* Right Interactive Semester Selector Card */}
            <div className="lg:col-span-6">
              <Card className="rounded-3xl border border-border bg-white ring-0 py-0 shadow-sm">
                <CardContent className="p-6 sm:p-7 space-y-5">
                  <h2 className="text-lg font-extrabold text-foreground">Trouve ton semestre</h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="renfo-univ" className="text-xs font-semibold text-muted-foreground">
                        Université
                      </Label>
                      <Select
                        value={university}
                        onValueChange={(value) => {
                          if (value !== null) setUniversity(value);
                        }}
                      >
                        <SelectTrigger
                          id="renfo-univ"
                          className="w-full !h-10 px-3 rounded-xl border-input bg-white text-sm font-medium"
                        >
                          <SelectValue>{university}</SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-border bg-white">
                          <SelectItem value="UNCHK" className="text-sm">
                            UNCHK
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label
                        htmlFor="renfo-filiere"
                        className="text-xs font-semibold text-muted-foreground"
                      >
                        Filière
                      </Label>
                      <Select
                        value={filiere}
                        onValueChange={(value) => {
                          if (value !== null) setSelectedFiliere(value);
                        }}
                      >
                        <SelectTrigger
                          id="renfo-filiere"
                          className="w-full !h-10 px-3 rounded-xl border-input bg-white text-sm font-medium"
                        >
                          <SelectValue>{filiere}</SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-border bg-white">
                          {filieres.length > 0 ? (
                            filieres.map((f) => (
                              <SelectItem
                                key={f.id}
                                value={f.name}
                                disabled={f.status !== 'Ouverte'}
                                className="text-sm"
                              >
                                {f.name}
                                {f.status !== 'Ouverte' ? ' (Bientôt)' : ''}
                              </SelectItem>
                            ))
                          ) : (
                            <SelectItem
                              value="Informatique, Développement d'Applications (IDA)"
                              className="text-sm"
                            >
                              Informatique, Développement d&apos;Applications (IDA)
                            </SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="block text-xs font-semibold text-muted-foreground">Niveau</span>
                    <div className="flex items-center gap-2">
                      {(['L1', 'L2', 'L3'] as const).map((lvl) => (
                        <Button
                          key={lvl}
                          type="button"
                          size="sm"
                          variant={level === lvl ? 'default' : 'outline'}
                          onClick={() => handleLevelClick(lvl)}
                          className={`px-4 h-8 rounded-full text-xs font-bold cursor-pointer ${
                            level === lvl
                              ? 'bg-[#141413] text-white hover:bg-[#2A2926]'
                              : 'bg-white border-input text-foreground'
                          }`}
                        >
                          {lvl}
                        </Button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="block text-xs font-semibold text-muted-foreground">Semestre</span>
                    <div className="flex items-center gap-2">
                      {semestersByLevel[level].map((sem) => (
                        <Button
                          key={sem}
                          type="button"
                          size="sm"
                          variant={semester === sem ? 'default' : 'outline'}
                          onClick={() => setSemester(sem)}
                          className={`px-4 h-8 rounded-full text-xs font-bold cursor-pointer ${
                            semester === sem
                              ? 'bg-[#141413] text-white hover:bg-[#2A2926]'
                              : 'bg-white border-input text-foreground'
                          }`}
                        >
                          {sem}
                        </Button>
                      ))}
                    </div>
                  </div>

                  {/* Live UE List */}
                  <div className="rounded-2xl bg-muted p-4 space-y-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      LES UE DU {semester} · {level}
                    </p>
                    <div className="space-y-2">
                      {ues.length === 0 ? (
                        <p className="text-xs text-muted-foreground py-2">
                          Aucune UE publiée pour ce semestre pour le moment.
                        </p>
                      ) : (
                        ues.map((ue) => (
                          <Link
                            key={ue.code}
                            href={`/renforcement/ue/${ue.code}`}
                            className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-white border border-border hover:border-[#141413] text-xs font-bold text-foreground transition-colors"
                          >
                            <span>{ue.title}</span>
                            <ChevronRight className="w-4 h-4 text-muted-foreground" />
                          </Link>
                        ))
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground pt-0.5">
                      {ues.length} UE configurée{ues.length > 1 ? 's' : ''} pour {level} ·{' '}
                      {semester}.
                    </p>
                  </div>

                  <Button
                    type="button"
                    onClick={() =>
                      router.push(`/renforcement/mon-semestre?level=${level}&semester=${semester}`)
                    }
                    className="w-full h-12 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer"
                  >
                    Voir mon semestre
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        </section>

        {/* COMMENT ÇA MARCHE */}
        <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12">
          <div className="space-y-2 mb-10">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
              COMMENT ÇA MARCHE
            </p>
            <h2 className="text-2xl sm:text-[34px] font-extrabold tracking-tight text-foreground max-w-xl">
              Chaque UE, de la première leçon à l&apos;examen.
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6">
            {[
              {
                num: '01',
                title: 'Cours',
                desc: "Chaque notion de l'UE réexpliquée simplement, avec du code à copier.",
              },
              {
                num: '02',
                title: 'Ressources',
                desc: 'Un guide complet PDF Learnity et des fiches de synthèse par chapitre.',
              },
              {
                num: '03',
                title: 'Quiz',
                desc: "Un quiz corrigé après chaque chapitre pour vérifier que c'est acquis.",
              },
              {
                num: '04',
                title: 'Prépa examen',
                desc: 'Un examen blanc chronométré, les questions à préparer et des flashcards.',
              },
              {
                num: '05',
                title: 'Séances live',
                desc: "Des séances Google Meet par UE avec l'équipe, et leurs replays.",
              },
            ].map((step) => (
              <div key={step.num} className="pt-5 border-t-2 border-[#141413] space-y-2">
                <span className="text-xs font-mono font-bold text-[#FF5218]">{step.num}</span>
                <h3 className="text-base font-extrabold text-foreground">{step.title}</h3>
                <p className="text-xs text-[#5C5953] leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* NOS PROPRES COURS */}
        <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 space-y-4">
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
                NOS PROPRES COURS
              </p>
              <h2 className="text-2xl sm:text-[32px] font-extrabold tracking-tight text-foreground">
                Le même programme, expliqué autrement.
              </h2>
              <p className="text-sm text-[#5C5953] leading-relaxed">
                Nous ne republions aucun cours officiel. Nous suivons le rythme de chaque UE avec
                des cours écrits par l&apos;équipe Learnity, avec des méthodes à jour et du code
                que tu peux lancer toi-même.
              </p>
            </div>
            <div className="lg:col-span-6">
              <CodeBlock
                language="NODE.JS · UE PROGRAMMATION WEB AVANCÉE"
                code={`app.get('/api/etudiants', async (req, res) => {
  const etudiants = await db.etudiant.findMany();
  res.json(etudiants);
});`}
              />
            </div>
          </div>
        </section>

        {/* TARIFS DU RENFORCEMENT */}
        <section id="tarifs" className="max-w-[1100px] mx-auto px-4 sm:px-6 py-14 space-y-10">
          <div className="text-center space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
              TARIFS DU RENFORCEMENT
            </p>
            <h2 className="text-3xl sm:text-[38px] font-extrabold tracking-tight text-foreground">
              Choisis ton accès au renforcement.
            </h2>
            <p className="text-sm text-muted-foreground">
              Paiement Wave ou Orange Money via WhatsApp. Sans engagement.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {getPlansForDisplay(state?.plans, 'reinforcement').map((plan) => {
              const highlighted = Boolean(plan.highlighted);
              const discount = getPlanDiscountPercent(plan, state?.plans);
              const badge = highlighted
                ? `${discount ? `−${discount} % · ` : ''}LE PLUS AVANTAGEUX`
                : discount
                  ? `−${discount} %`
                  : null;

              return (
                <Card
                  key={plan.id}
                  className={
                    highlighted
                      ? 'relative rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none overflow-visible'
                      : 'rounded-2xl border border-border ring-0 py-0 shadow-none'
                  }
                >
                  {badge && (
                    <Badge className="absolute -top-3 right-5 px-3 py-1 rounded-full bg-[#FF5218] text-white text-[10px] font-bold uppercase tracking-wider h-auto">
                      {badge}
                    </Badge>
                  )}
                  <CardContent className="p-7 h-full flex flex-col justify-between space-y-6">
                    <div className="space-y-4">
                      <div>
                        <h3
                          className={`text-sm font-bold ${
                            highlighted ? 'text-white' : 'text-foreground'
                          }`}
                        >
                          {plan.name}
                        </h3>
                        <p
                          className={`text-3xl font-extrabold mt-2 tabular-nums ${
                            highlighted ? 'text-white' : 'text-foreground'
                          }`}
                        >
                          {formatFcfa(plan.priceFcfa)}{' '}
                          {plan.periodLabel && (
                            <span
                              className={`text-xs font-medium ${
                                highlighted ? 'text-[#A6A199]' : 'text-muted-foreground'
                              }`}
                            >
                              {plan.periodLabel}
                            </span>
                          )}{' '}
                          {plan.originalPriceFcfa && (
                            <span className="text-sm line-through text-muted-foreground font-normal">
                              {plan.originalPriceFcfa.toLocaleString('fr-FR')}
                            </span>
                          )}
                        </p>
                        <p
                          className={`text-xs mt-1.5 ${
                            highlighted ? 'text-[#A6A199]' : 'text-muted-foreground'
                          }`}
                        >
                          {plan.description}
                        </p>
                      </div>
                      {plan.features.length > 0 && (
                        <ul
                          className={`space-y-2.5 text-sm ${
                            highlighted ? 'text-[#E8E5DE]' : 'text-[#3D3B37]'
                          }`}
                        >
                          {plan.features.map((feature) => (
                            <li key={feature}>• {feature}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <Button
                      nativeButton={false}
                      render={
                        <Link
                          href={`/paiement?plan=${plan.id}&from=renforcement`}
                          className={
                            highlighted
                              ? 'w-full h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-sm font-bold'
                              : 'w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold'
                          }
                        />
                      }
                    >
                      {getPlanCtaLabel(plan)}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <p className="text-center text-xs text-muted-foreground">
            Paiement Wave ou Orange Money via WhatsApp. Sans engagement. Rappel 3 jours avant la
            fin, puis 5 jours de grâce.
          </p>
        </section>

        {/* FAQ & Indépendance UNCHK */}
        <section className="max-w-[780px] mx-auto px-4 sm:px-6 pb-10 space-y-6">
          <h2 className="text-2xl font-extrabold tracking-tight text-foreground">
            Questions fréquentes
          </h2>

          <Card className="rounded-2xl border border-border ring-0 py-0 overflow-hidden shadow-none">
            <Accordion defaultValue={['0']}>
              {RENFO_FAQS.map((faq, idx) => (
                <AccordionItem
                  key={faq.q}
                  value={String(idx)}
                  className="border-b border-border last:border-b-0"
                >
                  <AccordionTrigger className="px-6 py-4 text-sm font-bold text-foreground hover:no-underline cursor-pointer">
                    {faq.q}
                  </AccordionTrigger>
                  <AccordionContent className="px-6 pb-5 text-sm text-muted-foreground leading-relaxed">
                    {faq.a}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </Card>

          <div className="space-y-1.5 text-xs text-muted-foreground">
            <p>
              <strong className="text-foreground">Autres filières bientôt :</strong> Arts
              graphiques et numériques, et d&apos;autres au fur et à mesure.
            </p>
            <p>
              Learnity est indépendant de l&apos;UNCHK. Cours conçus par l&apos;équipe Learnity en
              suivant le programme.
            </p>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
