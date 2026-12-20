'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  AutomatedTestCase,
  AutomatedTestKind,
  CodeLanguage,
  ExecutionResult,
} from '@/lib/core/lab-types';
import {
  buildFunctionCallAssertion,
  parseFunctionCallAssertion,
} from '@/lib/core/test-builder';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export interface CertificationReport {
  certified: boolean;
  redPassed: boolean;
  greenPassed: boolean;
  starterResult: ExecutionResult;
  solutionResult: ExecutionResult;
}

interface TestBuilderPanelProps {
  primaryLanguage: CodeLanguage;
  tests: AutomatedTestCase[];
  certification: CertificationReport | null;
  certifying: boolean;
  onChangeTests: (tests: AutomatedTestCase[]) => void;
  onCertify: () => void;
}

export function TestBuilderPanel({
  primaryLanguage,
  tests,
  certification,
  certifying,
  onChangeTests,
  onCertify,
}: TestBuilderPanelProps) {
  const [expertIds, setExpertIds] = useState<Record<string, boolean>>({});

  const addTest = () => {
    const id = `t_${Date.now().toString(36)}_${tests.length + 1}`;
    const defaultKind: AutomatedTestKind =
      primaryLanguage === 'html'
        ? 'html_contains'
        : primaryLanguage === 'css'
          ? 'css_contains'
          : 'js_eval';

    const nextTest: AutomatedTestCase =
      defaultKind === 'js_eval'
        ? {
            id,
            kind: 'js_eval',
            ...buildFunctionCallAssertion({
              fnName: 'solution',
              argsJson: '1',
              expectedJson: '1',
            }),
            hint: '',
          }
        : {
            id,
            kind: defaultKind,
            label:
              defaultKind === 'html_contains'
                ? 'Le HTML contient <main>'
                : 'Le CSS contient display',
            expectedPattern: defaultKind === 'html_contains' ? '<main' : 'display',
            hint: '',
          };

    onChangeTests([...tests, nextTest]);
  };

  const updateTest = (index: number, patch: Partial<AutomatedTestCase>) => {
    onChangeTests(tests.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  };

  const removeTest = (index: number) => {
    onChangeTests(tests.filter((_, i) => i !== index));
  };

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4 bg-[#141413] text-[#FAF8F5]">
      {/* Header + Certify */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#262522]">
        <div>
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#E5E0D7]">
            Tests automatisés ({tests.length})
          </h3>
          <p className="text-[11px] text-[#8C877E]">
            Constructeur visuel ou assertions JS libres.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={certifying || tests.length === 0}
            onClick={onCertify}
            className="h-8 px-3 rounded-lg bg-[#262522] hover:bg-[#35332E] text-[#FAF8F5] border border-[#3B3932] text-xs font-bold cursor-pointer"
          >
            {certifying ? (
              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 mr-1.5 text-[#FF5218]" />
            )}
            Certifier Red/Green
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={addTest}
            className="h-8 px-3 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 mr-1" />
            Ajouter
          </Button>
        </div>
      </div>

      {/* Red / Green Certification Banner */}
      {certification && (
        <div
          className={`rounded-xl border p-3 space-y-2 text-xs ${
            certification.certified
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-100'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-100'
          }`}
        >
          <div className="flex items-center justify-between gap-2 font-bold">
            <span>
              {certification.certified
                ? 'Exercice certifié Red / Green'
                : 'Certification incomplète'}
            </span>
            <span className="font-mono text-[10px] opacity-80">
              {certification.solutionResult.durationMs} ms
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
            <div
              className={`rounded-lg px-2.5 py-2 border flex items-center gap-2 ${
                certification.redPassed
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-red-500/15 border-red-500/30 text-red-200'
              }`}
            >
              {certification.redPassed ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
              )}
              <span>
                Départ : {certification.starterResult.passedCount}/
                {certification.starterResult.totalTests}
                {certification.redPassed ? ' (échoue bien)' : ' (ne devrait pas tout valider)'}
              </span>
            </div>
            <div
              className={`rounded-lg px-2.5 py-2 border flex items-center gap-2 ${
                certification.greenPassed
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-red-500/15 border-red-500/30 text-red-200'
              }`}
            >
              {certification.greenPassed ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
              )}
              <span>
                Solution : {certification.solutionResult.passedCount}/
                {certification.solutionResult.totalTests}
                {certification.greenPassed ? ' (100 % valide)' : ' (échec sur la solution)'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Tests list */}
      <div className="space-y-3">
        {tests.map((test, idx) => {
          const parsedFn =
            test.kind === 'js_eval' ? parseFunctionCallAssertion(test.assertionCode) : null;
          const isExpert =
            test.kind === 'js_eval' && (expertIds[test.id] ?? !parsedFn);

          return (
            <div
              key={test.id}
              className="rounded-xl bg-[#1B1A17] border border-[#2C2A25] p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono font-bold text-[#FF8A65]">
                    Test #{idx + 1}
                  </span>
                  {test.kind === 'js_eval' && (
                    <div className="inline-flex rounded-md bg-[#141413] p-0.5 border border-[#2C2A25]">
                      <button
                        type="button"
                        onClick={() =>
                          setExpertIds((prev) => ({ ...prev, [test.id]: false }))
                        }
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                          !isExpert ? 'bg-[#2E2C27] text-white' : 'text-[#8C877E]'
                        }`}
                      >
                        Visuel
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setExpertIds((prev) => ({ ...prev, [test.id]: true }))
                        }
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                          isExpert ? 'bg-[#2E2C27] text-white' : 'text-[#8C877E]'
                        }`}
                      >
                        JS Expert
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => removeTest(idx)}
                  className="text-[11px] text-red-400 hover:text-red-300 inline-flex items-center gap-1 cursor-pointer"
                  aria-label={`Supprimer le test ${idx + 1}`}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2 space-y-1">
                  <Label className="text-[10px] text-[#9B968C]">Intitulé étudiant</Label>
                  <Input
                    value={test.label}
                    onChange={(e) => updateTest(idx, { label: e.target.value })}
                    className="h-8 rounded-lg bg-[#141413] border-[#32302B] text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] text-[#9B968C]">Type</Label>
                  <select
                    value={test.kind}
                    onChange={(e) =>
                      updateTest(idx, { kind: e.target.value as AutomatedTestKind })
                    }
                    className="w-full h-8 px-2 rounded-lg bg-[#141413] border border-[#32302B] text-xs text-white"
                  >
                    <option value="js_eval">Fonction / JS</option>
                    <option value="html_contains">HTML contient</option>
                    <option value="css_contains">CSS contient</option>
                    <option value="console_includes">Console contient</option>
                  </select>
                </div>
              </div>

              {test.kind === 'js_eval' && !isExpert ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[10px] text-[#9B968C]">Fonction</Label>
                    <Input
                      value={parsedFn?.fnName ?? 'solution'}
                      onChange={(e) => {
                        const built = buildFunctionCallAssertion({
                          fnName: e.target.value,
                          argsJson: parsedFn?.argsJson ?? '',
                          expectedJson: parsedFn?.expectedJson ?? 'true',
                        });
                        updateTest(idx, built);
                      }}
                      placeholder="calculerRemise"
                      className="h-8 rounded-lg bg-[#141413] border-[#32302B] text-xs font-mono text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] text-[#9B968C]">Arguments (JSON)</Label>
                    <Input
                      value={parsedFn?.argsJson ?? ''}
                      onChange={(e) => {
                        const built = buildFunctionCallAssertion({
                          fnName: parsedFn?.fnName ?? 'solution',
                          argsJson: e.target.value,
                          expectedJson: parsedFn?.expectedJson ?? 'true',
                        });
                        updateTest(idx, built);
                      }}
                      placeholder="1000, 20"
                      className="h-8 rounded-lg bg-[#141413] border-[#32302B] text-xs font-mono text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] text-[#9B968C]">Attendu (JSON)</Label>
                    <Input
                      value={parsedFn?.expectedJson ?? 'true'}
                      onChange={(e) => {
                        const built = buildFunctionCallAssertion({
                          fnName: parsedFn?.fnName ?? 'solution',
                          argsJson: parsedFn?.argsJson ?? '',
                          expectedJson: e.target.value,
                        });
                        updateTest(idx, built);
                      }}
                      placeholder="800"
                      className="h-8 rounded-lg bg-[#141413] border-[#32302B] text-xs font-mono text-white"
                    />
                  </div>
                </div>
              ) : test.kind === 'js_eval' ? (
                <div className="space-y-1">
                  <Label className="text-[10px] text-[#9B968C]">
                    Assertion JS (doit retourner true)
                  </Label>
                  <Input
                    value={test.assertionCode ?? ''}
                    onChange={(e) => updateTest(idx, { assertionCode: e.target.value })}
                    placeholder="typeof maFonction === 'function' && maFonction(2) === 4"
                    className="h-8 rounded-lg bg-[#141413] border-[#32302B] text-xs font-mono text-white"
                  />
                </div>
              ) : (
                <div className="space-y-1">
                  <Label className="text-[10px] text-[#9B968C]">Motif attendu</Label>
                  <Input
                    value={test.expectedPattern ?? ''}
                    onChange={(e) => updateTest(idx, { expectedPattern: e.target.value })}
                    placeholder="Ex: display: grid ou <header"
                    className="h-8 rounded-lg bg-[#141413] border-[#32302B] text-xs font-mono text-white"
                  />
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-[10px] text-[#9B968C]">
                  Indice en cas d’échec (optionnel)
                </Label>
                <Input
                  value={test.hint ?? ''}
                  onChange={(e) => updateTest(idx, { hint: e.target.value })}
                  placeholder="Vérifie le nom exact de la fonction ou la valeur retournée..."
                  className="h-8 rounded-lg bg-[#141413] border-[#32302B] text-xs text-white"
                />
              </div>
            </div>
          );
        })}

        {tests.length === 0 && (
          <div className="rounded-xl border border-dashed border-[#32302B] py-10 text-center space-y-2">
            <p className="text-xs text-[#8C877E]">Aucun test automatisé configuré.</p>
            <Button
              type="button"
              size="sm"
              onClick={addTest}
              className="h-8 px-3 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 mr-1" />
              Créer le premier test
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
