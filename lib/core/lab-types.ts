export type CodeLanguage = 'html' | 'css' | 'javascript' | 'typescript';

export type WorkspaceFileLanguage = CodeLanguage | 'jsx' | 'tsx' | 'json';

export type CoursePracticeRuntime =
  | 'web-static'
  | 'react-sandpack'
  | 'nextjs-sandbox'
  | 'codesandbox-embed';

export type LabDifficulty = 'Débutant' | 'Intermédiaire' | 'Avancé';

export type WorkspaceTabKey = 'html' | 'css' | 'js' | 'ts';

export interface WorkspaceFiles {
  html: string;
  css: string;
  js: string;
  ts: string;
}

export interface ScrimCheckpoint {
  id: string;
  order: number;
  label: string;
  note: string;
  kind: 'start' | 'step' | 'solution';
  files: WorkspaceFiles;
  audioUrl?: string;
  audioDurationSec?: number;
  focusFile?: WorkspaceTabKey;
}

export type AutomatedTestKind =
  | 'js_eval'
  | 'html_contains'
  | 'css_contains'
  | 'console_includes';

export interface AutomatedTestCase {
  id: string;
  label: string;
  kind: AutomatedTestKind;
  /** Expression JS évaluée dans le contexte sandbox (ex: "typeof saluer === 'function' && saluer('Aminata') === 'Bonjour Aminata'") */
  assertionCode?: string;
  /** Motif attendu dans HTML, CSS ou console stdout */
  expectedPattern?: string;
  /** Optionnel: expression regex (sans flag dangereux) */
  regexPattern?: string;
  hint?: string;
}

export interface TestCaseResult {
  id: string;
  label: string;
  passed: boolean;
  message: string;
  hint?: string;
}

export interface SandboxConsoleLine {
  level: 'log' | 'warn' | 'error' | 'info';
  text: string;
}

export interface ExecutionResult {
  ok: boolean;
  timedOut: boolean;
  memoryLimitExceeded: boolean;
  durationMs: number;
  consoleLines: SandboxConsoleLine[];
  testResults: TestCaseResult[];
  allPassed: boolean;
  passedCount: number;
  totalTests: number;
  errorMessage?: string;
  transpiledJs?: string;
}

export interface CodingExercise {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: 'HTML/CSS' | 'JavaScript' | 'TypeScript' | 'DOM' | 'React' | 'Next.js';
  primaryLanguage: CodeLanguage;
  difficulty: LabDifficulty;
  durationMinutes: number;
  xpReward: number;
  courseSlug?: string;
  chapterId?: string;
  lessonId?: string;
  unlockAfterPercent?: number;
  objectives: string[];
  instructions: string[];
  validationCriteria: string[];
  starterFiles: WorkspaceFiles;
  tests: AutomatedTestCase[];
  solutionFiles: WorkspaceFiles;
  solutionExplanation: string;
  sandboxUrl?: string;
  scrimSteps?: ScrimCheckpoint[];
  isPublished: boolean;
}

export interface CodingChallenge {
  id: string;
  slug: string;
  title: string;
  description: string;
  primaryLanguage: 'javascript' | 'typescript';
  difficulty: LabDifficulty;
  estimatedMinutes: number;
  xpReward: number;
  tags: string[];
  objectives: string[];
  instructions: string[];
  validationCriteria: string[];
  starterFiles: WorkspaceFiles;
  tests: AutomatedTestCase[];
  solutionFiles: WorkspaceFiles;
  solutionExplanation: string;
  sandboxUrl?: string;
  scrimSteps?: ScrimCheckpoint[];
  isPublished: boolean;
}

export interface ExerciseSubmission {
  id: string;
  userId: string;
  targetType: 'exercise' | 'challenge';
  targetId: string;
  targetSlug: string;
  language: CodeLanguage;
  files: WorkspaceFiles;
  passed: boolean;
  passedTests: number;
  totalTests: number;
  durationMs: number;
  testResults: TestCaseResult[];
  xpAwarded: number;
  submittedAt: string;
}

export interface GuidedProject {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  difficulty: LabDifficulty;
  estimatedHours: string;
  xpReward: number;
  courseSlug?: string;
  chapterId?: string;
  lessonId?: string;
  unlockAfterPercent?: number;
  skills: string[];
  accentVariant: 'dark' | 'orange' | 'cream' | 'yellow' | 'peach';
  objectives: string[];
  instructions: string[];
  validationCriteria: string[];
  starterFiles: WorkspaceFiles;
  tests: AutomatedTestCase[];
  solutionFiles: WorkspaceFiles;
  solutionExplanation: string;
  scrimSteps?: ScrimCheckpoint[];
  isPublished: boolean;
}

export interface ProjectSubmission {
  id: string;
  userId: string;
  projectId: string;
  projectSlug: string;
  title: string;
  summary: string;
  skills: string[];
  files: WorkspaceFiles;
  testsPassed: number;
  totalTests: number;
  publishedToPortfolio: boolean;
  xpAwarded: number;
  updatedAt: string;
  publishedAt?: string;
}

export interface PortfolioAchievement {
  id: string;
  title: string;
  description: string;
  earnedAt: string;
  category: 'exercise' | 'challenge' | 'project' | 'course';
}

export interface StudentPortfolioProfile {
  userId: string;
  headline: string;
  bio: string;
  location: string;
  githubUrl: string;
  linkedinUrl: string;
  websiteUrl: string;
  availableForWork: boolean;
  customSkills: string[];
  publicSlug?: string;
  isPublic?: boolean;
  viewCount?: number;
  updatedAt: string;
}

export interface LabWorkspaceDraft {
  targetId: string;
  language: CodeLanguage;
  files: WorkspaceFiles;
  updatedAt: string;
}

export interface CourseWorkspaceFile {
  path: string;
  language: WorkspaceFileLanguage;
  content: string;
  updatedAt: string;
}

export interface CourseWorkspaceSnapshot {
  label: string;
  createdAt: string;
  files: CourseWorkspaceFile[];
}

export interface CourseProjectWorkspace {
  courseId: string;
  courseSlug: string;
  projectFolder: string;
  files: CourseWorkspaceFile[];
  activeFilePath: string;
  previewEntryPath: string;
  useTailwind: boolean;
  lastLessonId?: string;
  previousSnapshot?: CourseWorkspaceSnapshot | null;
  version?: number;
  updatedAt: string;
}
