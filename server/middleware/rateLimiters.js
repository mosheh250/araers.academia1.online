import rateLimit from 'express-rate-limit';
import { config } from '../config/env.js';

const make = (windowMinutes, limit, message) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: message },
    // Relaxed in automated tests except where explicitly exercised.
    skip: (req) => config.isTest && req.get('x-test-rate-limit') !== 'on',
  });

export const apiLimiter = make(15, 600, 'Too many requests. Please wait a few minutes and try again.');
export const loginLimiter = make(15, 10, 'Too many login attempts. Please wait 15 minutes and try again.');
export const reportLimiter = make(60, 15, 'Too many reports from this connection. If this is a real emergency, call the official emergency numbers.');
export const trackLimiter = make(15, 40, 'Too many tracking requests. Please wait and try again.');
export const feedbackLimiter = make(60, 20, 'Too many feedback submissions.');
