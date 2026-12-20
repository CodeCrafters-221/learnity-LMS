import type { CourseProjectWorkspace } from '@/lib/core/lab-types';

export interface ConvexWorkspaceSaveResult {
  id: string;
  version: number;
  updatedAt: number;
  conflict: boolean;
  serverWorkspace?: CourseProjectWorkspace;
}

export type ConvexWorkspaceSaver = (params: {
  workspace: CourseProjectWorkspace;
  expectedVersion?: number;
  forceOverwrite?: boolean;
}) => Promise<ConvexWorkspaceSaveResult>;

let activeSaver: ConvexWorkspaceSaver | null = null;

export function registerConvexWorkspaceSaver(
  saver: ConvexWorkspaceSaver | null
): void {
  activeSaver = saver;
}

export function getConvexWorkspaceSaver(): ConvexWorkspaceSaver | null {
  return activeSaver;
}
