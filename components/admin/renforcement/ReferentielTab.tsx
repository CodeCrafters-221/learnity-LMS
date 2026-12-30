'use client';

import type { Dispatch, FormEvent, SetStateAction } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight, GripVertical, Trash2 } from 'lucide-react';
import type { Course, FiliereItem, UeDirectoryItem } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  getFiliereSemesters,
  suggestUeCode,
  ueBelongsToFiliere,
} from './helpers';

export interface ReferentielTabProps {
  filieres: FiliereItem[];
  ues: UeDirectoryItem[];
  courseByUeCode: Map<string, Course>;
  expandedFilieres: Record<string, boolean>;
  setExpandedFilieres: Dispatch<SetStateAction<Record<string, boolean>>>;
  expandedSemesters: Record<string, boolean>;
  setExpandedSemesters: Dispatch<SetStateAction<Record<string, boolean>>>;
  activeSemester: string;
  semesterOptions: string[];
  setSemester: (v: string) => void;
  code: string;
  setCode: (v: string) => void;
  title: string;
  setTitle: (v: string) => void;
  academicYear: string;
  setAcademicYear: (v: string) => void;
  yearOptions: string[];
  addingYear: boolean;
  setAddingYear: Dispatch<SetStateAction<boolean>>;
  newYearInput: string;
  setNewYearInput: (v: string) => void;
  onAddCustomYear: () => void;
  onCreateUe: (e: FormEvent) => void;
  onEditFiliere: (fil: FiliereItem) => void;
  onDeleteFiliere: (id: string, name: string) => Promise<void> | void;
  onEditUe: (ue: UeDirectoryItem) => void;
  onDeleteUe: (code: string, title: string) => Promise<void> | void;
  onOpenCreateCourseForUe: (ue: UeDirectoryItem) => void;
}

export function ReferentielTab({
  filieres,
  ues,
  courseByUeCode,
  expandedFilieres,
  setExpandedFilieres,
  expandedSemesters,
  setExpandedSemesters,
  activeSemester,
  semesterOptions,
  setSemester,
  code,
  setCode,
  title,
  setTitle,
  academicYear,
  setAcademicYear,
  yearOptions,
  addingYear,
  setAddingYear,
  newYearInput,
  setNewYearInput,
  onAddCustomYear,
  onCreateUe,
  onEditFiliere,
  onDeleteFiliere,
  onEditUe,
  onDeleteUe,
  onOpenCreateCourseForUe,
}: ReferentielTabProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Hierarchical Tree */}
      <Card className="lg:col-span-8 rounded-2xl border border-border ring-0 py-0 shadow-none divide-y divide-border overflow-hidden">
        <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-2 bg-background">
          <div className="flex items-center gap-2 text-sm font-extrabold text-foreground">
            <GripVertical className="w-4 h-4 text-[#BDB8AF]" />
            <span>UNCHK — Université numérique Cheikh Hamidou Kane</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const nextF: Record<string, boolean> = {};
                const nextS: Record<string, boolean> = {};
                for (const f of filieres) {
                  nextF[f.id] = true;
                  for (const s of getFiliereSemesters(f)) {
                    nextS[`${f.id}-${s.semCode}`] = true;
                  }
                }
                setExpandedFilieres(nextF);
                setExpandedSemesters(nextS);
              }}
              className="text-[11px] font-bold text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Tout déplier
            </button>
            <span className="text-[#D8D4CC]">·</span>
            <button
              type="button"
              onClick={() => {
                const nextF: Record<string, boolean> = {};
                for (const f of filieres) nextF[f.id] = false;
                setExpandedFilieres(nextF);
                setExpandedSemesters({});
              }}
              className="text-[11px] font-bold text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Tout replier
            </button>
            <Badge className="px-2.5 py-0.5 rounded bg-[#FCE068] text-[#141413] text-[10px] font-bold h-auto">
              {filieres.length} filière(s)
            </Badge>
          </div>
        </div>

        {/* Filières dynamiques (repliables) */}
        {filieres.map((fil) => {
          const filUeCount = ues.filter((u) => ueBelongsToFiliere(u, fil)).length;
          const isFilOpen = Boolean(expandedFilieres[fil.id]);
          const toggleFil = () =>
            setExpandedFilieres((prev) => ({ ...prev, [fil.id]: !prev[fil.id] }));

          return (
            <div key={fil.id} className="divide-y divide-border">
              <div className="px-5 sm:px-7 py-3.5 flex items-center justify-between gap-2 hover:bg-background/80 transition-colors">
                <button
                  type="button"
                  onClick={toggleFil}
                  aria-expanded={isFilOpen}
                  className="flex items-center gap-2 text-sm font-bold text-foreground min-w-0 text-left flex-1 cursor-pointer"
                >
                  {isFilOpen ? (
                    <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                  )}
                  <span className="truncate">
                    {fil.name.includes(`(${fil.code})`)
                      ? fil.name
                      : `${fil.name} (${fil.code})`}
                  </span>
                  <Badge
                    variant="secondary"
                    className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-[10px] font-bold h-auto shrink-0"
                  >
                    {filUeCount} UE
                  </Badge>
                </button>
                <div className="flex items-center gap-3 shrink-0">
                  <Badge
                    variant="secondary"
                    className={`px-2 py-0.5 rounded text-[10px] font-bold h-auto ${
                      fil.status === 'Ouverte'
                        ? 'bg-[#EAF7EF] text-[#1D9A56]'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {fil.status}
                  </Badge>
                  <Button
                    type="button"
                    variant="link"
                    onClick={() => onEditFiliere({ ...fil })}
                    className="h-auto p-0 text-xs font-bold text-[#D94312] cursor-pointer"
                  >
                    Modifier
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => void onDeleteFiliere(fil.id, fil.name)}
                    aria-label={`Supprimer ${fil.name}`}
                    className="h-7 w-7 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>

              {isFilOpen &&
                getFiliereSemesters(fil).map(({ semCode, level: lvl }) => {
                  const semUes = ues.filter(
                    (u) => u.semester === semCode && ueBelongsToFiliere(u, fil)
                  );
                  const semKey = `${fil.id}-${semCode}`;
                  const isSemOpen =
                    expandedSemesters[semKey] !== undefined
                      ? expandedSemesters[semKey]
                      : semUes.length > 0;
                  const semLabel = `${fil.code} · ${semCode} · ${lvl}`;
                  return (
                    <div key={semKey} className="divide-y divide-border">
                      <div className="px-7 sm:px-11 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs bg-background/70 hover:bg-muted transition-colors">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSemesters((prev) => ({
                              ...prev,
                              [semKey]: !isSemOpen,
                            }))
                          }
                          aria-expanded={isSemOpen}
                          className="flex items-center gap-2 font-bold text-foreground cursor-pointer"
                        >
                          {isSemOpen ? (
                            <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                          )}
                          {semCode} · {lvl}
                        </button>
                        <div className="flex items-center gap-2">
                          <Badge
                            variant="secondary"
                            className={`px-2 py-0.5 rounded font-bold text-[10px] h-auto ${
                              semUes.length > 0
                                ? 'bg-[#FFEFE8] text-[#D94312]'
                                : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {semUes.length > 0 ? `${semUes.length} UE` : '0 UE'}
                          </Badge>
                          <button
                            type="button"
                            onClick={() => {
                              setSemester(semLabel);
                              setCode(suggestUeCode(semLabel, ues));
                              setExpandedFilieres((prev) => ({ ...prev, [fil.id]: true }));
                              setExpandedSemesters((prev) => ({ ...prev, [semKey]: true }));
                              setTimeout(
                                () => document.getElementById('ue-title-input')?.focus(),
                                50
                              );
                            }}
                            className="text-[11px] font-bold text-[#FF5218] hover:underline cursor-pointer"
                          >
                            + UE ici
                          </button>
                        </div>
                      </div>
                      {isSemOpen &&
                        semUes.map((ue) => {
                          const linkedCourse = courseByUeCode.get(ue.code.toUpperCase());
                          return (
                            <div
                              key={`${fil.id}-${ue.code}`}
                              className="px-10 sm:px-14 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                            >
                              <span className="flex items-center gap-2 text-foreground font-medium min-w-0">
                                <GripVertical className="w-3.5 h-3.5 text-[#BDB8AF] shrink-0" />
                                <span className="truncate">
                                  <strong className="font-mono">{ue.code}</strong> · {ue.title}
                                </span>
                              </span>
                              <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto max-w-full">
                                <span className="text-[11px] font-mono text-muted-foreground">
                                  {ue.credits} cr.
                                </span>
                                <Badge
                                  variant="secondary"
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold h-auto ${
                                    ue.status === 'Publiée'
                                      ? 'bg-[#EAF7EF] text-[#1D9A56]'
                                      : 'bg-muted text-muted-foreground'
                                  }`}
                                >
                                  {ue.status}
                                </Badge>
                                {linkedCourse ? (
                                  <Link
                                    href={`/admin/cours/${linkedCourse.id}`}
                                    className="px-2.5 py-1 rounded-lg bg-[#141413] hover:bg-[#2A2926] text-white text-[11px] font-bold"
                                  >
                                    Ouvrir le cours ({linkedCourse.lessonCount})
                                  </Link>
                                ) : (
                                  <Button
                                    type="button"
                                    size="xs"
                                    onClick={() => onOpenCreateCourseForUe(ue)}
                                    className="h-6 px-2.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    + Créer le cours
                                  </Button>
                                )}
                                <Button
                                  type="button"
                                  variant="link"
                                  onClick={() => onEditUe({ ...ue })}
                                  className="h-auto p-0 text-xs font-bold text-[#D94312] cursor-pointer"
                                >
                                  Modifier
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  onClick={() => void onDeleteUe(ue.code, ue.title)}
                                  aria-label={`Supprimer ${ue.code}`}
                                  className="h-7 w-7 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                                <Link
                                  href={`/renforcement/ue/${ue.code}`}
                                  className="text-xs font-semibold text-foreground hover:text-[#FF5218]"
                                >
                                  Voir ↗
                                </Link>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  );
                })}
              {isFilOpen && fil.code.toUpperCase() === 'IDA' && (
                <div className="px-11 py-3 flex items-center justify-between text-xs text-muted-foreground">
                  <span className="flex items-center gap-2">
                    <GripVertical className="w-3.5 h-3.5 text-[#BDB8AF]" />
                    S6 · L3 — projet tuteuré, sans examen écrit
                  </span>
                  <Badge
                    variant="secondary"
                    className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-[10px] font-bold h-auto"
                  >
                    Non couvert
                  </Badge>
                </div>
              )}
            </div>
          );
        })}
      </Card>

      {/* Right Nouvelle UE Form */}
      <Card className="lg:col-span-4 rounded-2xl border border-border ring-0 py-0 shadow-none">
        <CardContent className="p-6">
          <form onSubmit={onCreateUe} className="space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-foreground">Nouvelle UE</h2>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Crée la matière ici, puis clique sur{' '}
                <strong className="text-foreground">+ Créer le cours</strong> à côté d&apos;elle
                pour ajouter vidéos et PDF.
              </p>
            </div>

            <div className="space-y-1">
              <Label htmlFor="ue-sem" className="text-xs font-semibold text-foreground">
                Semestre
              </Label>
              <Select
                value={activeSemester}
                onValueChange={(value) => {
                  if (value !== null) {
                    setSemester(value);
                    setCode(suggestUeCode(value, ues));
                  }
                }}
              >
                <SelectTrigger
                  id="ue-sem"
                  className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs"
                >
                  <SelectValue>{activeSemester}</SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  {semesterOptions.map((sem) => (
                    <SelectItem key={sem} value={sem} className="text-xs">
                      {sem}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="ue-code" className="text-xs font-semibold text-foreground">
                Code
              </Label>
              <Input
                id="ue-code"
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="h-10 px-3 rounded-xl border-input text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="ue-title-input" className="text-xs font-semibold text-foreground">
                Intitulé
              </Label>
              <Input
                id="ue-title-input"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Intitulé de l'UE"
                className="h-10 px-3 rounded-xl border-input text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ue-year" className="text-xs font-semibold text-foreground">
                  Année académique
                </Label>
                <button
                  type="button"
                  onClick={() => setAddingYear((prev) => !prev)}
                  className="text-[11px] font-bold text-[#FF5218] hover:underline cursor-pointer"
                >
                  {addingYear ? 'Annuler' : '+ Ajouter une année'}
                </button>
              </div>
              <Select
                value={academicYear}
                onValueChange={(value) => {
                  if (value !== null) setAcademicYear(value);
                }}
              >
                <SelectTrigger
                  id="ue-year"
                  className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs"
                >
                  <SelectValue>{academicYear}</SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  {yearOptions.map((yr) => (
                    <SelectItem key={yr} value={yr} className="text-xs">
                      {yr}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {addingYear && (
                <div className="flex items-center gap-2 pt-1">
                  <Input
                    type="text"
                    value={newYearInput}
                    onChange={(e) => setNewYearInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        onAddCustomYear();
                      }
                    }}
                    placeholder="Ex. 2032 ou 2032-2033"
                    className="h-9 px-3 rounded-xl border-input text-xs font-mono"
                  />
                  <Button
                    type="button"
                    size="xs"
                    onClick={onAddCustomYear}
                    className="h-9 px-3 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    OK
                  </Button>
                </div>
              )}
            </div>

            <Button
              type="submit"
              className="w-full h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
            >
              Créer l&apos;UE
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
