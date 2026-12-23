/** Coordinates registration, session issuance, login throttling, password resets and account security workflows. */

import crypto from 'node:crypto';
import { User } from '../domain/User.js';
import { Session } from '../domain/Session.js';
import { ResetOtp } from '../domain/ResetOtp.js';
import { LoginAttempt } from '../domain/LoginAttempt.js';
import {
  ValidationError,
  AuthError,
  ConflictError,
  RateLimitError
} from '../domain/errors.js';
import { getCurrentAppDate } from '../config/env.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_REGEX = /^\d{6}$/;

export class AuthService {
  /**
   * @param {{
   *   userRepository: object,
   *   resetOtpRepository: object,
   *   loginAttemptRepository: object,
   *   sessionStore: object,
   *   passwordHasher: object,
   *   emailService: object,
   *   categoryService: object,
   *   transactionManager: object,
   *   config?: object
   * }} deps
   */
  constructor({
    userRepository,
    resetOtpRepository,
    loginAttemptRepository,
    sessionStore,
    passwordHasher,
    emailService,
    categoryService,
    transactionManager,
    config = {}
  }) {
    this.userRepository = userRepository;
    this.resetOtpRepository = resetOtpRepository;
    this.loginAttemptRepository = loginAttemptRepository;
    this.sessionStore = sessionStore;
    this.passwordHasher = passwordHasher;
    this.emailService = emailService;
    this.categoryService = categoryService;
    this.transactionManager = transactionManager;
    this.config = config;
  }

  /**
   * Build a new Session entity with cryptographically random IDs.
   * @param {string} userId
   * @param {Date} [now=new Date()]
   * @returns {Session}
   */
  buildSession(userId, now = new Date()) {
    return new Session({
      sessionId: crypto.randomBytes(32).toString('hex'),
      userId,
      csrfToken: crypto.randomBytes(32).toString('hex'),
      lastAccessedAt: now,
      expiresAt: new Date(now.getTime() + Session.INACTIVITY_MS),
      createdAt: now
    });
  }

  /**
   * Validate password strength and map detail field name when needed (e.g. newPassword).
   * @param {string} password
   * @param {string} [fieldName='password']
   */
  validatePassword(password, fieldName = 'password') {
    try {
      User.validatePasswordStrength(password);
    } catch (err) {
      if (err instanceof ValidationError && fieldName !== 'password') {
        throw new ValidationError(err.message, {
          details: (err.details || []).map((d) => ({
            field: fieldName,
            message: d.message
          }))
        });
      }
      throw err;
    }
  }

  /**
   * Register a new user, seed default categories, and issue initial session atomically.
   * @param {{ email: string, password: string, currency: string, acceptTerms?: boolean }} input
   * @returns {Promise<{ user: { userId: string, email: string, currency: string }, session: Session }>}
   */
  async register({ email, password, currency, acceptTerms }) {
    if (acceptTerms !== true) {
      throw new ValidationError(
        'You must accept the Terms of Use and Privacy Notice to register.',
        {
          details: [
            {
              field: 'acceptTerms',
              message: 'You must accept the Terms of Use and Privacy Notice.'
            }
          ]
        }
      );
    }

    this.validatePassword(password, 'password');

    const candidateUser = new User({
      userId: crypto.randomUUID(),
      email,
      passwordHash: 'pending-hash',
      currency
    });

    const existing = await this.userRepository.findByEmail(candidateUser.email);
    if (existing) {
      throw new ConflictError('An account with this email already exists.', {
        details: [{ field: 'email', message: 'An account with this email already exists.' }]
      });
    }

    const passwordHash = await this.passwordHasher.hash(password);
    candidateUser.changePasswordHash(passwordHash);

    try {
      return await this.transactionManager.withTransaction(async (tx) => {
        const createdUser = await this.userRepository.create(candidateUser, tx);
        await this.categoryService.seedDefaults(createdUser.userId, tx);
        const session = this.buildSession(createdUser.userId);
        await this.sessionStore.create(session, tx);

        return {
          user: createdUser.toJSON(),
          session
        };
      });
    } catch (err) {
      if (err && err.code === '23505') {
        throw new ConflictError('An account with this email already exists.', {
          details: [{ field: 'email', message: 'An account with this email already exists.' }]
        });
      }
      throw err;
    }
  }

  /**
   * Authenticate a user with IP-based failed login rate blocking.
   * Failed LoginAttempt updates persist outside any rolled-back transaction.
   * @param {{ email: string, password: string, ipAddress?: string }} input
   * @returns {Promise<{ user: { userId: string, email: string, currency: string }, session: Session }>}
   */
  async login({ email, password, ipAddress }) {
    const ip = String(ipAddress || '127.0.0.1').trim() || '127.0.0.1';
    const now = new Date();

    let attempt = await this.loginAttemptRepository.findByIp(ip);
    if (attempt && attempt.isBlocked(now)) {
      throw new RateLimitError(
        'Too many failed login attempts from this IP address. Please try again in 15 minutes.'
      );
    }

    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const details = [];
    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
      details.push({ field: 'email', message: 'Please provide a valid email address.' });
    }
    if (typeof password !== 'string' || password.length === 0) {
      details.push({ field: 'password', message: 'Password is required.' });
    }
    if (details.length > 0) {
      throw new ValidationError('Please correct the highlighted fields.', { details });
    }

    const user = await this.userRepository.findByEmail(normalizedEmail);
    const matches = user
      ? await this.passwordHasher.verify(password, user.passwordHash)
      : false;

    if (!user || !matches) {
      if (!attempt) {
        attempt = new LoginAttempt({ ipAddress: ip });
      }
      attempt.recordFailure(now);
      await this.loginAttemptRepository.save(attempt);
      throw new AuthError('Invalid email or password.');
    }

    if (attempt && (attempt.failedCount > 0 || attempt.blockedUntil !== null)) {
      attempt.reset(now);
      await this.loginAttemptRepository.save(attempt);
    }

    const session = this.buildSession(user.userId, now);
    await this.sessionStore.create(session);

    return {
      user: user.toJSON(),
      session
    };
  }

  /**
   * Delete active session on logout.
   * @param {string|null|undefined} sessionId
   * @returns {Promise<{ message: string }>}
   */
  async logout(sessionId) {
    if (sessionId && typeof sessionId === 'string') {
      await this.sessionStore.delete(sessionId);
    }
    return { message: 'Logged out successfully.' };
  }

  /**
   * Build current authenticated user session context.
   * @param {{ userId: string, email: string, currency: string }} user
   * @param {Session} session
   * @returns {{ user: object, csrfToken: string, appDate: string }}
   */
  getMe(user, session) {
    return {
      user,
      csrfToken: session.csrfToken,
      appDate: getCurrentAppDate(this.config.appTimezone)
    };
  }

  /**
   * Issue a single-use 6-digit password-reset OTP (20-minute TTL).
   * Invalidates any prior unused OTPs for the user.
   * @param {{ email: string }} input
   * @returns {Promise<{ message: string, devOtp?: string }>}
   */
  async forgotPassword({ email }) {
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
      throw new ValidationError('Please provide a valid email address.', {
        details: [{ field: 'email', message: 'Please provide a valid email address.' }]
      });
    }

    // Return the same public message whether the email exists to limit account enumeration.
    const genericMessage =
      'If an account with that email exists, a 6-digit reset code has been sent.';
    const user = await this.userRepository.findByEmail(normalizedEmail);
    if (!user) {
      return { message: genericMessage };
    }

    const otpCode = crypto.randomInt(0, 1000000).toString().padStart(6, '0');
    const codeHash = await this.passwordHasher.hash(otpCode);

    await this.transactionManager.withTransaction(async (tx) => {
      await this.resetOtpRepository.invalidateAllForUser(user.userId, tx);
      const now = new Date();
      const resetOtp = new ResetOtp({
        otpId: crypto.randomUUID(),
        userId: user.userId,
        codeHash,
        issuedAt: now,
        expiresAt: new Date(now.getTime() + ResetOtp.TTL_MS),
        used: false,
        wrongAttempts: 0
      });
      await this.resetOtpRepository.create(resetOtp, tx);
    });

    await this.emailService.sendOtp(user.email, otpCode);

    const response = { message: genericMessage };
    const hasSmtpHost = Boolean(this.config.smtp && this.config.smtp.host);
    if (this.config.otpTestFallback && !hasSmtpHost) {
      response.devOtp = otpCode;
    }
    return response;
  }

  /**
   * Verify OTP and set a new password, invalidating all active sessions for the user.
   * Input format & password strength are validated before consuming an OTP attempt.
   * @param {{ email: string, otp: string, newPassword: string }} input
   * @returns {Promise<{ message: string }>}
   */
  async resetPassword({ email, otp, newPassword }) {
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const trimmedOtp = typeof otp === 'string' ? otp.trim() : '';

    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
      throw new ValidationError('Please provide a valid email address.', {
        details: [{ field: 'email', message: 'Please provide a valid email address.' }]
      });
    }
    if (!OTP_REGEX.test(trimmedOtp)) {
      throw new ValidationError('OTP must be a 6-digit numeric code.', {
        details: [{ field: 'otp', message: 'OTP must be a 6-digit numeric code.' }]
      });
    }
    this.validatePassword(newPassword, 'newPassword');

    const user = await this.userRepository.findByEmail(normalizedEmail);
    if (!user) {
      throw new AuthError('Invalid or expired OTP code.');
    }

    const activeOtp = await this.resetOtpRepository.findLatestActiveByUserId(user.userId);
    const now = new Date();
    if (!activeOtp || !activeOtp.canBeUsed(now)) {
      throw new AuthError('Invalid or expired OTP code.');
    }

    const matches = await this.passwordHasher.verify(trimmedOtp, activeOtp.codeHash);
    if (!matches) {
      activeOtp.recordWrongAttempt();
      await this.resetOtpRepository.save(activeOtp);
      throw new AuthError('Invalid or expired OTP code.');
    }

    const newPasswordHash = await this.passwordHasher.hash(newPassword);
    // Consume the code, change the password and revoke existing sessions together.
    await this.transactionManager.withTransaction(async (tx) => {
      activeOtp.markUsed();
      await this.resetOtpRepository.save(activeOtp, tx);
      await this.userRepository.updatePasswordHash(user.userId, newPasswordHash, tx);
      await this.sessionStore.deleteByUserId(user.userId, tx);
    });

    return { message: 'Password updated successfully. Please sign in again.' };
  }

  /**
   * Change password for an authenticated user after verifying currentPassword.
   * @param {string} userId
   * @param {{ currentPassword: string, newPassword: string }} input
   * @returns {Promise<{ message: string }>}
   */
  async changePassword(userId, { currentPassword, newPassword }) {
    if (typeof currentPassword !== 'string' || currentPassword.length === 0) {
      throw new ValidationError('Current password is required.', {
        details: [{ field: 'currentPassword', message: 'Current password is required.' }]
      });
    }
    this.validatePassword(newPassword, 'newPassword');

    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new AuthError('Authentication required.');
    }

    const matches = await this.passwordHasher.verify(currentPassword, user.passwordHash);
    if (!matches) {
      throw new AuthError('Current password is incorrect.');
    }

    const newPasswordHash = await this.passwordHasher.hash(newPassword);
    await this.userRepository.updatePasswordHash(userId, newPasswordHash);

    return { message: 'Password changed successfully.' };
  }

  /**
   * Permanently erase the authenticated user and all owned data after password verification.
   * @param {string} userId
   * @param {{ password: string }} input
   * @returns {Promise<{ message: string }>}
   */
  async deleteAccount(userId, { password }) {
    if (typeof password !== 'string' || password.length === 0) {
      throw new ValidationError('Password confirmation is required.', {
        details: [{ field: 'password', message: 'Current password is required.' }]
      });
    }

    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new AuthError('Authentication required.');
    }

    const matches = await this.passwordHasher.verify(password, user.passwordHash);
    if (!matches) {
      throw new AuthError('Incorrect password.');
    }

    await this.transactionManager.withTransaction(async (tx) => {
      await this.userRepository.delete(userId, tx);
    });

    return { message: 'Your account and all associated data have been permanently deleted.' };
  }
}
