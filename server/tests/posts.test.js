/**
 * Tests: Posts, events, RSVPs, interests
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from './helpers/testApp.js';
import {
    setupDatabase, cleanupTestData, createTestUser, createTestClub,
    TEST_PREFIX, sequelize
} from './helpers/dbHelpers.js';
import { Post, Club, ClubMember } from '../models/index.js';

const app = createApp();

beforeAll(async () => { await setupDatabase(); });
afterAll(async () => {
    await cleanupTestData();
    await sequelize.close();
});

describe('GET /api/posts', () => {
    it('returns array of posts', async () => {
        const { token } = await createTestUser({ emailPrefix: 'posts_list_req' });
        const res = await request(app)
            .get('/api/posts')
            .set('Authorization', `Bearer ${token}`);
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
    });
});

describe('POST /api/posts (create post)', () => {
    let presidentToken, testClub, presidentUser;

    beforeAll(async () => {
        const adminResult = await createTestUser({ emailPrefix: 'post_admin', role: 'admin' });
        const clubResult = await createTestClub({ nameSuffix: 'postclub' });
        testClub = clubResult.club;

        const presidentResult = await createTestUser({ emailPrefix: 'post_pres', role: 'user' });
        presidentUser = presidentResult.user;
        presidentToken = presidentResult.token;

        // Make the user an officer of the club
        await ClubMember.create({
            clubId: testClub.id,
            userId: presidentUser.id,
            email: presidentUser.email,
            name: presidentUser.name,
            role: 'President',
            boardType: 'main',
            permissionRole: 'president',
            isCurrent: true,
            academicYear: '2024-25',
            joinedAt: new Date(),
        });
    });

    it('non-officer cannot create a post', async () => {
        const { token } = await createTestUser({ emailPrefix: 'post_nonmember', role: 'user' });
        const res = await request(app)
            .post('/api/posts')
            .set('Authorization', `Bearer ${token}`)
            .send({
                title: 'Unauthorized Post',
                content: 'Test',
                clubId: String(testClub.id),
                type: 'announcement',
            });
        expect([403, 401]).toContain(res.status);
    });

    it('unauthenticated user cannot create a post', async () => {
        const res = await request(app)
            .post('/api/posts')
            .send({ title: 'Anon Post', content: 'Test', type: 'announcement' });
        expect(res.status).toBe(401);
    });
});

describe('GET /api/posts/:id', () => {
    let testPost, testClub, adminToken;

    beforeAll(async () => {
        const adminResult = await createTestUser({ emailPrefix: 'post_get_admin', role: 'admin' });
        adminToken = adminResult.token;
        const clubResult = await createTestClub({ nameSuffix: 'postgetclub' });
        testClub = clubResult.club;

        testPost = await Post.create({
            title: `${TEST_PREFIX}Test Post`,
            content: 'Test content',
            clubId: testClub.id,
            authorId: adminResult.user.id,
            type: 'announcement',
            status: 'published',
        });
    });

    it('returns 404 for non-existent post', async () => {
        const res = await request(app)
            .get('/api/posts/99999999')
            .set('Authorization', `Bearer ${adminToken}`);
        expect(res.status).toBe(404);
    });

    it('returns post with _id for client compatibility', async () => {
        const res = await request(app)
            .get(`/api/posts/${testPost.id}`)
            .set('Authorization', `Bearer ${adminToken}`);
        expect(res.status).toBe(200);
        const id = res.body._id ?? res.body.id;
        expect(String(id)).toBe(String(testPost.id));
    });
});

describe('Event RSVP', () => {
    let testEvent, testClub, userToken, adminToken;

    beforeAll(async () => {
        const adminResult = await createTestUser({ emailPrefix: 'rsvp_admin', role: 'admin' });
        adminToken = adminResult.token;
        const userResult = await createTestUser({ emailPrefix: 'rsvp_user', role: 'user' });
        userToken = userResult.token;

        const clubResult = await createTestClub({ nameSuffix: 'rsvpclub' });
        testClub = clubResult.club;

        testEvent = await Post.create({
            title: `${TEST_PREFIX}Test Event`,
            content: 'Event content',
            clubId: testClub.id,
            authorId: adminResult.user.id,
            type: 'event',
            status: 'published',
            eventDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            eventVenue: 'Test Venue',
        });
    });

    it('authenticated user can RSVP to an event', async () => {
        const res = await request(app)
            .post(`/api/posts/${testEvent.id}/rsvp`)
            .set('Authorization', `Bearer ${userToken}`)
            .send({ name: 'Test User', email: 'test_user_rsvp@walchandsangli.ac.in', status: 'attending' });
        expect([200, 201]).toContain(res.status);
    });

    it('returns error when RSVP name/email is missing', async () => {
        const res = await request(app)
            .post(`/api/posts/${testEvent.id}/rsvp`)
            .send({ status: 'attending' });
        expect([400, 500]).toContain(res.status);
    });

    it('GET RSVPs for event returns array', async () => {
        const res = await request(app)
            .get(`/api/posts/${testEvent.id}/rsvps`)
            .set('Authorization', `Bearer ${adminToken}`);
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
    });
});
