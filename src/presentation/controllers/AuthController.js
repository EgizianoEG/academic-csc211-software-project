/** Handles authentication HTTP requests, session cookies and password/account management responses. */

import { Session } from '../../domain/Session.js';
import { SESSION_COOKIE_NAME } from '../middleware/sessionAuth.js';

export class AuthController {
  /**
   * @param {{ authService: object, config?: object }} deps
   */
  constructor({ authService, config = {} }) {
    this.authService = authService;
    this.config = config;
  }

  /**
   * @param {import('express').Response} res
   * @param {string} sessionId
   */
  setSessionCookie(res, sessionId) {
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      httpOnly: true,
      sameSite: 'lax',
      secure: Boolean(this.config && this.config.cookieSecure),
      maxAge: Session.INACTIVITY_MS,
      path: '/'
    });
  }

  /**
   * @param {import('express').Response} res
   */
  clearSessionCookie(res) {
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: Boolean(this.config && this.config.cookieSecure),
      path: '/'
    });
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async register(req, res) {
    const body = req.validatedBody || req.body || {};
    const { user, session } = await this.authService.register({
      email: body.email,
      password: body.password,
      currency: body.currency,
      acceptTerms: body.acceptTerms
    });
    this.setSessionCookie(res, session.sessionId);
    res.status(201).json({
      user,
      csrfToken: session.csrfToken
    });
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async login(req, res) {
    const body = req.validatedBody || req.body || {};
    const { user, session } = await this.authService.login({
      email: body.email,
      password: body.password,
      ipAddress: req.ip
    });
    this.setSessionCookie(res, session.sessionId);
    res.status(200).json({
      user,
      csrfToken: session.csrfToken
    });
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async logout(req, res) {
    const result = await this.authService.logout(req.session && req.session.sessionId);
    this.clearSessionCookie(res);
    res.status(200).json(result);
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async me(req, res) {
    const result = this.authService.getMe(req.user, req.session);
    res.status(200).json(result);
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async forgotPassword(req, res) {
    const body = req.validatedBody || req.body || {};
    const result = await this.authService.forgotPassword({
      email: body.email
    });
    res.status(200).json(result);
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async resetPassword(req, res) {
    const body = req.validatedBody || req.body || {};
    const result = await this.authService.resetPassword({
      email: body.email,
      otp: body.otp,
      newPassword: body.newPassword
    });
    res.status(200).json(result);
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async changePassword(req, res) {
    const body = req.validatedBody || req.body || {};
    const result = await this.authService.changePassword(req.user.userId, {
      currentPassword: body.currentPassword,
      newPassword: body.newPassword
    });
    res.status(200).json(result);
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async deleteAccount(req, res) {
    const body = req.validatedBody || req.body || {};
    const result = await this.authService.deleteAccount(req.user.userId, {
      password: body.password
    });
    this.clearSessionCookie(res);
    res.status(200).json(result);
  }
}
