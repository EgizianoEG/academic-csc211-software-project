/** Models password-reset codes, expiry, attempt limits and single-use state. */

import { ValidationError } from './errors.js';

export class ResetOtp {
  static TTL_MS = 20 * 60 * 1000;
  static MAX_ATTEMPTS = 5;

  /**
   * @param {{ otpId: string, userId: string, codeHash: string, issuedAt?: Date, expiresAt?: Date, used?: boolean, wrongAttempts?: number }} props
   */
  constructor({
    otpId,
    userId,
    codeHash,
    issuedAt = new Date(),
    expiresAt,
    used = false,
    wrongAttempts = 0
  }) {
    if (!otpId || typeof otpId !== 'string') {
      throw new ValidationError('Valid otpId is required.');
    }
    if (!userId || typeof userId !== 'string') {
      throw new ValidationError('Valid userId is required.');
    }
    if (!codeHash || typeof codeHash !== 'string') {
      throw new ValidationError('Valid codeHash is required.');
    }

    const issued = issuedAt instanceof Date ? new Date(issuedAt.getTime()) : new Date(issuedAt);
    const exp =
      expiresAt !== undefined
        ? expiresAt instanceof Date
          ? new Date(expiresAt.getTime())
          : new Date(expiresAt)
        : new Date(issued.getTime() + ResetOtp.TTL_MS);

    this.otpId = otpId;
    this.userId = userId;
    this.codeHash = codeHash;
    this.issuedAt = issued;
    this.expiresAt = exp;
    this.used = Boolean(used);
    this.wrongAttempts = Number.isInteger(wrongAttempts) && wrongAttempts >= 0 ? wrongAttempts : 0;
  }

  /**
   * @param {Date} [now=new Date()]
   * @param {number} [maxAttempts=ResetOtp.MAX_ATTEMPTS]
   * @returns {boolean}
   */
  canBeUsed(now = new Date(), maxAttempts = ResetOtp.MAX_ATTEMPTS) {
    const nowDate = now instanceof Date ? now : new Date(now);
    return (
      !this.used &&
      this.wrongAttempts < maxAttempts &&
      nowDate.getTime() < this.expiresAt.getTime()
    );
  }

  recordWrongAttempt() {
    this.wrongAttempts += 1;
  }

  markUsed() {
    this.used = true;
  }
}

export default ResetOtp;
