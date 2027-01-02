/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as actions_ai from "../actions/ai.js";
import type * as actions_emails from "../actions/emails.js";
import type * as actions_payments from "../actions/payments.js";
import type * as aiCodeAssistant from "../aiCodeAssistant.js";
import type * as aiConversations from "../aiConversations.js";
import type * as aiLearningPaths from "../aiLearningPaths.js";
import type * as aiQuizGenerator from "../aiQuizGenerator.js";
import type * as aiQuotas from "../aiQuotas.js";
import type * as aiRecommendations from "../aiRecommendations.js";
import type * as aiStudentAnalysis from "../aiStudentAnalysis.js";
import type * as aiTutor from "../aiTutor.js";
import type * as auditLogs from "../auditLogs.js";
import type * as auth from "../auth.js";
import type * as billing from "../billing.js";
import type * as blog from "../blog.js";
import type * as catalogEntities from "../catalogEntities.js";
import type * as catalogSync from "../catalogSync.js";
import type * as categories from "../categories.js";
import type * as certificates from "../certificates.js";
import type * as chapters from "../chapters.js";
import type * as codingChallenges from "../codingChallenges.js";
import type * as codingExercises from "../codingExercises.js";
import type * as community from "../community.js";
import type * as contactMessages from "../contactMessages.js";
import type * as courseCatalog from "../courseCatalog.js";
import type * as courseWorkspaces from "../courseWorkspaces.js";
import type * as courses from "../courses.js";
import type * as crons from "../crons.js";
import type * as enrollments from "../enrollments.js";
import type * as exerciseSubmissions from "../exerciseSubmissions.js";
import type * as gamification from "../gamification.js";
import type * as http from "../http.js";
import type * as labDrafts from "../labDrafts.js";
import type * as learning from "../learning.js";
import type * as lessons from "../lessons.js";
import type * as lib_accountDeletion from "../lib/accountDeletion.js";
import type * as lib_auth_server from "../lib/auth/server.js";
import type * as lib_brevo from "../lib/brevo.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_rbac from "../lib/rbac.js";
import type * as liveScheduler from "../liveScheduler.js";
import type * as newsletter from "../newsletter.js";
import type * as notifications from "../notifications.js";
import type * as payments from "../payments.js";
import type * as pdfImport from "../pdfImport.js";
import type * as plans from "../plans.js";
import type * as progress from "../progress.js";
import type * as projects from "../projects.js";
import type * as questions from "../questions.js";
import type * as quizAttempts from "../quizAttempts.js";
import type * as quizzes from "../quizzes.js";
import type * as renforcement from "../renforcement.js";
import type * as reviews from "../reviews.js";
import type * as roles from "../roles.js";
import type * as seed from "../seed.js";
import type * as seo from "../seo.js";
import type * as studentPortfolios from "../studentPortfolios.js";
import type * as subscriptions from "../subscriptions.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "actions/ai": typeof actions_ai;
  "actions/emails": typeof actions_emails;
  "actions/payments": typeof actions_payments;
  aiCodeAssistant: typeof aiCodeAssistant;
  aiConversations: typeof aiConversations;
  aiLearningPaths: typeof aiLearningPaths;
  aiQuizGenerator: typeof aiQuizGenerator;
  aiQuotas: typeof aiQuotas;
  aiRecommendations: typeof aiRecommendations;
  aiStudentAnalysis: typeof aiStudentAnalysis;
  aiTutor: typeof aiTutor;
  auditLogs: typeof auditLogs;
  auth: typeof auth;
  billing: typeof billing;
  blog: typeof blog;
  catalogEntities: typeof catalogEntities;
  catalogSync: typeof catalogSync;
  categories: typeof categories;
  certificates: typeof certificates;
  chapters: typeof chapters;
  codingChallenges: typeof codingChallenges;
  codingExercises: typeof codingExercises;
  community: typeof community;
  contactMessages: typeof contactMessages;
  courseCatalog: typeof courseCatalog;
  courseWorkspaces: typeof courseWorkspaces;
  courses: typeof courses;
  crons: typeof crons;
  enrollments: typeof enrollments;
  exerciseSubmissions: typeof exerciseSubmissions;
  gamification: typeof gamification;
  http: typeof http;
  labDrafts: typeof labDrafts;
  learning: typeof learning;
  lessons: typeof lessons;
  "lib/accountDeletion": typeof lib_accountDeletion;
  "lib/auth/server": typeof lib_auth_server;
  "lib/brevo": typeof lib_brevo;
  "lib/errors": typeof lib_errors;
  "lib/rbac": typeof lib_rbac;
  liveScheduler: typeof liveScheduler;
  newsletter: typeof newsletter;
  notifications: typeof notifications;
  payments: typeof payments;
  pdfImport: typeof pdfImport;
  plans: typeof plans;
  progress: typeof progress;
  projects: typeof projects;
  questions: typeof questions;
  quizAttempts: typeof quizAttempts;
  quizzes: typeof quizzes;
  renforcement: typeof renforcement;
  reviews: typeof reviews;
  roles: typeof roles;
  seed: typeof seed;
  seo: typeof seo;
  studentPortfolios: typeof studentPortfolios;
  subscriptions: typeof subscriptions;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  betterAuth: import("@convex-dev/better-auth/_generated/component.js").ComponentApi<"betterAuth">;
};
