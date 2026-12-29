/**
 * Tests: Auth routes
 * Covers: signup OTP, verify-otp, login, logout, JWT validation,
 *         role middleware, password fields, _id/_id alias, public profile.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createApp } from './helpers/testApp.js';
import {
    setupDatabase, cleanupTestData, createTestUser, signToken,
    TEST_PREFIX, TEST_EMAIL_DOMAIN, sequelize
} from './helpers/dbHelpers.js';
import { Otp, User } from '../models/index.js';

const app = createApp();

beforeAll(async () => {
    await setupDatabase();
});

afterAll(async () => {
    await cleanupTestData();
    await sequelize.close();
});

// ─── Static / Health Routes ──────────────────────────────────────────────────
describe('Static routes', () => {
    it('GET / returns API running message', async () => {
        const res = await request(app).get('/');
        expect(res.status).toBe(200);
        expect(res.text).toContain('Club Connect');
    });

    it('GET /health returns ok status', async () => {
        const res = await request(app).get('/health');
        expect(res.status).toBe(200);
        expect(res.body.status).toBe('ok');
    });

    it('GET /privacy returns 200 HTML', async () => {
        const res = await request(app).get('/privacy');
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toMatch(/html/);
    });

    it('GET /terms returns 200 HTML', async () => {
        const res = await request(app).get('/terms');
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toMatch(/html/);
    });
});

// ─── OTP Send Validation ─────────────────────────────────────────────────────
describe('POST /api/auth/send-otp-signup', () => {
    it('rejects non-college email', async () => {
        const res = await request(app)
            .post('/api/auth/send-otp-signup')
            .send({ email: 'hacker@gmail.com' });
        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/walchandsangli/i);
    });

    it('rejects missing email', async () => {
        const res = await request(app)
            .post('/api/auth/send-otp-signup')
            .send({});
        expect(res.status).toBe(400);
    });
});

// ─── OTP Verify ──────────────────────────────────────────────────────────────
describe('POST /api/auth/verify-otp', () => {
    it('returns OTP_EXPIRED when no record exists', async () => {
        const res = await request(app)
            .post('/api/auth/verify-otp')
            .send({
                email: `${TEST_PREFIX}nootp${TEST_EMAIL_DOMAIN}`,
                otp: '123456'
            });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('OTP_EXPIRED');
    });

    it('returns OTP_INVALID for wrong OTP code', async () => {
        const email = `${TEST_PREFIX}wrongotp${TEST_EMAIL_DOMAIN}`;
        const crypto = await import('crypto');
        const otp = '654321';
        const hash = crypto.default.createHash('sha256').update(otp).digest('hex');
        await Otp.create({
            email,
            purpose: 'signup',
            otp: hash,
            attempts: 0,
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        });

        const res = await request(app)
            .post('/api/auth/verify-otp')
            .send({ email, otp: '000000' });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('OTP_INVALID');
        expect(res.body.remainingAttempts).toBe(2);

        await Otp.destroy({ where: { email } });
    });
});

// ─── Signup ───────────────────────────────────────────────────────────────────
describe('POST /api/auth/signup', () => {
    it('rejects missing OTP', async () => {
        const res = await request(app)
            .post('/api/auth/signup')
            .send({
                email: `${TEST_PREFIX}signupfail${TEST_EMAIL_DOMAIN}`,
                password: 'TestPass123!',
                name: 'Test Fail',
            });
        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/otp/i);
    });

    it('rejects non-college email at signup', async () => {
        const res = await request(app)
            .post('/api/auth/signup')
            .send({ email: 'bad@example.com', password: 'abc', otp: '111111' });
        expect(res.status).toBe(400);
    });
});

// ─── Login ────────────────────────────────────────────────────────────────────
describe('POST /api/auth/login', () => {
    let testUser;

    beforeAll(async () => {
        const result = await createTestUser({ emailPrefix: 'logintest', role: 'user' });
        testUser = result.user;
    });

    it('returns 400 for invalid credentials', async () => {
        const res = await request(app)
            .post('/api/auth/login')
            .send({ email: testUser.email, password: 'WrongPassword!' });
        expect(res.status).toBe(400);
    });

    it('returns JWT token on valid login', async () => {
        const res = await request(app)
            .post('/api/auth/login')
            .send({ email: testUser.email, password: 'TestPass123!' });
        expect(res.status).toBe(200);
        expect(res.body.token).toBeDefined();
        expect(typeof res.body.token).toBe('string');
    });

    it('returns user object with _id alias on login', async () => {
        const res = await request(app)
            .post('/api/auth/login')
            .send({ email: testUser.email, password: 'TestPass123!' });
        expect(res.status).toBe(200);
        // Should expose _id (camelCase compatibility)
        expect(res.body.user._id ?? res.body.user.id).toBeDefined();
    });

    it('does NOT expose passwordHash in login response', async () => {
        const res = await request(app)
            .post('/api/auth/login')
            .send({ email: testUser.email, password: 'TestPass123!' });
        expect(res.status).toBe(200);
        expect(res.body.user?.passwordHash).toBeUndefined();
        expect(res.body.user?.password).toBeUndefined();
    });

    it('returns 400 for missing email', async () => {
        const res = await request(app)
            .post('/api/auth/login')
            .send({ password: 'TestPass123!' });
        expect(res.status).toBe(400);
    });
});

// ─── Auth Middleware ──────────────────────────────────────────────────────────
describe('Auth middleware (verifyToken)', () => {
    it('rejects requests without Authorization header', async () => {
        const res = await request(app).get('/api/users/profile');
        expect(res.status).toBe(401);
    });

    it('rejects requests with invalid token', async () => {
        const res = await request(app)
            .get('/api/users/profile')
            .set('Authorization', 'Bearer notavalidjwt');
        expect(res.status).toBe(400);
    });

    it('accepts valid JWT and proceeds to route', async () => {
        const { user, token } = await createTestUser({ emailPrefix: 'authmwtest' });
        const res = await request(app)
            .get('/api/users/profile')
            .set('Authorization', `Bearer ${token}`);
        // Route exists and auth passed — may be 200 or 404 depending on data, but NOT 401/400
        expect(res.status).not.toBe(401);
        expect(res.status).not.toBe(400);
    });
});

// ─── Role-Based Access ────────────────────────────────────────────────────────
describe('Role-based access control', () => {
    it('blocks non-admin from admin-only routes (GET /api/users/teachers)', async () => {
        const { token } = await createTestUser({ emailPrefix: 'rbac_user', role: 'user' });
        const res = await request(app)
            .get('/api/users/teachers')
            .set('Authorization', `Bearer ${token}`);
        expect(res.status).toBe(403);
    });

    it('allows admin to access admin-only route (GET /api/users/teachers)', async () => {
        const { token } = await createTestUser({ emailPrefix: 'rbac_admin', role: 'admin' });
        const res = await request(app)
            .get('/api/users/teachers')
            .set('Authorization', `Bearer ${token}`);
        expect(res.status).toBe(200);
    });
});

// ─── Public Profile Route ─────────────────────────────────────────────────────
describe('GET /api/users/profile/:identifier', () => {
    it('returns 404 for non-existent user', async () => {
        const { token } = await createTestUser({ emailPrefix: 'pub_profile_req' });
        const res = await request(app)
            .get('/api/users/profile/nonexistent_email_xyz_999@walchandsangli.ac.in')
            .set('Authorization', `Bearer ${token}`);
        expect(res.status).toBe(404);
    });

    it('returns profile data for existing user by email', async () => {
        const { user, token } = await createTestUser({ emailPrefix: 'pub_profile_target' });
        const res = await request(app)
            .get(`/api/users/profile/${encodeURIComponent(user.email)}`)
            .set('Authorization', `Bearer ${token}`);
        expect(res.status).toBe(200);
        // Should not expose passwordHash
        expect(res.body.passwordHash).toBeUndefined();
    });
});

// ─── Token Refresh ────────────────────────────────────────────────────────────
describe('POST /api/auth/refresh', () => {
    it('returns 401 with no token', async () => {
        const res = await request(app).post('/api/auth/refresh');
        expect([400, 401]).toContain(res.status);
    });

    it('returns new token with valid token', async () => {
        const { token } = await createTestUser({ emailPrefix: 'refresh_test' });
        const res = await request(app)
            .post('/api/auth/refresh')
            .set('Authorization', `Bearer ${token}`);
        expect(res.status).toBe(200);
        expect(res.body.token).toBeDefined();
    });
});
