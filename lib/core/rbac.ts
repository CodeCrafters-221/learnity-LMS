export type PlatformRole = 'Student' | 'Instructor' | 'Admin' | 'SuperAdmin';

export type Permission =
  | 'learn:access'
  | 'learn:enroll'
  | 'learn:progress'
  | 'learn:quiz'
  | 'learn:review'
  | 'course:create'
  | 'course:update'
  | 'course:delete'
  | 'course:archive'
  | 'course:publish'
  | 'course:pricing'
  | 'category:manage'
  | 'chapter:manage'
  | 'lesson:manage'
  | 'quiz:manage'
  | 'question:manage'
  | 'enrollment:read_all'
  | 'enrollment:manage'
  | 'progress:read_all'
  | 'payment:read_all'
  | 'payment:reconcile'
  | 'payment:refund'
  | 'subscription:manage'
  | 'review:moderate'
  | 'notification:broadcast'
  | 'user:read_all'
  | 'role:manage';

export interface RoleDefinition {
  name: PlatformRole;
  label: string;
  description: string;
  rank: number;
  permissions: Permission[];
}

export const ROLE_DEFINITIONS: Record<PlatformRole, RoleDefinition> = {
  Student: {
    name: 'Student',
    label: 'Étudiant',
    description:
      "Accès au catalogue, inscription aux formations, lecture des cours, suivi de progression, quiz et espace personnel.",
    rank: 1,
    permissions: [
      'learn:access',
      'learn:enroll',
      'learn:progress',
      'learn:quiz',
      'learn:review',
    ],
  },
  Instructor: {
    name: 'Instructor',
    label: 'Formateur',
    description:
      'Création et édition de ses propres formations, chapitres, leçons, quiz et suivi pédagogique de ses cours.',
    rank: 2,
    permissions: [
      'learn:access',
      'learn:enroll',
      'learn:progress',
      'learn:quiz',
      'learn:review',
      'course:create',
      'course:update',
      'course:archive',
      'course:publish',
      'chapter:manage',
      'lesson:manage',
      'quiz:manage',
      'question:manage',
      'enrollment:read_all',
      'progress:read_all',
    ],
  },
  Admin: {
    name: 'Admin',
    label: 'Administrateur',
    description:
      'Gestion complète du catalogue, des catégories, tarifications, abonnements, rapprochements de paiement et modération.',
    rank: 3,
    permissions: [
      'learn:access',
      'learn:enroll',
      'learn:progress',
      'learn:quiz',
      'learn:review',
      'course:create',
      'course:update',
      'course:delete',
      'course:archive',
      'course:publish',
      'course:pricing',
      'category:manage',
      'chapter:manage',
      'lesson:manage',
      'quiz:manage',
      'question:manage',
      'enrollment:read_all',
      'enrollment:manage',
      'progress:read_all',
      'payment:read_all',
      'payment:reconcile',
      'payment:refund',
      'subscription:manage',
      'review:moderate',
      'notification:broadcast',
      'user:read_all',
    ],
  },
  SuperAdmin: {
    name: 'SuperAdmin',
    label: 'Super Administrateur',
    description:
      'Autorité maximale sur Learnity : tous les droits administratifs plus attribution des rôles et gouvernance plateforme.',
    rank: 4,
    permissions: [
      'learn:access',
      'learn:enroll',
      'learn:progress',
      'learn:quiz',
      'learn:review',
      'course:create',
      'course:update',
      'course:delete',
      'course:archive',
      'course:publish',
      'course:pricing',
      'category:manage',
      'chapter:manage',
      'lesson:manage',
      'quiz:manage',
      'question:manage',
      'enrollment:read_all',
      'enrollment:manage',
      'progress:read_all',
      'payment:read_all',
      'payment:reconcile',
      'payment:refund',
      'subscription:manage',
      'review:moderate',
      'notification:broadcast',
      'user:read_all',
      'role:manage',
    ],
  },
};

export function normalizeRole(rawRole?: string | null): PlatformRole {
  const normalized = String(rawRole ?? '')
    .trim()
    .toLowerCase();
  if (normalized === 'superadmin' || normalized === 'super_admin') {
    return 'SuperAdmin';
  }
  if (normalized === 'admin') {
    return 'Admin';
  }
  if (normalized === 'instructor' || normalized === 'formateur') {
    return 'Instructor';
  }
  return 'Student';
}

export function isStaffRole(rawRole?: string | null): boolean {
  const role = normalizeRole(rawRole);
  return role === 'Instructor' || role === 'Admin' || role === 'SuperAdmin';
}

export function isAdminRole(rawRole?: string | null): boolean {
  const role = normalizeRole(rawRole);
  return role === 'Admin' || role === 'SuperAdmin';
}

export function hasPermission(
  rawRole: string | null | undefined,
  permission: Permission
): boolean {
  const role = normalizeRole(rawRole);
  return ROLE_DEFINITIONS[role].permissions.includes(permission);
}

export function assertPermission(
  rawRole: string | null | undefined,
  permission: Permission,
  customMessage?: string
): void {
  if (!hasPermission(rawRole, permission)) {
    throw new Error(
      customMessage ??
        `Permission insuffisante (${permission}) pour le rôle ${normalizeRole(rawRole)}.`
    );
  }
}

export function canManageCourseResource(params: {
  actorUserId: string;
  actorRole: string | null | undefined;
  courseOwnerId?: string | null;
  permission: Permission;
}): boolean {
  const role = normalizeRole(params.actorRole);
  if (!hasPermission(role, params.permission)) {
    return false;
  }
  if (role === 'Admin' || role === 'SuperAdmin') {
    return true;
  }
  if (role === 'Instructor') {
    return Boolean(params.courseOwnerId && params.courseOwnerId === params.actorUserId);
  }
  return false;
}
