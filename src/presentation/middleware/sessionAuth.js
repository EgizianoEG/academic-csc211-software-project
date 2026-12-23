/** Authenticates cookie-backed sessions, refreshes inactivity expiry and attaches the current user/session to requests. */

import { AuthError } from '../../domain/errors.js';
import { Session } from '../../domain/Session.js';

export const SESSION_COOKIE_NAME = 'netleft_sid';

function clearSessionCookie(res, config) {
  if (typeof res.clearCookie === 'function') {
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: Boolean(config && config.cookieSecure),
      path: '/'
    });
  }
}

/**
 * Create session authentication middleware with 30-minute sliding inactivity refresh.
 * @param {{ sessionStore: object, userRepository: object, config?: object }} deps
 */
export function createSessionAuth({ sessionStore, userRepository, config = {} }) {
  return async function sessionAuth(req, res, next) {
    try {
      const sessionId = req.cookies && req.cookies[SESSION_COOKIE_NAME];
      if (!sessionId || typeof sessionId !== 'string') {
        return next(new AuthError('Authentication required.'));
      }

      const session = await sessionStore.findById(sessionId);
      if (!session) {
        clearSessionCookie(res, config);
        return next(new AuthError('Invalid or expired session.'));
      }

      const now = new Date();
      if (session.isExpired(now)) {
        await sessionStore.delete(session.sessionId);
        clearSessionCookie(res, config);
        return next(new AuthError('Session expired due to inactivity. Please log in again.'));
      }

      const user = await userRepository.findById(session.userId);
      if (!user) {
        await sessionStore.delete(session.sessionId);
        clearSessionCookie(res, config);
        return next(new AuthError('Authentication required.'));
      }

      // Keep the server-side expiry and browser cookie lifetime aligned after valid activity.
      session.refresh(now);
      await sessionStore.save(session);

      if (typeof res.cookie === 'function') {
        res.cookie(SESSION_COOKIE_NAME, session.sessionId, {
          httpOnly: true,
          sameSite: 'lax',
          secure: Boolean(config && config.cookieSecure),
          path: '/',
          maxAge: Session.INACTIVITY_MS
        });
      }

      req.user = user.toJSON();
      req.session = session;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
