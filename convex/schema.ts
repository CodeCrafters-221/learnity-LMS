import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export const roleNameValidator = v.union(
  v.literal('Student'),
  v.literal('Instructor'),
  v.literal('Admin'),
  v.literal('SuperAdmin')
);

export const courseKindValidator = v.union(
  v.literal('training'),
  v.literal('reinforcement')
);

export const courseFormatValidator = v.union(
  v.literal('Vidéo'),
  v.literal('Texte')
);

export const courseLevelValidator = v.union(
  v.literal('Débutant'),
  v.literal('Intermédiaire'),
  v.literal('Avancé')
);

export const courseStatusValidator = v.union(
  v.literal('Publié'),
  v.literal('Brouillon'),
  v.literal('Bientôt'),
  v.literal('Archivé')
);

export const accessTypeValidator = v.union(
  v.literal('free'),
  v.literal('freemium'),
  v.literal('premium')
);

export const lessonTypeValidator = v.union(
  v.literal('Vidéo'),
  v.literal('Texte'),
  v.literal('Quiz')
);

export const questionTypeValidator = v.union(
  v.literal('single'),
  v.literal('multiple'),
  v.literal('boolean')
);

export const paymentProviderValidator = v.union(
  v.literal('paydunya'),
  v.literal('wave'),
  v.literal('orange_money'),
  v.literal('visa'),
  v.literal('whatsapp')
);

export const paymentStatusValidator = v.union(
  v.literal('pending'),
  v.literal('paid'),
  v.literal('failed'),
  v.literal('expired'),
  v.literal('refunded')
);

export const subscriptionScopeValidator = v.union(
  v.literal('all_courses'),
  v.literal('reinforcement'),
  v.literal('course')
);

export const subscriptionStatusValidator = v.union(
  v.literal('active'),
  v.literal('grace'),
  v.literal('expired'),
  v.literal('revoked')
);

export const reviewStatusValidator = v.union(
  v.literal('Publié'),
  v.literal('En attente'),
  v.literal('Masqué')
);

export const notificationTypeValidator = v.union(
  v.literal('enrollment'),
  v.literal('payment'),
  v.literal('quiz'),
  v.literal('course_update'),
  v.literal('subscription'),
  v.literal('system')
);

export const codeLanguageValidator = v.union(
  v.literal('html'),
  v.literal('css'),
  v.literal('javascript'),
  v.literal('typescript')
);

export const workspaceFileLanguageValidator = v.union(
  v.literal('html'),
  v.literal('css'),
  v.literal('javascript'),
  v.literal('typescript'),
  v.literal('jsx'),
  v.literal('tsx'),
  v.literal('json')
);

export const workspaceFilesValidator = v.object({
  html: v.string(),
  css: v.string(),
  js: v.string(),
  ts: v.string(),
});

export const scrimCheckpointValidator = v.object({
  id: v.string(),
  order: v.number(),
  label: v.string(),
  note: v.string(),
  kind: v.union(v.literal('start'), v.literal('step'), v.literal('solution')),
  files: workspaceFilesValidator,
  audioUrl: v.optional(v.string()),
  audioDurationSec: v.optional(v.number()),
  focusFile: v.optional(
    v.union(v.literal('html'), v.literal('css'), v.literal('js'), v.literal('ts'))
  ),
});

export const courseWorkspaceFileValidator = v.object({
  path: v.string(),
  language: workspaceFileLanguageValidator,
  content: v.string(),
  updatedAt: v.string(),
});

export const courseWorkspaceSnapshotValidator = v.object({
  label: v.string(),
  createdAt: v.string(),
  files: v.array(courseWorkspaceFileValidator),
});

export const automatedTestValidator = v.object({
  id: v.string(),
  label: v.string(),
  kind: v.union(
    v.literal('js_eval'),
    v.literal('html_contains'),
    v.literal('css_contains'),
    v.literal('console_includes')
  ),
  assertionCode: v.optional(v.string()),
  expectedPattern: v.optional(v.string()),
  regexPattern: v.optional(v.string()),
  hint: v.optional(v.string()),
});

export const testCaseResultValidator = v.object({
  id: v.string(),
  label: v.string(),
  passed: v.boolean(),
  message: v.string(),
  hint: v.optional(v.string()),
});

export const seoFieldsValidator = v.object({
  metaTitle: v.optional(v.string()),
  metaDescription: v.optional(v.string()),
  ogImageUrl: v.optional(v.string()),
  canonicalUrl: v.optional(v.string()),
  noIndex: v.optional(v.boolean()),
  keywords: v.optional(v.array(v.string())),
});

export const aiQuotaTierValidator = v.union(
  v.literal('free'),
  v.literal('premium'),
  v.literal('instructor'),
  v.literal('admin')
);

export const aiFeatureValidator = v.union(
  v.literal('tutor'),
  v.literal('code_assistant'),
  v.literal('quiz_assist'),
  v.literal('learning_path'),
  v.literal('student_analysis'),
  v.literal('admin_blog'),
  v.literal('admin_autocomplete'),
  v.literal('admin_quiz'),
  v.literal('admin_flashcards'),
  v.literal('admin_lab'),
  v.literal('admin_pdf_import')
);

export const aiTierLimitsValidator = v.object({
  requestsPerDay: v.number(),
  tokensPerDay: v.number(),
  tokensPerMonth: v.number(),
  rateLimitPerMinute: v.number(),
  maxConcurrency: v.number(),
  maxPromptChars: v.number(),
  maxOutputTokens: v.number(),
  liveAudioSecPerDay: v.number(),
});

export default defineSchema({
  // 1. users
  users: defineTable({
    authUserId: v.string(),
    email: v.string(),
    name: v.string(),
    initials: v.string(),
    avatarColor: v.string(),
    avatarUrl: v.optional(v.string()),
    roleName: roleNameValidator,
    roleId: v.optional(v.id('roles')),
    emailVerified: v.boolean(),
    goal: v.string(),
    level: courseLevelValidator,
    technologies: v.array(v.string()),
    academic: v.object({
      isStudent: v.boolean(),
      university: v.string(),
      filiere: v.string(),
      level: v.union(v.literal('L1'), v.literal('L2'), v.literal('L3')),
      semester: v.union(
        v.literal('S1'),
        v.literal('S2'),
        v.literal('S3'),
        v.literal('S4'),
        v.literal('S5')
      ),
    }),
    streakDays: v.number(),
    notifications: v.object({
      emailReminders: v.boolean(),
      liveSessionAlerts: v.boolean(),
      weeklyTip: v.boolean(),
      questionReplies: v.boolean(),
    }),
    onboardingCompleted: v.optional(v.boolean()),
    onboardingCompletedAt: v.optional(v.number()),
    isActive: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_auth_user_id', ['authUserId'])
    .index('by_email', ['email'])
    .index('by_role', ['roleName'])
    .index('by_active_streak', ['isActive', 'streakDays']),

  // 2. roles
  roles: defineTable({
    name: roleNameValidator,
    label: v.string(),
    description: v.string(),
    permissions: v.array(v.string()),
    rank: v.number(),
    isSystem: v.boolean(),
    updatedAt: v.number(),
  }).index('by_name', ['name']),

  // 3. categories
  categories: defineTable({
    seedKey: v.optional(v.string()),
    domain: v.string(),
    slug: v.string(),
    description: v.optional(v.string()),
    technologies: v.array(v.string()),
    order: v.number(),
    isActive: v.boolean(),
    seo: v.optional(seoFieldsValidator),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_slug', ['slug'])
    .index('by_domain', ['domain'])
    .index('by_order', ['order'])
    .index('by_seed_key', ['seedKey']),

  // 4. courses
  courses: defineTable({
    seedKey: v.optional(v.string()),
    slug: v.string(),
    kind: courseKindValidator,
    title: v.string(),
    subtitle: v.string(),
    categoryId: v.optional(v.id('categories')),
    domain: v.string(),
    technology: v.string(),
    level: courseLevelValidator,
    format: courseFormatValidator,
    status: courseStatusValidator,
    isAvailable: v.optional(v.boolean()),
    showOnLanding: v.optional(v.boolean()),
    accessType: accessTypeValidator,
    isNew: v.optional(v.boolean()),
    lifetimePriceFcfa: v.number(),
    accentVariant: v.union(
      v.literal('dark'),
      v.literal('orange'),
      v.literal('cream'),
      v.literal('yellow'),
      v.literal('peach')
    ),
    iconText: v.string(),
    coverColor: v.optional(v.string()),
    coverImageUrl: v.optional(v.string()),
    coverImageStorageId: v.optional(v.id('_storage')),
    prerequisites: v.string(),
    prerequisiteCourseSlug: v.optional(v.string()),
    objectives: v.array(v.string()),
    tags: v.array(v.string()),
    ownerId: v.id('users'),
    filiereId: v.optional(v.id('filieres')),
    semesterId: v.optional(v.id('semesters')),
    ueId: v.optional(v.id('ues')),
    matiereId: v.optional(v.id('matieres')),
    ueCode: v.optional(v.string()),
    semester: v.optional(v.string()),
    credits: v.optional(v.number()),
    examPrepReady: v.optional(v.boolean()),
    lessonCount: v.number(),
    quizCount: v.number(),
    hasFinalTest: v.optional(v.boolean()),
    totalDuration: v.string(),
    seo: v.optional(seoFieldsValidator),
    publishedAt: v.optional(v.number()),
    archivedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_slug', ['slug'])
    .index('by_status', ['status'])
    .index('by_kind_status', ['kind', 'status'])
    .index('by_category', ['categoryId'])
    .index('by_owner', ['ownerId'])
    .index('by_ue', ['ueId'])
    .index('by_seed_key', ['seedKey']),

  // 5. chapters
  chapters: defineTable({
    courseId: v.id('courses'),
    order: v.number(),
    title: v.string(),
    description: v.optional(v.string()),
    isPublished: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_course', ['courseId'])
    .index('by_course_order', ['courseId', 'order']),

  // 6. lessons
  lessons: defineTable({
    courseId: v.id('courses'),
    chapterId: v.id('chapters'),
    order: v.number(),
    title: v.string(),
    type: lessonTypeValidator,
    duration: v.string(),
    previewRank: v.union(v.number(), v.null()),
    isFreePreview: v.boolean(),
    xpReward: v.number(),
    videoFileName: v.optional(v.string()),
    videoUrl: v.optional(v.string()),
    videoSourceType: v.optional(v.union(v.literal('upload'), v.literal('url'))),
    videoStorageId: v.optional(v.id('_storage')),
    videoHeadline: v.optional(v.string()),
    summary: v.string(),
    contentMarkdown: v.optional(v.string()),
    contentBlocksJson: v.optional(v.string()),
    codeLanguage: v.optional(v.string()),
    codeSnippet: v.optional(v.string()),
    sandboxUrl: v.optional(v.string()),
    keyTakeaway: v.optional(v.string()),
    exercise: v.optional(
      v.object({
        prompt: v.string(),
        hint: v.string(),
        solutionCode: v.string(),
      })
    ),
    resources: v.optional(
      v.array(
        v.object({
          id: v.string(),
          title: v.string(),
          fileName: v.string(),
          type: v.union(v.literal('pdf'), v.literal('zip'), v.literal('code')),
          size: v.string(),
          fileUrl: v.optional(v.string()),
          storageId: v.optional(v.id('_storage')),
          sourceType: v.optional(v.union(v.literal('upload'), v.literal('url'))),
        })
      )
    ),
    quizId: v.optional(v.id('quizzes')),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_course', ['courseId'])
    .index('by_chapter', ['chapterId'])
    .index('by_chapter_order', ['chapterId', 'order'])
    .index('by_quiz', ['quizId']),

  // 7. enrollments
  enrollments: defineTable({
    userId: v.id('users'),
    courseId: v.id('courses'),
    status: v.union(v.literal('active'), v.literal('completed'), v.literal('revoked')),
    accessSource: v.union(
      v.literal('free'),
      v.literal('subscription'),
      v.literal('lifetime_purchase'),
      v.literal('admin_grant')
    ),
    lastLessonId: v.optional(v.id('lessons')),
    enrolledAt: v.number(),
    lastAccessedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index('by_user', ['userId'])
    .index('by_course', ['courseId'])
    .index('by_user_course', ['userId', 'courseId'])
    .index('by_user_last_accessed', ['userId', 'lastAccessedAt']),

  // 8. progress
  progress: defineTable({
    userId: v.id('users'),
    courseId: v.id('courses'),
    lessonId: v.id('lessons'),
    completed: v.boolean(),
    exerciseCompleted: v.boolean(),
    videoPositionSeconds: v.optional(v.number()),
    xpAwarded: v.number(),
    completedAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index('by_user_course', ['userId', 'courseId'])
    .index('by_user_lesson', ['userId', 'lessonId'])
    .index('by_course', ['courseId']),

  // 9. quizzes
  quizzes: defineTable({
    seedKey: v.optional(v.string()),
    courseId: v.id('courses'),
    chapterId: v.optional(v.id('chapters')),
    chapterTitle: v.optional(v.string()),
    title: v.string(),
    courseLabel: v.string(),
    durationSeconds: v.number(),
    passScorePercent: v.number(),
    xpReward: v.number(),
    isFinalTest: v.boolean(),
    isFreePreview: v.boolean(),
    isPublished: v.boolean(),
    createdBy: v.id('users'),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_course', ['courseId'])
    .index('by_chapter', ['chapterId'])
    .index('by_course_published', ['courseId', 'isPublished'])
    .index('by_seed_key', ['seedKey']),

  // 10. questions
  questions: defineTable({
    quizId: v.id('quizzes'),
    courseId: v.id('courses'),
    order: v.number(),
    prompt: v.string(),
    code: v.optional(v.string()),
    type: questionTypeValidator,
    choices: v.array(
      v.object({
        id: v.string(),
        label: v.string(),
        text: v.string(),
      })
    ),
    correctChoiceIds: v.array(v.string()),
    explanation: v.string(),
    hint: v.optional(v.string()),
    chapterTitle: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_quiz', ['quizId'])
    .index('by_quiz_order', ['quizId', 'order'])
    .index('by_course', ['courseId']),

  // 11. quizAttempts
  quizAttempts: defineTable({
    userId: v.id('users'),
    quizId: v.id('quizzes'),
    courseId: v.id('courses'),
    quizTitle: v.string(),
    courseTitle: v.string(),
    scorePercent: v.number(),
    correctCount: v.number(),
    totalQuestions: v.number(),
    passed: v.boolean(),
    isPerfect: v.boolean(),
    xpEarned: v.number(),
    weakChapters: v.array(v.string()),
    answersJson: v.string(),
    submittedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_quiz', ['quizId'])
    .index('by_user_quiz', ['userId', 'quizId'])
    .index('by_course', ['courseId']),

  // 12. subscriptions
  subscriptions: defineTable({
    userId: v.id('users'),
    planId: v.optional(v.string()),
    scope: subscriptionScopeValidator,
    courseId: v.optional(v.id('courses')),
    status: subscriptionStatusValidator,
    startsAt: v.number(),
    endsAt: v.union(v.number(), v.null()),
    source: v.union(v.literal('payment'), v.literal('admin_grant')),
    paymentId: v.optional(v.id('payments')),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_scope', ['userId', 'scope'])
    .index('by_status', ['status']),

  // 13. payments
  payments: defineTable({
    reference: v.string(),
    externalTransactionId: v.optional(v.string()),
    userId: v.id('users'),
    userName: v.string(),
    planId: v.optional(v.string()),
    courseId: v.optional(v.id('courses')),
    label: v.string(),
    provider: paymentProviderValidator,
    amountFcfa: v.number(),
    currency: v.literal('XOF'),
    status: paymentStatusValidator,
    phoneOrLast4: v.string(),
    checkoutUrl: v.optional(v.string()),
    webhookVerified: v.boolean(),
    rawWebhookPayload: v.optional(v.string()),
    verifiedAt: v.optional(v.number()),
    // Audit fields for manual WhatsApp validation
    validatedBy: v.optional(v.id('users')),
    validatedAt: v.optional(v.number()),
    rejectedReason: v.optional(v.string()),
    receivedAmountFcfa: v.optional(v.number()),
    operatorTxId: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_reference', ['reference'])
    .index('by_external_tx', ['externalTransactionId'])
    .index('by_user', ['userId'])
    .index('by_status', ['status'])
    .index('by_provider_status', ['provider', 'status']),

  // 14. reviews
  reviews: defineTable({
    courseId: v.id('courses'),
    userId: v.id('users'),
    authorName: v.string(),
    rating: v.number(),
    comment: v.string(),
    status: reviewStatusValidator,
    moderatedBy: v.optional(v.id('users')),
    moderatedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_course_status', ['courseId', 'status'])
    .index('by_user', ['userId'])
    .index('by_status', ['status']),

  // 15. notifications
  notifications: defineTable({
    userId: v.id('users'),
    type: notificationTypeValidator,
    title: v.string(),
    message: v.string(),
    linkUrl: v.optional(v.string()),
    read: v.boolean(),
    createdAt: v.number(),
    readAt: v.optional(v.number()),
  })
    .index('by_user', ['userId'])
    .index('by_user_read', ['userId', 'read'])
    .index('by_user_created', ['userId', 'createdAt']),

  // 16. codingExercises (Phase 2)
  codingExercises: defineTable({
    slug: v.string(),
    title: v.string(),
    description: v.string(),
    category: v.union(
      v.literal('HTML/CSS'),
      v.literal('JavaScript'),
      v.literal('TypeScript'),
      v.literal('DOM'),
      v.literal('React'),
      v.literal('Next.js')
    ),
    primaryLanguage: codeLanguageValidator,
    difficulty: courseLevelValidator,
    durationMinutes: v.number(),
    xpReward: v.number(),
    courseSlug: v.optional(v.string()),
    objectives: v.array(v.string()),
    instructions: v.array(v.string()),
    validationCriteria: v.array(v.string()),
    starterFiles: workspaceFilesValidator,
    tests: v.array(automatedTestValidator),
    solutionFiles: workspaceFilesValidator,
    solutionExplanation: v.string(),
    sandboxUrl: v.optional(v.string()),
    scrimSteps: v.optional(v.array(scrimCheckpointValidator)),
    isPublished: v.boolean(),
    seo: v.optional(seoFieldsValidator),
    createdBy: v.id('users'),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_slug', ['slug'])
    .index('by_published', ['isPublished'])
    .index('by_language', ['primaryLanguage']),

  // 17. codingChallenges (Phase 2)
  codingChallenges: defineTable({
    slug: v.string(),
    title: v.string(),
    description: v.string(),
    primaryLanguage: v.union(v.literal('javascript'), v.literal('typescript')),
    difficulty: courseLevelValidator,
    estimatedMinutes: v.number(),
    xpReward: v.number(),
    tags: v.array(v.string()),
    objectives: v.array(v.string()),
    instructions: v.array(v.string()),
    validationCriteria: v.array(v.string()),
    starterFiles: workspaceFilesValidator,
    tests: v.array(automatedTestValidator),
    solutionFiles: workspaceFilesValidator,
    solutionExplanation: v.string(),
    sandboxUrl: v.optional(v.string()),
    scrimSteps: v.optional(v.array(scrimCheckpointValidator)),
    isPublished: v.boolean(),
    createdBy: v.id('users'),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_slug', ['slug'])
    .index('by_published', ['isPublished']),

  // 18. exerciseSubmissions (Phase 2 — persists workspace drafts + verified results; never executes code in Convex)
  exerciseSubmissions: defineTable({
    userId: v.id('users'),
    targetType: v.union(v.literal('exercise'), v.literal('challenge')),
    targetId: v.string(),
    targetSlug: v.string(),
    language: codeLanguageValidator,
    files: workspaceFilesValidator,
    isDraft: v.boolean(),
    passed: v.boolean(),
    passedTests: v.number(),
    totalTests: v.number(),
    durationMs: v.number(),
    testResults: v.array(testCaseResultValidator),
    xpAwarded: v.number(),
    submittedAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_target', ['userId', 'targetSlug'])
    .index('by_target_slug', ['targetSlug']),

  // 19. projects (Phase 2)
  projects: defineTable({
    slug: v.string(),
    title: v.string(),
    tagline: v.string(),
    description: v.string(),
    difficulty: courseLevelValidator,
    estimatedHours: v.string(),
    xpReward: v.number(),
    courseSlug: v.optional(v.string()),
    skills: v.array(v.string()),
    accentVariant: v.union(
      v.literal('dark'),
      v.literal('orange'),
      v.literal('cream'),
      v.literal('yellow'),
      v.literal('peach')
    ),
    objectives: v.array(v.string()),
    instructions: v.array(v.string()),
    validationCriteria: v.array(v.string()),
    starterFiles: workspaceFilesValidator,
    tests: v.array(automatedTestValidator),
    solutionFiles: workspaceFilesValidator,
    solutionExplanation: v.string(),
    scrimSteps: v.optional(v.array(scrimCheckpointValidator)),
    isPublished: v.boolean(),
    seo: v.optional(seoFieldsValidator),
    createdBy: v.id('users'),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_slug', ['slug'])
    .index('by_published', ['isPublished']),

  // 20. projectSubmissions (Phase 2)
  projectSubmissions: defineTable({
    userId: v.id('users'),
    projectId: v.id('projects'),
    projectSlug: v.string(),
    title: v.string(),
    summary: v.string(),
    skills: v.array(v.string()),
    files: workspaceFilesValidator,
    testsPassed: v.number(),
    totalTests: v.number(),
    publishedToPortfolio: v.boolean(),
    xpAwarded: v.number(),
    updatedAt: v.number(),
    publishedAt: v.optional(v.number()),
  })
    .index('by_user', ['userId'])
    .index('by_user_project', ['userId', 'projectSlug'])
    .index('by_published_portfolio', ['publishedToPortfolio']),

  // 21. studentPortfolios (Phase 2)
  studentPortfolios: defineTable({
    userId: v.id('users'),
    headline: v.string(),
    bio: v.string(),
    location: v.string(),
    githubUrl: v.string(),
    linkedinUrl: v.string(),
    websiteUrl: v.string(),
    availableForWork: v.boolean(),
    customSkills: v.array(v.string()),
    publicSlug: v.optional(v.string()),
    isPublic: v.optional(v.boolean()),
    viewCount: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_public_slug', ['publicSlug']),

  // 22. aiPreferences (Phase 3)
  aiPreferences: defineTable({
    userId: v.id('users'),
    tutorTone: v.union(
      v.literal('bienveillant'),
      v.literal('concis'),
      v.literal('socratique')
    ),
    defaultHintLevel: v.union(v.literal(1), v.literal(2), v.literal(3)),
    preferredLanguage: v.literal('fr'),
    neverRevealFullSolutionFirst: v.boolean(),
    updatedAt: v.number(),
  }).index('by_user', ['userId']),

  // 23. aiConversations (Phase 3)
  aiConversations: defineTable({
    userId: v.id('users'),
    module: v.union(v.literal('aiTutor'), v.literal('aiCodeAssistant')),
    title: v.string(),
    courseId: v.optional(v.id('courses')),
    courseTitle: v.optional(v.string()),
    lessonId: v.optional(v.id('lessons')),
    lessonTitle: v.optional(v.string()),
    exerciseSlug: v.optional(v.string()),
    mode: v.union(
      v.literal('explain'),
      v.literal('simplify'),
      v.literal('example'),
      v.literal('exercise'),
      v.literal('socratic')
    ),
    archived: v.boolean(),
    legacyId: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_updated', ['userId', 'updatedAt'])
    .index('by_course', ['courseId'])
    .index('by_legacy_id', ['legacyId']),

  // 24. aiMessages (Phase 3)
  aiMessages: defineTable({
    conversationId: v.id('aiConversations'),
    userId: v.id('users'),
    role: v.union(v.literal('user'), v.literal('assistant')),
    content: v.string(),
    mode: v.optional(
      v.union(
        v.literal('explain'),
        v.literal('simplify'),
        v.literal('example'),
        v.literal('exercise'),
        v.literal('socratic')
      )
    ),
    hintLevel: v.optional(v.union(v.literal(1), v.literal(2), v.literal(3))),
    tokensEstimated: v.number(),
    createdAt: v.number(),
  })
    .index('by_conversation_created', ['conversationId', 'createdAt'])
    .index('by_user', ['userId']),

  // 25. aiLearningPaths (Phase 3)
  aiLearningPaths: defineTable({
    userId: v.id('users'),
    goal: v.string(),
    currentLevel: courseLevelValidator,
    summary: v.string(),
    focusSkills: v.array(v.string()),
    steps: v.array(
      v.object({
        id: v.string(),
        order: v.number(),
        kind: v.union(
          v.literal('course'),
          v.literal('lesson'),
          v.literal('quiz'),
          v.literal('exercise'),
          v.literal('project')
        ),
        targetId: v.string(),
        targetSlug: v.optional(v.string()),
        title: v.string(),
        reason: v.string(),
        estimatedMinutes: v.number(),
        priority: v.union(
          v.literal('critique'),
          v.literal('recommandé'),
          v.literal('consolidation')
        ),
        status: v.union(v.literal('todo'), v.literal('in_progress'), v.literal('done')),
        href: v.string(),
      })
    ),
    generatedBy: v.union(v.literal('ai_gemini'), v.literal('adaptive_engine')),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index('by_user', ['userId']),

  // 26. aiQuizDrafts (Phase 3 — mandatory human verification before publishing)
  aiQuizDrafts: defineTable({
    courseId: v.id('courses'),
    courseTitle: v.string(),
    chapterId: v.optional(v.id('chapters')),
    chapterTitle: v.optional(v.string()),
    title: v.string(),
    focus: v.optional(v.string()),
    targetQuizId: v.optional(v.id('quizzes')),
    status: v.union(
      v.literal('pending_review'),
      v.literal('verified'),
      v.literal('published')
    ),
    createdBy: v.id('users'),
    approvedBy: v.optional(v.id('users')),
    publishedQuizId: v.optional(v.id('quizzes')),
    questions: v.array(
      v.object({
        id: v.string(),
        prompt: v.string(),
        code: v.optional(v.string()),
        type: questionTypeValidator,
        choices: v.array(
          v.object({
            id: v.string(),
            label: v.string(),
            text: v.string(),
          })
        ),
        correctChoiceIds: v.array(v.string()),
        explanation: v.string(),
        hint: v.optional(v.string()),
        chapterTitle: v.optional(v.string()),
        verified: v.boolean(),
        verifiedBy: v.optional(v.id('users')),
        verifiedAt: v.optional(v.number()),
        reviewNote: v.optional(v.string()),
      })
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_course', ['courseId'])
    .index('by_status', ['status'])
    .index('by_creator', ['createdBy']),

  // 27. aiRecommendations (Phase 3)
  aiRecommendations: defineTable({
    userId: v.id('users'),
    items: v.array(
      v.object({
        id: v.string(),
        kind: v.union(
          v.literal('course'),
          v.literal('lesson'),
          v.literal('quiz'),
          v.literal('exercise'),
          v.literal('challenge'),
          v.literal('project')
        ),
        title: v.string(),
        subtitle: v.string(),
        reason: v.string(),
        impactXp: v.number(),
        priorityScore: v.number(),
        href: v.string(),
      })
    ),
    computedAt: v.number(),
  }).index('by_user', ['userId']),

  // 28. aiStudentAnalyses (Phase 3)
  aiStudentAnalyses: defineTable({
    userId: v.id('users'),
    masteredSkills: v.array(v.string()),
    recurringDifficulties: v.array(
      v.object({
        topic: v.string(),
        evidence: v.string(),
        severity: v.union(v.literal('moderate'), v.literal('high')),
      })
    ),
    uncomprehendedLessons: v.array(
      v.object({
        courseId: v.string(),
        courseTitle: v.string(),
        lessonId: v.string(),
        lessonTitle: v.string(),
        reason: v.string(),
        href: v.string(),
      })
    ),
    dropoutRiskLevel: v.union(v.literal('low'), v.literal('medium'), v.literal('high')),
    dropoutRiskScore: v.number(),
    dropoutSignals: v.array(v.string()),
    nextRecommendedSteps: v.array(v.string()),
    metrics: v.object({
      completedLessons: v.number(),
      totalPublishedLessons: v.number(),
      passedQuizzes: v.number(),
      averageQuizScore: v.number(),
      passedExercises: v.number(),
      streakDays: v.number(),
    }),
    pedagogicalSummary: v.optional(v.string()),
    computedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_risk', ['dropoutRiskLevel']),

  // 29. aiUsageQuotas (Phase 3 — daily rate & token ledger)
  aiUsageQuotas: defineTable({
    userId: v.id('users'),
    dateKey: v.string(),
    tier: v.union(v.literal('free'), v.literal('premium'), v.literal('staff')),
    requestsUsed: v.number(),
    tokensUsed: v.number(),
    updatedAt: v.number(),
  })
    .index('by_user_date', ['userId', 'dateKey'])
    .index('by_date', ['dateKey']),

  // 30. xpTransactions (Phase 4)
  xpTransactions: defineTable({
    userId: v.id('users'),
    reason: v.union(
      v.literal('lesson_complete'),
      v.literal('quiz_pass'),
      v.literal('quiz_perfect'),
      v.literal('exercise_done'),
      v.literal('project_done'),
      v.literal('challenge_done'),
      v.literal('community_contribution'),
      v.literal('daily_quest'),
      v.literal('boss_defeated'),
      v.literal('admin_bonus')
    ),
    targetId: v.string(),
    courseId: v.optional(v.id('courses')),
    amount: v.number(),
    createdAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_reason', ['userId', 'reason'])
    .index('by_user_reason_target', ['userId', 'reason', 'targetId'])
    .index('by_user_reason_created', ['userId', 'reason', 'createdAt'])
    .index('by_created_at', ['createdAt'])
    .index('by_course_created', ['courseId', 'createdAt']),

  // 31. badges (Phase 4)
  badges: defineTable({
    slug: v.string(),
    title: v.string(),
    description: v.string(),
    category: v.union(
      v.literal('consistency'),
      v.literal('achievement'),
      v.literal('progression'),
      v.literal('tech_mastery'),
      v.literal('project')
    ),
    iconName: v.string(),
    xpBonus: v.number(),
    criteriaSummary: v.string(),
  }).index('by_slug', ['slug']),

  // 32. achievements (Phase 4)
  achievements: defineTable({
    userId: v.id('users'),
    badgeSlug: v.string(),
    earnedAt: v.number(),
    xpAwarded: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_badge', ['userId', 'badgeSlug']),

  // 33. certificates (Phase 4)
  certificates: defineTable({
    certificateNumber: v.string(),
    userId: v.id('users'),
    userName: v.string(),
    courseId: v.id('courses'),
    courseTitle: v.string(),
    issuedAt: v.number(),
    finalScorePercent: v.number(),
    level: v.string(),
    verificationHash: v.string(),
  })
    .index('by_number', ['certificateNumber'])
    .index('by_user', ['userId'])
    .index('by_course', ['courseId']),

  // 34. discussions (Phase 4)
  discussions: defineTable({
    userId: v.id('users'),
    authorName: v.string(),
    authorRole: v.string(),
    courseId: v.optional(v.id('courses')),
    courseTitle: v.optional(v.string()),
    title: v.string(),
    content: v.string(),
    category: v.union(
      v.literal('Général'),
      v.literal('Entraide'),
      v.literal('Projet'),
      v.literal('Bug'),
      v.literal('Ressources')
    ),
    upvotesCount: v.number(),
    upvotedUserIds: v.array(v.string()),
    repliesCount: v.number(),
    status: v.union(v.literal('published'), v.literal('pinned'), v.literal('locked')),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_category', ['category'])
    .index('by_user', ['userId'])
    .index('by_course', ['courseId']),

  // 35. discussionReplies (Phase 4)
  discussionReplies: defineTable({
    postId: v.id('discussions'),
    userId: v.id('users'),
    authorName: v.string(),
    authorRole: v.string(),
    content: v.string(),
    upvotesCount: v.number(),
    createdAt: v.number(),
  })
    .index('by_post', ['postId'])
    .index('by_user', ['userId']),

  // 36. courseWorkspaces (Persistent multi-file fil-rouge project workspaces per user × course)
  courseWorkspaces: defineTable({
    userId: v.id('users'),
    courseId: v.string(),
    courseSlug: v.string(),
    projectFolder: v.string(),
    files: v.array(courseWorkspaceFileValidator),
    activeFilePath: v.string(),
    previewEntryPath: v.string(),
    useTailwind: v.boolean(),
    lastLessonId: v.optional(v.string()),
    previousSnapshot: v.optional(
      v.union(courseWorkspaceSnapshotValidator, v.null())
    ),
    version: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_course', ['userId', 'courseSlug']),

  // 37. blogPosts (Editorial blog articles managed by admins)
  blogPosts: defineTable({
    slug: v.string(),
    title: v.string(),
    category: v.string(),
    excerpt: v.string(),
    readTime: v.string(),
    publishedAt: v.string(),
    featured: v.optional(v.boolean()),
    accentVariant: v.union(
      v.literal('orange'),
      v.literal('yellow'),
      v.literal('cream'),
      v.literal('dark'),
      v.literal('peach')
    ),
    iconText: v.string(),
    associatedCourseSlug: v.string(),
    tags: v.array(v.string()),
    sections: v.array(
      v.object({
        heading: v.optional(v.string()),
        body: v.string(),
        codeLanguage: v.optional(v.string()),
        code: v.optional(v.string()),
        calloutTitle: v.optional(v.string()),
        calloutBody: v.optional(v.string()),
      })
    ),
    status: v.union(v.literal('published'), v.literal('draft')),
    seo: v.optional(seoFieldsValidator),
    authorId: v.optional(v.id('users')),
    authorName: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_slug', ['slug'])
    .index('by_status', ['status'])
    .index('by_category', ['category']),

  // 38. seoSettings (Dynamic global & static-page SEO configuration managed by admins)
  seoSettings: defineTable({
    routeKey: v.string(), // 'global' | '/' | '/formations' | '/blog' | '/renforcement' | '/abonnement' | '/a-propos' | '/contact' | '/pratique' | '/projets'
    label: v.optional(v.string()),
    siteName: v.optional(v.string()),
    titleTemplate: v.optional(v.string()),
    metaTitle: v.optional(v.string()),
    metaDescription: v.optional(v.string()),
    ogImageUrl: v.optional(v.string()),
    canonicalUrl: v.optional(v.string()),
    twitterHandle: v.optional(v.string()),
    keywords: v.optional(v.array(v.string())),
    noIndex: v.optional(v.boolean()),
    updatedBy: v.optional(v.id('users')),
    updatedAt: v.number(),
  }).index('by_route_key', ['routeKey']),

  // 39. courseCatalog (Persistent full-course JSON mirror shared across local, preview, and production)
  courseCatalog: defineTable({
    courseId: v.string(),
    slug: v.string(),
    kind: courseKindValidator,
    status: courseStatusValidator,
    isDeleted: v.boolean(),
    payloadJson: v.string(),
    updatedAt: v.number(),
  })
    .index('by_course_id', ['courseId'])
    .index('by_slug', ['slug'])
    .index('by_kind', ['kind']),

  // 40. courseFavorites (Per-user favorited courses, keyed by canonical courseId/slug)
  courseFavorites: defineTable({
    userId: v.id('users'),
    courseKey: v.string(),
    createdAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_course', ['userId', 'courseKey']),

  // 41. userLearningState (Slug/key-indexed progression, exercises & exam prep checklist)
  userLearningState: defineTable({
    userId: v.id('users'),
    completedLessonKeys: v.array(v.string()),
    completedExerciseKeys: v.array(v.string()),
    knownQuestionKeys: v.array(v.string()),
    reviewQuestionKeys: v.array(v.string()),
    knownFlashcardKeys: v.optional(v.array(v.string())),
    reviewFlashcardKeys: v.optional(v.array(v.string())),
    prepaChecklistKeys: v.array(v.string()),
    lastLessons: v.optional(
      v.array(
        v.object({
          courseSlug: v.string(),
          lessonKey: v.string(),
          updatedAt: v.number(),
          scrollPercent: v.optional(v.number()),
          videoTimeSec: v.optional(v.number()),
        })
      )
    ),
    updatedAt: v.number(),
  }).index('by_user', ['userId']),

  // 42. lessonQuestions (Per-lesson student questions)
  lessonQuestions: defineTable({
    lessonKey: v.string(),
    userId: v.id('users'),
    authorName: v.string(),
    content: v.string(),
    status: v.union(v.literal('En attente'), v.literal('Répondu')),
    replies: v.optional(
      v.array(
        v.object({
          id: v.string(),
          author: v.string(),
          role: v.union(v.literal('team'), v.literal('learner')),
          content: v.string(),
          createdAt: v.number(),
        })
      )
    ),
    createdAt: v.number(),
  }).index('by_lesson_key', ['lessonKey']),

  // 43. catalogEntities (Persistent JSON mirror for quizzes, UNCHK filieres/UEs, exam prep, AI quiz drafts & live sessions)
  catalogEntities: defineTable({
    entityType: v.union(
      v.literal('quiz'),
      v.literal('filiere'),
      v.literal('ue'),
      v.literal('probable_question'),
      v.literal('flashcard'),
      v.literal('live_session'),
      v.literal('ai_quiz_draft')
    ),
    entityId: v.string(),
    isDeleted: v.boolean(),
    payloadJson: v.string(),
    updatedAt: v.number(),
  })
    .index('by_type_and_id', ['entityType', 'entityId'])
    .index('by_type', ['entityType']),

  // 44. plans (Subscription & course offers editable by admins)
  plans: defineTable({
    planId: v.string(), // e.g. 'free' | 'premium_monthly' | 'premium_annual'
    name: v.string(),
    priceFcfa: v.number(),
    originalPriceFcfa: v.optional(v.number()),
    discountBadge: v.optional(v.string()),
    durationDays: v.number(),
    periodLabel: v.string(),
    monthlyEquivalent: v.optional(v.string()),
    description: v.string(),
    features: v.array(v.string()),
    scopes: v.array(v.union(v.literal('all_courses'), v.literal('reinforcement'))),
    displayOn: v.union(v.literal('public'), v.literal('reinforcement')),
    highlighted: v.optional(v.boolean()),
    updatedAt: v.number(),
    updatedBy: v.optional(v.string()),
  }).index('by_plan_id', ['planId']),

  // 45. newsletterSubscribers (Email addresses collected via the public newsletter form)
  newsletterSubscribers: defineTable({
    email: v.string(),
    subscribedAt: v.number(),
    source: v.optional(v.string()), // 'blog' | 'homepage' | 'footer' | 'newsletter_form'
    status: v.optional(v.union(v.literal('active'), v.literal('unsubscribed'))),
    unsubscribeToken: v.optional(v.string()),
    unsubscribedAt: v.optional(v.number()),
    updatedAt: v.optional(v.number()),
  })
    .index('by_email', ['email'])
    .index('by_subscribed_at', ['subscribedAt'])
    .index('by_unsubscribe_token', ['unsubscribeToken']),

  // 46. contactMessages (Messages sent via the public contact form)
  contactMessages: defineTable({
    localId: v.optional(v.string()), // legacy store id for deduplication
    name: v.string(),
    email: v.string(),
    subject: v.string(),
    message: v.string(),
    status: v.union(v.literal('Nouveau'), v.literal('Traité')),
    createdAt: v.number(),
    treatedBy: v.optional(v.string()),
    treatedAt: v.optional(v.number()),
  })
    .index('by_status', ['status'])
    .index('by_created_at', ['createdAt']),

  // 47. auditLogs (Admin action trail)
  auditLogs: defineTable({
    actor: v.string(),
    action: v.string(),
    target: v.string(),
    createdAt: v.number(),
  })
    .index('by_created_at', ['createdAt'])
    .index('by_actor', ['actor']),

  // 48. storedFiles (Original filename metadata for files in Convex _storage)
  storedFiles: defineTable({
    storageId: v.id('_storage'),
    originalFileName: v.string(),
    contentType: v.optional(v.string()),
    sizeBytes: v.optional(v.number()),
    uploadedBy: v.optional(v.id('users')),
    createdAt: v.number(),
  })
    .index('by_storage_id', ['storageId'])
    .index('by_created_at', ['createdAt']),

  // 49. universities (UNCHK Renforcement hierarchy root)
  universities: defineTable({
    seedKey: v.optional(v.string()),
    code: v.string(),
    name: v.string(),
    description: v.optional(v.string()),
    isActive: v.boolean(),
    order: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_code', ['code'])
    .index('by_seed_key', ['seedKey']),

  // 50. filieres (University academic tracks, e.g. IDA)
  filieres: defineTable({
    seedKey: v.optional(v.string()),
    universityId: v.optional(v.id('universities')),
    code: v.string(),
    name: v.string(),
    description: v.string(),
    semesters: v.array(v.string()),
    isActive: v.boolean(),
    order: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_code', ['code'])
    .index('by_university', ['universityId'])
    .index('by_seed_key', ['seedKey']),

  // 51. semesters (Academic semesters within a filiere)
  semesters: defineTable({
    seedKey: v.optional(v.string()),
    universityId: v.optional(v.id('universities')),
    filiereId: v.id('filieres'),
    code: v.union(
      v.literal('S1'),
      v.literal('S2'),
      v.literal('S3'),
      v.literal('S4'),
      v.literal('S5'),
      v.literal('S6')
    ),
    level: v.union(v.literal('L1'), v.literal('L2'), v.literal('L3')),
    label: v.string(),
    order: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_filiere', ['filiereId'])
    .index('by_filiere_code', ['filiereId', 'code'])
    .index('by_seed_key', ['seedKey']),

  // 52. ues (Unités d'enseignement UNCHK)
  ues: defineTable({
    seedKey: v.optional(v.string()),
    universityId: v.optional(v.id('universities')),
    filiereId: v.optional(v.id('filieres')),
    semesterId: v.optional(v.id('semesters')),
    code: v.string(),
    title: v.string(),
    credits: v.number(),
    semester: v.string(),
    filiere: v.string(),
    academicYear: v.optional(v.string()),
    description: v.string(),
    isPublished: v.boolean(),
    order: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_code', ['code'])
    .index('by_filiere', ['filiereId'])
    .index('by_semester', ['semesterId'])
    .index('by_seed_key', ['seedKey']),

  // 53. matieres (Subjects within a UE)
  matieres: defineTable({
    seedKey: v.optional(v.string()),
    ueId: v.id('ues'),
    code: v.string(),
    title: v.string(),
    description: v.optional(v.string()),
    credits: v.optional(v.number()),
    order: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_ue', ['ueId'])
    .index('by_code', ['code'])
    .index('by_seed_key', ['seedKey']),

  // 54. probableQuestions (Exam prep questions per UE)
  probableQuestions: defineTable({
    seedKey: v.optional(v.string()),
    ueId: v.optional(v.id('ues')),
    ueCode: v.string(),
    chapterTitle: v.string(),
    question: v.string(),
    answerOutline: v.string(),
    frequency: v.union(v.literal('Très fréquent'), v.literal('Fréquent'), v.literal('Classique')),
    difficulty: courseLevelValidator,
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_ue_code', ['ueCode'])
    .index('by_seed_key', ['seedKey']),

  // 55. flashcards (Exam prep flashcards per UE)
  flashcards: defineTable({
    seedKey: v.optional(v.string()),
    ueId: v.optional(v.id('ues')),
    ueCode: v.string(),
    front: v.string(),
    back: v.string(),
    topic: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_ue_code', ['ueCode'])
    .index('by_seed_key', ['seedKey']),

  // 56. liveSessions (Renforcement live sessions)
  liveSessions: defineTable({
    seedKey: v.optional(v.string()),
    ueId: v.optional(v.id('ues')),
    ueCode: v.string(),
    title: v.string(),
    description: v.string(),
    instructorName: v.string(),
    scheduledAt: v.string(),
    durationMinutes: v.number(),
    meetUrl: v.optional(v.string()),
    replayUrl: v.optional(v.string()),
    status: v.union(v.literal('À venir'), v.literal('En direct'), v.literal('Replay disponible')),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_ue_code', ['ueCode'])
    .index('by_seed_key', ['seedKey']),

  // 57. liveDuplexLeases (Atomic slot leases for gemini-live-duplex-1)
  liveDuplexLeases: defineTable({
    sessionId: v.string(),
    userId: v.string(),
    language: v.string(),
    startedAt: v.number(),
    lastHeartbeatAt: v.number(),
    lastAccountedAt: v.optional(v.number()),
    leaseExpiresAt: v.number(),
    sessionExpiresAt: v.number(),
    maxDurationSec: v.number(),
    promotedFromQueue: v.boolean(),
    claimedAt: v.optional(v.number()),
  })
    .index('by_session_id', ['sessionId'])
    .index('by_user_id', ['userId'])
    .index('by_lease_expires', ['leaseExpiresAt']),

  // 58. liveDuplexQueue (FIFO wait queue for gemini-live-duplex-1)
  liveDuplexQueue: defineTable({
    queueId: v.string(),
    userId: v.string(),
    language: v.string(),
    enqueuedAt: v.number(),
    lastPolledAt: v.number(),
    expiresAt: v.number(),
  })
    .index('by_queue_id', ['queueId'])
    .index('by_user_id', ['userId'])
    .index('by_enqueued_at', ['enqueuedAt'])
    .index('by_expires_at', ['expiresAt']),

  // 59. liveDailyUsage (Per-user daily Live audio/video quota, default 9 min = 540s/day)
  liveDailyUsage: defineTable({
    userId: v.string(),
    dateKey: v.string(),
    usedSec: v.number(),
    updatedAt: v.number(),
  }).index('by_user_date', ['userId', 'dateKey']),

  // 60. liveStandardSessions (Tracked gemini-live-1 sessions for 9-min/day quota enforcement)
  liveStandardSessions: defineTable({
    sessionId: v.string(),
    userId: v.string(),
    language: v.string(),
    startedAt: v.number(),
    lastAccountedAt: v.number(),
    leaseExpiresAt: v.optional(v.number()),
    sessionExpiresAt: v.number(),
    maxDurationSec: v.number(),
  })
    .index('by_session_id', ['sessionId'])
    .index('by_user_id', ['userId'])
    .index('by_lease_expires', ['leaseExpiresAt'])
    .index('by_session_expires', ['sessionExpiresAt']),

  // 61. liveConfig (Admin-configurable Live AI quotas, duration & model IDs)
  liveConfig: defineTable({
    key: v.literal('default'),
    duplexEnabled: v.boolean(),
    maxConcurrentSessions: v.number(),
    maxConcurrentLive1Sessions: v.optional(v.number()),
    dailyQuotaSec: v.number(),
    maxDurationSec: v.number(),
    duplexUpstreamModel: v.string(),
    standardUpstreamModel: v.string(),
    duplexVoiceName: v.optional(v.string()),
    standardVoiceName: v.optional(v.string()),
    updatedAt: v.number(),
    updatedBy: v.string(),
  }).index('by_key', ['key']),

  // 62. userGamification (Smart gamification: benevolent streaks, shields, daily quests & defeated bosses)
  userGamification: defineTable({
    userId: v.id('users'),
    currentStreak: v.number(),
    longestStreak: v.number(),
    lastActiveDate: v.optional(v.string()),
    activeDates: v.array(v.string()),
    shieldedDates: v.array(v.string()),
    streakShields: v.number(),
    claimedQuestKeys: v.array(v.string()),
    defeatedBossQuizIds: v.array(v.string()),
    totalXp: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_total_xp', ['totalXp']),

  // 63. labDrafts (Per-user auto-saved coding exercise/challenge/project drafts)
  labDrafts: defineTable({
    userId: v.id('users'),
    targetId: v.string(),
    language: codeLanguageValidator,
    files: workspaceFilesValidator,
    updatedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_target', ['userId', 'targetId']),

  // 64. aiQuotaConfig (Admin-configurable AI quotas per tier + global kill-switch & budget)
  aiQuotaConfig: defineTable({
    key: v.literal('default'),
    tiers: v.object({
      free: aiTierLimitsValidator,
      premium: aiTierLimitsValidator,
      instructor: aiTierLimitsValidator,
      admin: aiTierLimitsValidator,
    }),
    aiKillSwitch: v.boolean(),
    globalDailyBudgetMicroUsd: v.number(),
    updatedAt: v.number(),
    updatedBy: v.string(),
  }).index('by_key', ['key']),

  // 65. aiQuotaLedgers (Atomic daily & monthly AI usage + in-flight reservations per user)
  aiQuotaLedgers: defineTable({
    userId: v.id('users'),
    periodType: v.union(v.literal('daily'), v.literal('monthly')),
    periodKey: v.string(),
    tier: aiQuotaTierValidator,
    requestsUsed: v.number(),
    requestsReserved: v.number(),
    tokensUsed: v.number(),
    tokensReserved: v.number(),
    activeStreams: v.number(),
    estimatedCostMicroUsd: v.number(),
    updatedAt: v.number(),
  })
    .index('by_user_period', ['userId', 'periodType', 'periodKey'])
    .index('by_period', ['periodType', 'periodKey']),

  // 66. aiQuotaReservations (TTL leases for atomic Reserve -> Execute -> Reconcile/Release)
  aiQuotaReservations: defineTable({
    reservationId: v.string(),
    userId: v.id('users'),
    feature: aiFeatureValidator,
    tier: aiQuotaTierValidator,
    dailyKey: v.string(),
    monthlyKey: v.string(),
    reservedTokens: v.number(),
    status: v.union(
      v.literal('reserved'),
      v.literal('committed'),
      v.literal('released'),
      v.literal('expired')
    ),
    createdAt: v.number(),
    expiresAt: v.number(),
  })
    .index('by_reservation_id', ['reservationId'])
    .index('by_status_expires', ['status', 'expiresAt'])
    .index('by_user_status', ['userId', 'status']),

  // 67. aiUsageEvents (Fine-grained AI usage & cost telemetry)
  aiUsageEvents: defineTable({
    userId: v.id('users'),
    tier: aiQuotaTierValidator,
    feature: aiFeatureValidator,
    provider: v.union(v.literal('gemini'), v.literal('groq')),
    model: v.string(),
    inputTokens: v.number(),
    outputTokens: v.number(),
    estimatedCostMicroUsd: v.number(),
    status: v.union(v.literal('ok'), v.literal('aborted'), v.literal('error')),
    durationMs: v.number(),
    createdAt: v.number(),
  })
    .index('by_user_created', ['userId', 'createdAt'])
    .index('by_created', ['createdAt']),

  // 68. aiRateLimitBuckets (Distributed atomic per-user per-feature 60s rate limit buckets)
  aiRateLimitBuckets: defineTable({
    bucketKey: v.string(),
    windowStart: v.number(),
    count: v.number(),
    updatedAt: v.number(),
  }).index('by_bucket_key', ['bucketKey']),
});
