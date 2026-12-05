import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler } from '../../src/http/middleware/error.ts';
import {
  AppError,
  NotFoundError,
  ValidationError,
  codeForStatus
} from '../../src/platform/errors.ts';
import { AppError as LegacyAppError } from '../../src/utils/errors.js';

function appThrowing(err: unknown) {
  const app = express();
  app.use(express.json());
  app.post('/x', () => {
    throw err;
  });
  app.use(errorHandler);
  return app;
}

describe('AppError', () => {
  it('derives the code from the status', () => {
    expect(new AppError('Contact not found', 404).toBody()).toEqual({
      error: 'Contact not found',
      code: 'not_found'
    });
    expect(codeForStatus(400)).toBe('bad_request');
    expect(codeForStatus(503)).toBe('internal');
    expect(codeForStatus(418)).toBe('bad_request');
  });

  it('carries field errors for forms', () => {
    expect(new ValidationError('Check the form', { email: 'Invalid email' }).toBody()).toEqual({
      error: 'Check the form',
      code: 'validation',
      fields: { email: 'Invalid email' }
    });
  });

  it('is the same class that v1 routes import from utils/errors.js', () => {
    expect(LegacyAppError).toBe(AppError);
  });
});

describe('errorHandler', () => {
  it('answers AppErrors with their status and the v1-compatible body', async () => {
    const res = await request(appThrowing(new NotFoundError('Gift not found'))).post('/x');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Gift not found', code: 'not_found' });
  });

  it('answers bad JSON with 400', async () => {
    const res = await request(appThrowing(new Error('unreachable')))
      .post('/x')
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid JSON', code: 'bad_request' });
  });

  it('keeps multer limit errors at 400', async () => {
    const res = await request(appThrowing({ code: 'LIMIT_FILE_SIZE' })).post('/x');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'File too large', code: 'too_large' });
  });

  it('hides the cause of anything else', async () => {
    const quiet = console.error;
    console.error = () => {};
    try {
      const res = await request(appThrowing(new Error('db password is hunter2'))).post('/x');
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: 'Internal server error', code: 'internal' });
    } finally {
      console.error = quiet;
    }
  });
});
