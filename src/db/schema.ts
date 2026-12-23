import { pgTable, serial, integer, numeric, text, timestamp, unique, primaryKey, boolean, jsonb, bigint, index } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").notNull().unique(),
  emailVerified: timestamp("email_verified", { mode: "date" }),
  image: text("image"),
  language: text("language").default("es"),
  appLockEnabled: boolean("app_lock_enabled").notNull().default(false),
  appLockTimeoutMinutes: integer("app_lock_timeout_minutes").notNull().default(15),
  lastWrappedYearSeen: integer("last_wrapped_year_seen"),
});

export const accounts = pgTable(
  "accounts",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (t) => ({
    compositePk: primaryKey({ columns: [t.provider, t.providerAccountId] }),
  })
);

export const sessions = pgTable("sessions", {
  sessionToken: text("session_token").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
  createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  lastActivityAt: timestamp("last_activity_at", { mode: "date" }).notNull().defaultNow(),
  lockedAt: timestamp("locked_at", { mode: "date" }),
  stepUpVerifiedAt: timestamp("step_up_verified_at", { mode: "date" }),
});

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (t) => ({
    compositePk: primaryKey({ columns: [t.identifier, t.token] }),
  })
);

export const authenticators = pgTable(
  "authenticators",
  {
    credentialID: text("credential_id").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    providerAccountId: text("provider_account_id").notNull(),
    credentialPublicKey: text("credential_public_key").notNull(),
    counter: integer("counter").notNull(),
    credentialDeviceType: text("credential_device_type").notNull(),
    credentialBackedUp: boolean("credential_backed_up").notNull(),
    transports: text("transports"),
  },
  (t) => ({
    compositePk: primaryKey({ columns: [t.userId, t.credentialID] }),
  })
);

export const years = pgTable("years", {
  id: serial("id").primaryKey(),
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  year: integer("year").notNull(),
  startingBalance: numeric("starting_balance", { precision: 12, scale: 2 }).notNull().default("0"),
  carryOverVersion: integer("carry_over_version").notNull().default(0),
  estimatedSalary: numeric("estimated_salary", { precision: 12, scale: 2 }).notNull().default("0"),
  hasExtraPayments: boolean("has_extra_payments").notNull().default(false),
  estimatedExtraPayment: numeric("estimated_extra_payment", { precision: 12, scale: 2 }).notNull().default("0"),
  monthlyInvestment: numeric("monthly_investment", { precision: 12, scale: 2 }).notNull().default("0"),
  monthlyHomeExpense: numeric("monthly_home_expense", { precision: 12, scale: 2 }).notNull().default("0"),
  monthlyPersonalBudget: numeric("monthly_personal_budget", { precision: 12, scale: 2 }).notNull().default("0"),
  interestRate: numeric("interest_rate", { precision: 5, scale: 4 }).notNull().default("0"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [unique().on(t.userId, t.year)]);

export const historicalYears = pgTable("historical_years", {
  id: serial("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  year: integer("year").notNull(),
  startingBalance: numeric("starting_balance", { precision: 12, scale: 2 }).notNull().default("0"),
  finalBalance: numeric("final_balance", { precision: 12, scale: 2 }).notNull().default("0"),
  investedAmount: numeric("invested_amount", { precision: 12, scale: 2 }).notNull().default("0"),
  interestsEarned: numeric("interests_earned", { precision: 12, scale: 2 }).notNull().default("0"),
  savingsRate: numeric("savings_rate", { precision: 5, scale: 4 }),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [unique().on(t.userId, t.year)]);

export const months = pgTable(
  "months",
  {
    id: serial("id").primaryKey(),
    yearId: integer("year_id")
      .notNull()
      .references(() => years.id, { onDelete: "cascade" }),
    month: integer("month").notNull(), // 1-12
    homeExpense: numeric("home_expense", { precision: 12, scale: 2 }).notNull().default("0"),
    personalExpense: numeric("personal_expense", { precision: 12, scale: 2 }).notNull().default("0"),
    investment: numeric("investment", { precision: 12, scale: 2 }).notNull().default("0"),
    investmentManualOverride: boolean("investment_manual_override").notNull().default(false),
    payslip: numeric("payslip", { precision: 12, scale: 2 }).notNull().default("0"),
    payslipManualOverride: boolean("payslip_manual_override").notNull().default(false),
    additionalPayslip: numeric("additional_payslip", { precision: 12, scale: 2 }).notNull().default("0"),
    additionalPayslipManualOverride: boolean("additional_payslip_manual_override").notNull().default(false),
    interests: numeric("interests", { precision: 12, scale: 2 }).notNull().default("0"),
    interestsManualOverride: boolean("interests_manual_override").notNull().default(false),
    homeExpenseManualOverride: boolean("home_expense_manual_override").notNull().default(false),
    personalExpenseManualOverride: boolean("personal_expense_manual_override").notNull().default(false),
    personalRemaining: numeric("personal_remaining", { precision: 12, scale: 2 }).notNull().default("0"),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [unique().on(t.yearId, t.month)]
);

export const additionalEntryGroups = pgTable("additional_entry_groups", {
  id: serial("id").primaryKey(),
  monthId: integer("month_id")
    .notNull()
    .references(() => months.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  isCompleted: boolean("is_completed").notNull().default(false),
  tagId: integer("tag_id")
    .references(() => tags.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow(),
});

export const additionalEntries = pgTable("additional_entries", {
  id: serial("id").primaryKey(),
  monthId: integer("month_id")
    .notNull()
    .references(() => months.id, { onDelete: "cascade" }),
  groupId: integer("group_id")
    .references(() => additionalEntryGroups.id, { onDelete: "cascade" }),
  type: text("type").notNull(), // 'income' | 'expense'
  label: text("label").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull().default("0"),
  isRecurring: boolean("is_recurring").notNull().default(false),
  isInvestment: boolean("is_investment").notNull().default(false),
  isCompleted: boolean("is_completed").notNull().default(false),
  tagId: integer("tag_id")
    .references(() => tags.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow(),
});

export const tags = pgTable("tags", {
  id: serial("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  color: text("color").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const yearRecurringExpenses = pgTable("year_recurring_expenses", {
  id: serial("id").primaryKey(),
  yearId: integer("year_id")
    .notNull()
    .references(() => years.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull().default("0"),
  tagId: integer("tag_id")
    .references(() => tags.id, { onDelete: "set null" }),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
});

export const monthlyRecurringExpenses = pgTable("monthly_recurring_expenses", {
  id: serial("id").primaryKey(),
  monthId: integer("month_id")
    .notNull()
    .references(() => months.id, { onDelete: "cascade" }),
  yearRecurringExpenseId: integer("year_recurring_expense_id")
    .references(() => yearRecurringExpenses.id, { onDelete: "set null" }),
  label: text("label").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull().default("0"),
  tagId: integer("tag_id")
    .references(() => tags.id, { onDelete: "set null" }),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
});

export const mcpTokens = pgTable("mcp_tokens", {
  id: serial("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  tokenPrefix: text("token_prefix").notNull(),
  // "read" or "write". Write tools are only registered for "write" tokens.
  scope: text("scope").notNull().default("read"),
  createdAt: timestamp("created_at").defaultNow(),
  lastUsedAt: timestamp("last_used_at"),
});

// OAuth 2.1 for MCP clients that can't send a static token (e.g. the Gemini app).
// Clients register themselves (RFC 7591) as public clients; only hashes of codes
// and tokens are stored. See docs/features/mcp-server.md.
export const oauthClients = pgTable("oauth_clients", {
  clientId: text("client_id").primaryKey(),
  clientName: text("client_name").notNull(),
  redirectUris: jsonb("redirect_uris").$type<string[]>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const oauthAuthorizationCodes = pgTable("oauth_authorization_codes", {
  codeHash: text("code_hash").primaryKey(),
  clientId: text("client_id")
    .notNull()
    .references(() => oauthClients.clientId, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  codeChallenge: text("code_challenge").notNull(),
  scope: text("scope").notNull().default("read"),
  expiresAt: timestamp("expires_at").notNull(),
});

export const oauthGrants = pgTable("oauth_grants", {
  id: serial("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  clientId: text("client_id")
    .notNull()
    .references(() => oauthClients.clientId, { onDelete: "cascade" }),
  // "read" or "write", like mcp_tokens.scope.
  scope: text("scope").notNull().default("read"),
  refreshTokenHash: text("refresh_token_hash").notNull().unique(),
  accessTokenHash: text("access_token_hash").notNull().unique(),
  accessExpiresAt: timestamp("access_expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  lastUsedAt: timestamp("last_used_at"),
});

export const aiMonthlyUsage = pgTable(
  "ai_monthly_usage",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    monthKey: text("month_key").notNull(), // UTC "YYYY-MM"
    costUsd: numeric("cost_usd", { precision: 12, scale: 6 }).notNull().default("0"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    requestCount: integer("request_count").notNull().default(0),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [unique().on(t.userId, t.monthKey)]
);

// Telegram channel of the AI assistant (queries and confirmed writes). One
// Telegram account per user; see docs/features/telegram-assistant.md.
export const telegramLinks = pgTable("telegram_links", {
  id: serial("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  telegramUserId: bigint("telegram_user_id", { mode: "number" }).notNull().unique(),
  chatId: bigint("chat_id", { mode: "number" }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  lastUsedAt: timestamp("last_used_at"),
});

// Telegram update ids already handled, so webhook retries are answered once.
// Exact ids, not ordering: Telegram may restart update ids at a random value
// after a week without updates. Rows older than 48 h are pruned.
export const telegramProcessedUpdates = pgTable("telegram_processed_updates", {
  updateId: bigint("update_id", { mode: "number" }).primaryKey(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Single-use deep-link tokens; only SHA-256 hashes are stored.
export const telegramLinkTokens = pgTable("telegram_link_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at").notNull(),
});

// Last few user/assistant texts, JSON encrypted with encryptSecret.
export const telegramConversations = pgTable("telegram_conversations", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  messages: text("messages").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Pending write proposals awaiting an inline Confirm/Cancel tap in Telegram.
// Only SHA-256 hashes of the callback token are stored; payload is encrypted
// with encryptSecret and consumed atomically on tap.
export const telegramPendingActions = pgTable("telegram_pending_actions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  chatId: bigint("chat_id", { mode: "number" }).notNull(),
  payload: text("payload").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Registered WebAuthn passkeys for account-level App Lock and step-up verification.
// See docs/features/passkey-app-lock.md.
export const userPasskeys = pgTable(
  "user_passkeys",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    credentialId: text("credential_id").notNull().unique(),
    publicKey: text("public_key").notNull(),
    counter: bigint("counter", { mode: "number" }).notNull().default(0),
    deviceType: text("device_type").notNull(),
    backedUp: boolean("backed_up").notNull().default(false),
    transports: text("transports"),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { mode: "date" }),
  },
  (t) => [index("user_passkeys_user_id_idx").on(t.userId)]
);

// Short-lived, single-use WebAuthn challenges consumed atomically on verification.
export const webauthnChallenges = pgTable(
  "webauthn_challenges",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: text("purpose").notNull(), // "register" | "unlock" | "step_up"
    challenge: text("challenge").notNull(),
    expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (t) => [index("webauthn_challenges_user_id_idx").on(t.userId)]
);
