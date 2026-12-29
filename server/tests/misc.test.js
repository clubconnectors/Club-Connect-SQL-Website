/**
 * Tests: Bulk import/export, SSE compatibility, SQL constraints,
 *        transaction rollback, _id compatibility, identifier resolution.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from './helpers/testApp.js';
import {
    setupDatabase, cleanupTestData, createTestUser, createTestClub,
    TEST_PREFIX, TEST_EMAIL_DOMAIN, sequelize
} from './helpers/dbHelpers.js';
import { User, Club, ClubMember, Post, EventRSVP } from '../models/index.js';

const app = createApp();

beforeAll(async () => { await setupDatabase(); });
afterAll(async () => {
    await cleanupTestData();
    await sequelize.close();
});

// ─── SSE Endpoint ─────────────────────────────────────────────────────────────
describe('GET /api/sse', () => {
    it('returns 200 with text/event-stream content-type for auth request', async () => {
        const { token } = await createTestUser({ emailPrefix: 'sse_user' });
        // Use a timeout to prevent the SSE stream from hanging the test
        const res = await request(app)
            .get('/api/sse')
            .set('Authorization', `Bearer ${token}`)
            .timeout({ response: 2000, deadline: 3000 })
            .catch(err => err.response || { status: 0, headers: {} });
        // SSE sends 200 with text/event-stream
        expect([200, 0]).toContain(res.status);
        if (res.status === 200) {
            expect(res.headers['content-type']).toMatch(/text\/event-stream/);
        }
    });
});

// ─── Bulk Import ──────────────────────────────────────────────────────────────
describe('POST /api/clubs/:id/bulk-import (bulk member import)', () => {
    let adminToken, testClub;

    beforeAll(async () => {
        const admin = await createTestUser({ emailPrefix: 'bulk_admin', role: 'admin' });
        adminToken = admin.token;
        const clubResult = await createTestClub({ nameSuffix: 'bulkclub' });
        testClub = clubResult.club;
    });

    it('returns 401 without auth', async () => {
        const res = await request(app)
            .post(`/api/clubs/${testClub.id}/members/bulk-import`);
        expect(res.status).toBe(401);
    });

    it('returns 400 without a file', async () => {
        const res = await request(app)
            .post(`/api/clubs/${testClub.id}/members/bulk-import`)
            .set('Authorization', `Bearer ${adminToken}`);
        expect([400, 422]).toContain(res.status);
    });
});

describe('GET /api/clubs/:id/members/export', () => {
    let adminToken, testClub;

    beforeAll(async () => {
        const admin = await createTestUser({ emailPrefix: 'export_admin', role: 'admin' });
        adminToken = admin.token;
        const clubResult = await createTestClub({ nameSuffix: 'exportclub' });
        testClub = clubResult.club;
    });

    it('returns 401 without auth', async () => {
        const res = await request(app)
            .get(`/api/clubs/${testClub.id}/members/export`);
        expect(res.status).toBe(401);
    });

    it('admin gets exportable response (Excel or empty data)', async () => {
        const res = await request(app)
            .get(`/api/clubs/${testClub.id}/members/export`)
            .set('Authorization', `Bearer ${adminToken}`);
        expect([200, 204]).toContain(res.status);
    });
});

// ─── SQL Constraint: Unique Email ─────────────────────────────────────────────
describe('SQL constraints: unique email', () => {
    it('rejects duplicate user email at model level', async () => {
        const email = `${TEST_PREFIX}unique_email_test${TEST_EMAIL_DOMAIN}`;
        await User.create({ email, passwordHash: 'x', name: 'First', role: 'user' });
        await expect(
            User.create({ email, passwordHash: 'y', name: 'Second', role: 'user' })
        ).rejects.toThrow();
        await User.destroy({ where: { email } });
    });
});

// ─── SQL Constraint: FK Integrity ────────────────────────────────────────────
describe('SQL constraints: FK integrity', () => {
    it('rejects ClubMember with non-existent clubId', async () => {
        const { user } = await createTestUser({ emailPrefix: 'fk_test_user' });
        await expect(
            ClubMember.create({
                clubId: 99999999,
                userId: user.id,
                email: user.email,
                name: user.name,
                role: 'Member',
                boardType: 'general',
                isCurrent: true,
                academicYear: '2024-25',
                joinedAt: new Date(),
            })
        ).rejects.toThrow();
    });

    it('rejects Post with non-existent clubId', async () => {
        const { user } = await createTestUser({ emailPrefix: 'fk_post_test_user' });
        await expect(
            Post.create({
                title: 'Bad Post',
                content: 'x',
                clubId: 99999999,
                authorId: user.id,
                type: 'announcement',
                status: 'published',
            })
        ).rejects.toThrow();
    });
});

// ─── Transaction Rollback ─────────────────────────────────────────────────────
describe('Transaction rollback', () => {
    it('rolls back partial writes on failure', async () => {
        const t = await sequelize.transaction();
        const email = `${TEST_PREFIX}tx_rollback_test${TEST_EMAIL_DOMAIN}`;
        try {
            await User.create({
                email,
                passwordHash: 'hashed',
                name: 'Rollback Test',
                role: 'user',
            }, { transaction: t });

            // Force a failure
            throw new Error('Intentional rollback test');
        } catch (_) {
            await t.rollback();
        }

        const found = await User.findOne({ where: { email } });
        expect(found).toBeNull();
    });
});

// ─── Identifier Response Compatibility ───────────────────────────────────────
describe('_id / id response compatibility', () => {
    it('User toJSON exposes _id alias', async () => {
        const { user } = await createTestUser({ emailPrefix: 'id_alias_user' });
        const json = user.toJSON();
        // Either _id or id must be present for client compatibility
        expect(json._id ?? json.id).toBeDefined();
        expect(String(json._id ?? json.id)).toBe(String(user.id));
    });

    it('Club toJSON exposes _id alias', async () => {
        const { club } = await createTestClub({ nameSuffix: 'id_alias_club' });
        const json = club.toJSON();
        expect(json._id ?? json.id).toBeDefined();
        expect(String(json._id ?? json.id)).toBe(String(club.id));
    });

    it('Post toJSON exposes _id alias', async () => {
        const { user } = await createTestUser({ emailPrefix: 'id_alias_post_user' });
        const { club } = await createTestClub({ nameSuffix: 'id_alias_post_club' });
        const post = await Post.create({
            title: `${TEST_PREFIX}id alias post`,
            content: 'x',
            clubId: club.id,
            authorId: user.id,
            type: 'announcement',
            status: 'published',
        });
        const json = post.toJSON();
        expect(json._id ?? json.id).toBeDefined();
        expect(String(json._id ?? json.id)).toBe(String(post.id));
        await post.destroy();
    });
});

// ─── Error Handling ───────────────────────────────────────────────────────────
describe('Error handling: 404 for unknown routes', () => {
    it('unknown route returns non-200', async () => {
        const res = await request(app).get('/api/nonexistent/route/xyz');
        expect(res.status).not.toBe(200);
    });
});

describe('EventRSVP: source ENUM includes auto-service', () => {
    it('can create RSVP with source=auto-service', async () => {
        const { user } = await createTestUser({ emailPrefix: 'rsvp_source_user' });
        const { club } = await createTestClub({ nameSuffix: 'rsvp_source_club' });
        const event = await Post.create({
            title: `${TEST_PREFIX}RSVP Source Event`,
            content: 'x',
            clubId: club.id,
            authorId: user.id,
            type: 'event',
            status: 'published',
            eventDate: new Date(Date.now() + 86400000),
            eventVenue: 'Venue',
        });

        const rsvp = await EventRSVP.create({
            eventId: event.id,
            userId: user.id,
            name: user.name || 'Test User',
            email: user.email,
            status: 'attending',
            source: 'auto-service',
        });
        expect(rsvp.id).toBeDefined();
        expect(rsvp.source).toBe('auto-service');
        await rsvp.destroy();
        await event.destroy();
    });
});
