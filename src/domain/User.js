/** Defines a Netleft user and validates identity and password-related domain fields. */

import { ValidationError } from './errors.js';
import { isValidCurrency } from './enums.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class User {
  /**
   * @param {{ userId: string, email: string, passwordHash: string, currency: string, termsAcceptedAt?: Date, createdAt?: Date }} props
   */
  constructor({
    userId,
    email,
    passwordHash,
    currency,
    termsAcceptedAt = new Date(),
    createdAt = new Date()
  }) {
    if (!userId || typeof userId !== 'string') {
      throw new ValidationError('Valid userId is required.');
    }

    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
      throw new ValidationError('Please provide a valid email address.', {
        details: [{ field: 'email', message: 'Please provide a valid email address.' }]
      });
    }

    if (!passwordHash || typeof passwordHash !== 'string') {
      throw new ValidationError('Password hash is required.');
    }

    const normalizedCurrency = typeof currency === 'string' ? currency.trim().toUpperCase() : '';
    if (!isValidCurrency(normalizedCurrency)) {
      throw new ValidationError('Please provide a valid 3-letter currency code.', {
        details: [{ field: 'currency', message: 'Currency must be a 3-letter ISO code (e.g. USD).' }]
      });
    }

    this.userId = userId;
    this.email = normalizedEmail;
    this.passwordHash = passwordHash;
    this.currency = normalizedCurrency;
    this.termsAcceptedAt = termsAcceptedAt instanceof Date ? termsAcceptedAt : new Date(termsAcceptedAt);
    this.createdAt = createdAt instanceof Date ? createdAt : new Date(createdAt);
  }

  /**
   * Validate raw password strength (min 8 chars, at least 1 letter and 1 digit).
   * @param {string} password
   */
  static validatePasswordStrength(password) {
    if (
      typeof password !== 'string' ||
      password.length < 8 ||
      !/[A-Za-z]/.test(password) ||
      !/\d/.test(password)
    ) {
      throw new ValidationError(
        'Password must be at least 8 characters and include at least one letter and one number.',
        {
          details: [
            {
              field: 'password',
              message:
                'Password must be at least 8 characters and include at least one letter and one number.'
            }
          ]
        }
      );
    }
  }

  /**
   * @param {string} hash
   */
  changePasswordHash(hash) {
    if (!hash || typeof hash !== 'string') {
      throw new ValidationError('Password hash must be a non-empty string.');
    }
    this.passwordHash = hash;
  }

  /**
   * Serialize public user fields (never exposes passwordHash).
   * @returns {{ userId: string, email: string, currency: string }}
   */
  toJSON() {
    return {
      userId: this.userId,
      email: this.email,
      currency: this.currency
    };
  }
}

export default User;
