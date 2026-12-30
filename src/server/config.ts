/** Central runtime configuration. Secrets are read from environment only. */
const env = process.env;

export const config = {
  botToken: env.TELEGRAM_BOT_TOKEN ?? "",
  botUsername: env.TELEGRAM_BOT_USERNAME ?? "LumoGoBot",
  botWebhookSecret: env.TELEGRAM_WEBHOOK_SECRET ?? "",
  sessionSecret:
    env.SESSION_SECRET ?? env.TELEGRAM_BOT_TOKEN ?? "lumogo-local-development-secret-change-me",
  /** Dev login is allowed when explicitly enabled or when no bot token is configured (sandbox). */
  devLogin: env.ALLOW_DEV_LOGIN === "1" || env.ALLOW_DEV_LOGIN === "true" || !env.TELEGRAM_BOT_TOKEN,
  initDataTtlSeconds: 24 * 60 * 60,
  sessionTtlSeconds: 30 * 24 * 60 * 60,

  openaiApiKey: env.OPENAI_API_KEY ?? "",
  openaiModerationModel: env.OPENAI_MODERATION_MODEL ?? "omni-moderation-latest",
  openaiAnalysisModel: env.OPENAI_ANALYSIS_MODEL ?? "gpt-4o-mini",
  aiEnabled: Boolean(env.OPENAI_API_KEY),
  aiTimeoutMs: Number(env.AI_TIMEOUT_MS ?? 30000),
  aiMaxRetries: Number(env.AI_MAX_RETRIES ?? 2),
  aiMaxCostUsdPerProduct: Number(env.AI_MAX_COST_USD_PER_PRODUCT ?? 0.05),

  defaultCommissionPercent: Number(env.DEFAULT_COMMISSION_PERCENT ?? 10),
  maxFileSizeMb: Number(env.MAX_FILE_SIZE_MB ?? 10),
  appUrl: env.APP_URL ?? "",
  webhookUrl: env.TELEGRAM_WEBHOOK_URL ?? "",
} as const;

export const isProd = env.NODE_ENV === "production";
