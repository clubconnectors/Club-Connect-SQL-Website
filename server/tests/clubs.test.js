/**
 * Tests: Clubs, memberships, officer operations
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from './helpers/testApp.js';
import {
    setupDatabase, cleanupTestData, createTestUser, createTestClub,
    TEST_PREFIX, TEST_EMAIL_DOMAIN, sequelize
} from './helpers/dbHelpers.js';
import { ClubMember } from '../models/index.js';

const app = createApp();

beforeAll(async () => { await setupDatabase(); });
afterAll(async () => {
    await cleanupTestData();
    await sequelize.close();
});

// ─── List Clubs ───────────────────────────────────────────────────────────────
describe('GET /api/clubs', () => {
    it('returns clubs list (public or authenticated)', async () => {
        const { token } = await createTestUser({ emailPrefix: 'clubs_list_req' });
        const res = await request(app)
            .get('/api/clubs')
            .set('Authorization', `Bearer ${token}`);
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
    });
});

// ─── Get Club By ID/Slug ──────────────────────────────────────────────────────
describe('GET /api/clubs/:identifier', () => {
    let testClub, adminToken;

    beforeAll(async () => {
        const admin = await createTestUser({ emailPrefix: 'club_admin', role: 'admin' });
        adminToken = admin.token;
        const result = await createTestClub({ nameSuffix: 'getclub' });
        testClub = result.club;
    });

    it('returns 404 for non-existent club', async () => {
        const res = await request(app)
            .get('/api/clubs/nonexistent-club-slug-xyz-999')
            .set('Authorization', `Bearer ${adminToken}`);
        expect(res.status).toBe(404);
    });

    it('returns club data by ID', async () => {
        const res = await request(app)
            .get(`/api/clubs/${testClub.id}`)
            .set('Authorization', `Bearer ${adminToken}`);
        expect(res.status).toBe(200);
        expect(res.body.name ?? res.body._id ?? res.body.id).toBeDefined();
    });

    it('club response includes _id or id for client compatibility', async () => {
        const res = await request(app)
            .get(`/api/clubs/${testClub.id}`)
            .set('Authorization', `Bearer ${adminToken}`);
        expect(res.status).toBe(200);
        const id = res.body._id ?? res.body.id;
        expect(id).toBeDefined();
        expect(String(id)).toBe(String(testClub.id));
    });
});

// ─── Club Membership ──────────────────────────────────────────────────────────
describe('Club membership operations', () => {
    let testClub, memberUser, memberToken, adminToken;

    beforeAll(async () => {
        const admin = await createTestUser({ emailPrefix: 'club_member_admin', role: 'admin' });
        adminToken = admin.token;
        const memberResult = await createTestUser({ emailPrefix: 'club_member_user', role: 'user' });
        memberUser = memberResult.user;
        memberToken = memberResult.token;
        const clubResult = await createTestClub({ nameSuffix: 'memberclub' });
        testClub = clubResult.club;
    });

    it('admin can add a member to a club', async () => {
        const res = await request(app)
            .post(`/api/clubs/${testClub.id}/members`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({
                name: memberUser.name,
                email: memberUser.email,
                role: 'Member',
                boardType: 'general',
                academicYear: '2024-25',
            });
        // Accept 200 or 201
        expect([200, 201]).toContain(res.status);
    });

    it('GET /api/clubs/:id/members returns array', async () => {
        const res = await request(app)
            .get(`/api/clubs/${testClub.id}/members`)
            .set('Authorization', `Bearer ${adminToken}`);
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
    });

    it('non-member user gets 403 on officer-only club ops', async () => {
        const res = await request(app)
            .delete(`/api/clubs/${testClub.id}/members/${memberUser.id}`)
            .set('Authorization', `Bearer ${memberToken}`);
        expect([403, 404]).toContain(res.status);
    });
});

// ─── Club CRUD (Admin) ────────────────────────────────────────────────────────
describe('Club CRUD (admin)', () => {
    let adminToken;

    beforeAll(async () => {
        const admin = await createTestUser({ emailPrefix: 'club_crud_admin', role: 'admin' });
        adminToken = admin.token;
    });

    it('non-admin cannot create a club', async () => {
        const { token } = await createTestUser({ emailPrefix: 'club_crud_user', role: 'user' });
        const res = await request(app)
            .post('/api/clubs')
            .set('Authorization', `Bearer ${token}`)
            .send({ name: `${TEST_PREFIX}club_created`, description: 'test' });
        expect([403, 401]).toContain(res.status);
    });

    it('admin can create a club', async () => {
        const res = await request(app)
            .post('/api/clubs')
            .set('Authorization', `Bearer ${adminToken}`)
            .send({
                name: `${TEST_PREFIX}admin_created_club`,
                description: 'Created by admin in test',
                category: 'Technical',
            });
        expect([200, 201]).toContain(res.status);
        if (res.status === 201 || res.status === 200) {
            expect(res.body._id ?? res.body.id).toBeDefined();
        }
    });
});
