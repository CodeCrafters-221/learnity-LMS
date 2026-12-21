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
  | ImageContentBlock;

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
