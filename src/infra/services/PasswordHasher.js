/** Wraps bcrypt password hashing and comparison behind an injectable infrastructure service. */

import bcrypt from 'bcryptjs';

export class PasswordHasher {
  /**
   * @param {{ bcryptRounds?: number, config?: { bcryptRounds?: number } }} [opts={}]
   */
  constructor(opts = {}) {
    const rounds =
      opts.bcryptRounds ??
      (opts.config ? opts.config.bcryptRounds : undefined) ??
      10;
    this.rounds = Number(rounds);
  }

  /**
   * @param {string} plain
   * @returns {Promise<string>}
   */
  async hash(plain) {
    return bcrypt.hash(String(plain), this.rounds);
  }

  /**
   * @param {string} plain
   * @param {string} hashed
   * @returns {Promise<boolean>}
   */
  async verify(plain, hashed) {
    if (!plain || !hashed) {
      return false;
    }
    return bcrypt.compare(String(plain), String(hashed));
  }
}

export default PasswordHasher;
