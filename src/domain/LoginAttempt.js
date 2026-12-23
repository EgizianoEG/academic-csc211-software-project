/** Models failed login tracking and the temporary blocking window for an IP address. */

import { ValidationError } from './errors.js';

export class LoginAttempt {
  static MAX_FAILURES = 5;
  static BLOCK_DURATION_MS = 15 * 60 * 1000;

  /**
   * @param {{ ipAddress: string, failedCount?: number, blockedUntil?: (Date|null), updatedAt?: Date }} props
   */
  constructor({ ipAddress, failedCount = 0, blockedUntil = null, updatedAt = new Date() }) {
    if (!ipAddress || typeof ipAddress !== 'string') {
      throw new ValidationError('Valid ipAddress is required.');
    }

    this.ipAddress = ipAddress;
    this.failedCount = Number.isInteger(failedCount) && failedCount >= 0 ? failedCount : 0;
    this.blockedUntil =
      blockedUntil === null || blockedUntil === undefined
        ? null
        : blockedUntil instanceof Date
          ? new Date(blockedUntil.getTime())
          : new Date(blockedUntil);
    this.updatedAt = updatedAt instanceof Date ? updatedAt : new Date(updatedAt);
  }

  /**
   * @param {Date} [now=new Date()]
   * @returns {boolean}
   */
  isBlocked(now = new Date()) {
    if (!this.blockedUntil) {
      return false;
    }
    const nowDate = now instanceof Date ? now : new Date(now);
    return nowDate.getTime() < this.blockedUntil.getTime();
  }

  /**
   * Record a failed login attempt; resets stale expired blocks back to 1 failure.
   * @param {Date} [now=new Date()]
   */
  recordFailure(now = new Date()) {
    const nowDate = now instanceof Date ? now : new Date(now);

    if (this.blockedUntil && this.blockedUntil.getTime() <= nowDate.getTime()) {
      this.failedCount = 1;
      this.blockedUntil = null;
      this.updatedAt = nowDate;
      return;
    }

    this.failedCount += 1;
    if (this.failedCount >= LoginAttempt.MAX_FAILURES) {
      this.blockedUntil = new Date(nowDate.getTime() + LoginAttempt.BLOCK_DURATION_MS);
    }
    this.updatedAt = nowDate;
  }

  /**
   * @param {Date} [now=new Date()]
   */
  reset(now = new Date()) {
    this.failedCount = 0;
    this.blockedUntil = null;
    this.updatedAt = now instanceof Date ? now : new Date(now);
  }
}

export default LoginAttempt;
