/** Loads runtime settings and provides application-time-zone dates for consistent financial periods. */

/**
 * Load and validate runtime configuration from process.env and optional overrides.
 * @param {object} [overrides]
 * @returns {Readonly<object>}
 */
export function loadConfig(overrides = {}) {
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const defaultBcryptRounds = nodeEnv === 'test' ? 4 : 12;

  const smtpOverrides = overrides.smtp || {};
  const smtp = Object.freeze({
    host: smtpOverrides.host ?? process.env.SMTP_HOST ?? '',
    port: Number(smtpOverrides.port ?? process.env.SMTP_PORT ?? 587),
    secure:
      smtpOverrides.secure !== undefined
        ? Boolean(smtpOverrides.secure)
        : process.env.SMTP_SECURE === 'true',
    user: smtpOverrides.user ?? process.env.SMTP_USER ?? '',
    pass: smtpOverrides.pass ?? process.env.SMTP_PASS ?? '',
    from:
      smtpOverrides.from ??
      process.env.SMTP_FROM ??
      'Netleft <no-reply@netleft.local>'
  });

  const config = {
    port: Number(overrides.port ?? process.env.PORT ?? 3000),
    nodeEnv,
    databaseUrl:
      overrides.databaseUrl ??
      process.env.DATABASE_URL ??
      'postgresql://netleft:netleft@localhost:5432/netleft',
    dbSsl:
      overrides.dbSsl !== undefined
        ? Boolean(overrides.dbSsl)
        : process.env.DB_SSL === 'true',
    dbSslRejectUnauthorized:
      overrides.dbSslRejectUnauthorized !== undefined
        ? Boolean(overrides.dbSslRejectUnauthorized)
        : process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
    sessionSecret:
      overrides.sessionSecret ??
      process.env.SESSION_SECRET ??
      'dev-insecure-change-me',
    cookieSecure:
      overrides.cookieSecure !== undefined
        ? Boolean(overrides.cookieSecure)
        : process.env.COOKIE_SECURE === 'true',
    trustProxy: Number(overrides.trustProxy ?? process.env.TRUST_PROXY ?? 0),
    appTimezone: overrides.appTimezone ?? process.env.APP_TIMEZONE ?? 'UTC',
    rateLimitMax: Number(
      overrides.rateLimitMax ?? process.env.RATE_LIMIT_MAX ?? 100
    ),
    bcryptRounds: Number(
      overrides.bcryptRounds ?? process.env.BCRYPT_ROUNDS ?? defaultBcryptRounds
    ),
    smtp,
    otpTestFallback:
      overrides.otpTestFallback !== undefined
        ? Boolean(overrides.otpTestFallback)
        : process.env.OTP_TEST_FALLBACK === 'true'
  };

  return Object.freeze(config);
}

/**
 * Format a Date in the configured IANA time zone as YYYY-MM-DD.
 * @param {string} [timeZone='UTC']
 * @param {Date} [now=new Date()]
 * @returns {string}
 */
export function getCurrentAppDate(timeZone = 'UTC', now = new Date()) {
  const tz = timeZone || 'UTC';
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  return formatter.format(now);
}

/**
 * Format a Date in the configured IANA time zone as YYYY-MM.
 * @param {string} [timeZone='UTC']
 * @param {Date} [now=new Date()]
 * @returns {string}
 */
export function getCurrentYearMonth(timeZone = 'UTC', now = new Date()) {
  return getCurrentAppDate(timeZone, now).slice(0, 7);
}
