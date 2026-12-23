/** Delivers password-reset codes through SMTP or a test fallback outbox when configured. */

import nodemailer from 'nodemailer';

export class EmailService {
  /**
   * @param {{ config?: object, smtp?: object, nodeEnv?: string, otpTestFallback?: boolean }} [opts={}]
   */
  constructor(opts = {}) {
    this.config = opts.config ? opts.config : opts;
    this.testOutbox = new Map();
    this.transporter = null;

    const smtp = this.config.smtp || {};
    if (smtp.host) {
      this.transporter = nodemailer.createTransport({
        host: smtp.host,
        port: Number(smtp.port || 587),
        secure: Boolean(smtp.secure),
        auth: smtp.user
          ? {
              user: smtp.user,
              pass: smtp.pass || ''
            }
          : undefined
      });
    }
  }

  /**
   * Send a 6-digit password-reset OTP via SMTP or store in safe dev/test fallback.
   * @param {string} email
   * @param {string} otpCode
   * @returns {Promise<{ mode: 'smtp' | 'fallback' }>}
   */
  async sendOtp(email, otpCode) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const smtp = this.config.smtp || {};

    if (this.transporter && smtp.host) {
      await this.transporter.sendMail({
        from: smtp.from || 'Netleft <no-reply@netleft.local>',
        to: normalizedEmail,
        subject: 'Netleft Password Reset Code',
        text: `Your Netleft password reset code is: ${otpCode}\n\nThis code expires in 20 minutes and can only be used once.`
      });
      return { mode: 'smtp' };
    }

    if (this.config.nodeEnv === 'test' || this.config.otpTestFallback) {
      this.testOutbox.set(normalizedEmail, otpCode);
    }

    if (this.config.nodeEnv !== 'test') {
      console.warn(
        '[EmailService] SMTP_HOST is not configured; using safe OTP fallback mode.'
      );
    }

    return { mode: 'fallback' };
  }

  /**
   * Retrieve the latest OTP sent to an email in test/fallback mode.
   * @param {string} email
   * @returns {string|null}
   */
  getLastOtpForTest(email) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    return this.testOutbox.has(normalizedEmail)
      ? this.testOutbox.get(normalizedEmail)
      : null;
  }

  clearTestOutbox() {
    this.testOutbox.clear();
  }
}

export default EmailService;
