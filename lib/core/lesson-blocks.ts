export type ComparisonTone = 'danger' | 'success' | 'orange' | 'neutral';
export type ZoneTone = 'green' | 'orange' | 'red' | 'neutral';
export type CalloutTone = 'info' | 'warning' | 'accent' | 'dark';
export type AtelierSignalTone = 'dark' | 'orange' | 'green' | 'amber';

export interface MarkdownBlock {
  type: 'markdown';
  title?: string;
  content: string;
}

export interface CodeContentBlock {
  type: 'code';
  title?: string;
  language: string;
  code: string;
}

export interface TableContentBlock {
  type: 'table';
  title?: string;
  headers: string[];
  rows: string[][];
}

export interface ComparisonColumn {
  title: string;
  tone: ComparisonTone;
  items: string[];
}

export interface ComparisonContentBlock {
  type: 'comparison';
  title?: string;
  left: ComparisonColumn;
  right: ComparisonColumn;
}

export interface ZoneCard {
  title: string;
  tone: ZoneTone;
  body: string;
}

export interface ZonesContentBlock {
  type: 'zones';
  title?: string;
  cards: ZoneCard[];
}

export interface CalloutContentBlock {
  type: 'callout';
  title: string;
  tone: CalloutTone;
  body: string;
}

export interface AtelierStep {
  number: number;
  label: string;
  tone: AtelierSignalTone;
  content: string;
}

export interface LiveCodingAtelierBlock {
  type: 'live_coding_atelier';
  title: string;
  duration?: string;
  fileTarget?: string;
  steps: AtelierStep[];
}

export interface ChecklistColumn {
  title: string;
  items: string[];
}

export interface ChecklistContentBlock {
  type: 'checklist';
  title: string;
  columns: ChecklistColumn[];
}

export interface SpacedRepetitionRow {
  due: string;
  challenge: string;
  duration: string;
}

export interface SpacedRepetitionBlock {
  type: 'spaced_repetition';
  title: string;
  rows: SpacedRepetitionRow[];
}

export interface ImageContentBlock {
  type: 'image';
  title?: string;
  url: string;
  alt?: string;
  caption?: string;
  layout?: 'full' | 'centered' | 'compact';
}

export interface StoryScenarioChoice {
  id: string;
  label: string;
  outcome: string;
  isRecommended?: boolean;
}

export interface StoryScenarioBlock {
  type: 'story_scenario';
  title: string;
  character?: string;
  context: string;
  question: string;
  choices: StoryScenarioChoice[];
}

export interface LessonFlashcardItem {
  id: string;
  front: string;
  back: string;
  example?: string;
}

export interface FlashcardsDeckBlock {
  type: 'flashcards_deck';
  title: string;
  cards: LessonFlashcardItem[];
}

export interface SpotTheBugBlock {
  type: 'spot_the_bug';
  title: string;
  language: string;
  prompt: string;
  code: string;
  bugLine: number;
  hint?: string;
  explanation: string;
  fixedLine?: string;
}

export interface MicroCheckOption {
  id: string;
  text: string;
}

export interface MicroCheckBlock {
  type: 'micro_check';
  title?: string;
  question: string;
  options: MicroCheckOption[];
  correctOptionId: string;
  explanation: string;
}

export type InteractiveBlockType =
  | 'story_scenario'
  | 'flashcards_deck'
  | 'spot_the_bug'
  | 'micro_check';

export type LessonContentBlock =
  | MarkdownBlock
  | CodeContentBlock
  | TableContentBlock
  | ComparisonContentBlock
  | ZonesContentBlock
  | CalloutContentBlock
  | LiveCodingAtelierBlock
  | ChecklistContentBlock
  | SpacedRepetitionBlock
  | ImageContentBlock
  | StoryScenarioBlock
  | FlashcardsDeckBlock
  | SpotTheBugBlock
  | MicroCheckBlock;

export function createDefaultInteractiveBlock(
  type: InteractiveBlockType
): StoryScenarioBlock | FlashcardsDeckBlock | SpotTheBugBlock | MicroCheckBlock {
  switch (type) {
    case 'story_scenario':
      return {
        type: 'story_scenario',
        title: 'Mission terrain : incident en production',
        character: 'Awa · Lead Dev',
        context:
          'Un client signale que le bouton de validation ne répond plus sur mobile depuis la dernière mise à jour.',
        question: 'Quelle est ta première action ?',
        choices: [
          {
            id: 'c1',
            label: 'Reproduire le bug et inspecter la console',
            outcome:
              'Excellent réflexe ! Observer l’erreur exacte avant de modifier le code évite de deviner à l’aveugle.',
            isRecommended: true,
          },
          {
            id: 'c2',
            label: 'Réécrire tout le composant directement',
            outcome:
              'Risqué : sans diagnostic précis, tu risques d’introduire d’autres régressions.',
            isRecommended: false,
          },
        ],
      };
    case 'flashcards_deck':
      return {
        type: 'flashcards_deck',
        title: 'Flashcards éclair',
        cards: [
          {
            id: 'fc1',
            front: 'Quelle est la différence entre let et const ?',
            back: 'const interdit la réassignation de la variable, alors que let l’autorise.',
            example: 'const maxScore = 100;',
          },
          {
            id: 'fc2',
            front: 'Pourquoi préférer === à == en JavaScript ?',
            back: '=== compare à la fois la valeur et le type, évitant les conversions implicites piégeuses.',
            example: "'5' === 5 // false",
          },
        ],
      };
    case 'spot_the_bug':
      return {
        type: 'spot_the_bug',
        title: 'Trouve le bug',
        language: 'JavaScript',
        prompt: 'Clique sur la ligne qui empêche ce calcul de moyenne de fonctionner.',
        code: `function moyenne(notes) {\n  let total = 0;\n  for (let i = 0; i <= notes.length; i++) {\n    total += notes[i];\n  }\n  return total / notes.length;\n}`,
        bugLine: 3,
        hint: 'Regarde bien la condition de fin de la boucle for.',
        explanation:
          'Avec `i <= notes.length`, la boucle lit un élément hors limite (`undefined`), ce qui donne `NaN`. Il faut `i < notes.length`.',
        fixedLine: '  for (let i = 0; i < notes.length; i++) {',
      };
    case 'micro_check':
      return {
        type: 'micro_check',
        title: 'Check-in express',
        question: 'Que renvoie `[1, 2, 3].map((n) => n * 2)` ?',
        options: [
          { id: 'o1', text: '[2, 4, 6]' },
          { id: 'o2', text: '6' },
          { id: 'o3', text: 'undefined' },
        ],
        correctOptionId: 'o1',
        explanation:
          '`map` crée un nouveau tableau contenant le résultat de la fonction appliquée à chaque élément.',
      };
  }
}

export interface PdfPlanChapter {
  order: number;
  code: string;
  title: string;
  description: string;
  pageStart: number;
  pageEnd: number;
  hasAtelier: boolean;
  hasAuditIa: boolean;
  isQuizOrSummary: boolean;
}

export interface PdfCoursePlan {
  title: string;
  subtitle: string;
  domain: string;
  technology: string;
  level: 'Débutant' | 'Intermédiaire' | 'Avancé';
  prerequisites: string;
  objectives: string[];
  tags: string[];
  totalDuration: string;
  totalPages: number;
  chapters: PdfPlanChapter[];
  detectedQuizCount: number;
  detectedAtelierCount: number;
  detectedAuditCount: number;
}
