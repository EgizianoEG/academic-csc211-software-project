/** Models authenticated sessions and their sliding inactivity expiration. */

import { ValidationError } from './errors.js';

export class Session {
  static INACTIVITY_MS = 30 * 60 * 1000;

  /**
   * @param {{ sessionId: string, userId: string, csrfToken: string, lastAccessedAt?: Date, expiresAt?: Date, createdAt?: Date }} props
   */
  constructor({
    sessionId,
    userId,
    csrfToken,
    lastAccessedAt = new Date(),
    expiresAt,
    createdAt = new Date()
  }) {
    if (!sessionId || typeof sessionId !== 'string') {
      throw new ValidationError('Valid sessionId is required.');
    }
    if (!userId || typeof userId !== 'string') {
      throw new ValidationError('Valid userId is required.');
    }
    if (!csrfToken || typeof csrfToken !== 'string') {
      throw new ValidationError('Valid csrfToken is required.');
    }

    const lastAcc =
      lastAccessedAt instanceof Date ? new Date(lastAccessedAt.getTime()) : new Date(lastAccessedAt);
    const exp =
      expiresAt !== undefined
        ? expiresAt instanceof Date
          ? new Date(expiresAt.getTime())
          : new Date(expiresAt)
        : new Date(lastAcc.getTime() + Session.INACTIVITY_MS);

    this.sessionId = sessionId;
    this.userId = userId;
    this.csrfToken = csrfToken;
    this.lastAccessedAt = lastAcc;
    this.expiresAt = exp;
    this.createdAt = createdAt instanceof Date ? createdAt : new Date(createdAt);
  }

  /**
   * @param {Date} [now=new Date()]
   * @returns {boolean}
   */
  isExpired(now = new Date()) {
    const nowDate = now instanceof Date ? now : new Date(now);
    return nowDate.getTime() >= this.expiresAt.getTime();
  }

  /**
   * Slide session expiration forward by 30 minutes from now.
   * @param {Date} [now=new Date()]
   */
  refresh(now = new Date()) {
    const nowDate = now instanceof Date ? now : new Date(now);
    this.lastAccessedAt = new Date(nowDate.getTime());
    this.expiresAt = new Date(nowDate.getTime() + Session.INACTIVITY_MS);
  }
}

export default Session;
