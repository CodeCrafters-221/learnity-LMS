export type XpReason =
  | 'lesson_complete'
  | 'quiz_pass'
  | 'quiz_perfect'
  | 'exercise_done'
  | 'project_done'
  | 'challenge_done'
  | 'community_contribution'
  | 'admin_bonus';

export interface XpTransactionRecord {
  id: string;
  userId: string;
  reason: XpReason;
  targetId: string;
  courseId?: string;
  amount: number;
  createdAt: string;
}

export type BadgeCategory =
  | 'consistency'
  | 'achievement'
  | 'progression'
  | 'tech_mastery'
  | 'project';

export interface BadgeDefinition {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: BadgeCategory;
  iconName: string;
  xpBonus: number;
  criteriaSummary: string;
}

export interface UserAchievement {
  id: string;
  userId: string;
  badgeSlug: string;
  earnedAt: string;
  xpAwarded: number;
}

export interface LeaderboardEntry {
  userId: string;
  userName: string;
  name: string;
  initials: string;
  avatarColor: string;
  xp: number;
  rank: number;
  streakDays: number;
  completedCoursesCount: number;
  badgeCount: number;
  isCurrentUser?: boolean;
}

export interface CertificateRecord {
  id: string;
  certificateNumber: string;
  userId: string;
  userName: string;
  courseId: string;
  courseTitle: string;
  issuedAt: string;
  finalScorePercent: number;
  level: string;
  verificationHash: string;
}

export interface DiscussionPost {
  id: string;
  userId: string;
  authorName: string;
  authorRole: string;
  courseId?: string;
  courseTitle?: string;
  title: string;
  content: string;
  category: 'Général' | 'Entraide' | 'Projet' | 'Bug' | 'Ressources';
  upvotesCount: number;
  upvotedUserIds: string[];
  repliesCount: number;
  status: 'published' | 'pinned' | 'locked';
  createdAt: string;
  updatedAt: string;
}

export interface DiscussionReply {
  id: string;
  postId: string;
  userId: string;
  authorName: string;
  authorRole: string;
  content: string;
  upvotesCount: number;
  createdAt: string;
}
