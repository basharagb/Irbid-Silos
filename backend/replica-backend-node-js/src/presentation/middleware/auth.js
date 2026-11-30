import jwt from 'jsonwebtoken';
import { env } from '../../infrastructure/config/env.js';
import { responseFormatter } from '../../infrastructure/utils/responseFormatter.js';

/** Requires "Authorization: Bearer <token from /login>" with one of the given roles. */
export const requireRole = (...roles) => (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json(responseFormatter.error('Login required', 401));
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    if (roles.length && !roles.includes(payload.role)) {
      return res.status(403).json(responseFormatter.error('Not allowed for this role', 403));
    }
    req.user = payload;
    next();
  } catch {
    res.status(401).json(responseFormatter.error('Session expired or invalid', 401));
  }
};
