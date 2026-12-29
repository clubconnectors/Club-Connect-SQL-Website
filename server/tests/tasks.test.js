/**
 * Tests: Tasks, assignees, deadlines
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from './helpers/testApp.js';
import {
    setupDatabase, cleanupTestData, createTestUser, createTestClub,
    TEST_PREFIX, sequelize
} from './helpers/dbHelpers.js';
import { ClubMember, Task } from '../models/index.js';

const app = createApp();

beforeAll(async () => { await setupDatabase(); });
afterAll(async () => {
    await cleanupTestData();
    await sequelize.close();
});

describe('GET /api/tasks', () => {
    let testClub, officerToken;

    beforeAll(async () => {
        const officerResult = await createTestUser({ emailPrefix: 'task_officer', role: 'user' });
        officerToken = officerResult.token;
        const clubResult = await createTestClub({ nameSuffix: 'taskclub' });
        testClub = clubResult.club;

        await ClubMember.create({
            clubId: testClub.id,
            userId: officerResult.user.id,
            email: officerResult.user.email,
            name: officerResult.user.name,
            role: 'Secretary',
            boardType: 'main',
            permissionRole: 'secretary',
            isCurrent: true,
            academicYear: '2024-25',
            joinedAt: new Date(),
        });
    });

    it('rejects request without clubId param', async () => {
        const res = await request(app)
            .get('/api/tasks')
            .set('Authorization', `Bearer ${officerToken}`);
        expect(res.status).toBe(400);
    });

    it('returns tasks array for valid clubId', async () => {
        const res = await request(app)
            .get(`/api/tasks?clubId=${testClub.id}`)
            .set('Authorization', `Bearer ${officerToken}`);
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
    });

    it('unauthenticated request returns 401', async () => {
        const res = await request(app)
            .get(`/api/tasks?clubId=${testClub.id}`);
        expect(res.status).toBe(401);
    });
});

describe('POST /api/tasks (create task)', () => {
    let testClub, officerToken, officerUser;

    beforeAll(async () => {
        const officerResult = await createTestUser({ emailPrefix: 'task_create_officer', role: 'user' });
        officerToken = officerResult.token;
        officerUser = officerResult.user;
        const clubResult = await createTestClub({ nameSuffix: 'taskcreateclub' });
        testClub = clubResult.club;

        await ClubMember.create({
            clubId: testClub.id,
            userId: officerUser.id,
            email: officerUser.email,
            name: officerUser.name,
            role: 'President',
            boardType: 'main',
            permissionRole: 'president',
            isCurrent: true,
            academicYear: '2024-25',
            joinedAt: new Date(),
        });
    });

    it('non-officer cannot create a task', async () => {
        const { token } = await createTestUser({ emailPrefix: 'task_nonofficer', role: 'user' });
        const res = await request(app)
            .post('/api/tasks')
            .set('Authorization', `Bearer ${token}`)
            .send({ title: 'Bad Task', clubId: String(testClub.id) });
        expect([403, 401]).toContain(res.status);
    });
});

describe('Task SQL constraint: deadline validation', () => {
    let testClub, adminToken, adminUser;

    beforeAll(async () => {
        const result = await createTestUser({ emailPrefix: 'task_constraint_admin', role: 'admin' });
        adminToken = result.token;
        adminUser = result.user;
        const clubResult = await createTestClub({ nameSuffix: 'taskconstraintclub' });
        testClub = clubResult.club;
    });

    it('Task.create works with valid deadline', async () => {
        const task = await Task.create({
            title: `${TEST_PREFIX}Valid Task`,
            clubId: testClub.id,
            createdBy: adminUser.id,
            deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            priority: 'medium',
            status: 'pending',
        });
        expect(task.id).toBeDefined();
        await task.destroy();
    });
});

describe('Task Status Lifecycle and Compatibility (pending, in-progress, completed)', () => {
    let testClub, officerToken, officerUser;

    beforeAll(async () => {
        const officerResult = await createTestUser({ emailPrefix: 'task_status_officer', role: 'user' });
        officerToken = officerResult.token;
        officerUser = officerResult.user;
        const clubResult = await createTestClub({ nameSuffix: 'statusclub' });
        testClub = clubResult.club;

        await ClubMember.create({
            clubId: testClub.id,
            userId: officerUser.id,
            email: officerUser.email,
            name: officerUser.name,
            role: 'President',
            boardType: 'main',
            permissionRole: 'president',
            isCurrent: true,
            academicYear: '2024-25',
            joinedAt: new Date(),
        });
    });

    it('creates task with default status pending', async () => {
        const res = await request(app)
            .post('/api/tasks')
            .set('Authorization', `Bearer ${officerToken}`)
            .send({
                title: `${TEST_PREFIX}Default Status Task`,
                clubId: testClub.id,
            });
        expect([200, 201]).toContain(res.status);
        expect(res.body.status).toBe('pending');
    });

    it('creates task with explicit valid status in-progress', async () => {
        const res = await request(app)
            .post('/api/tasks')
            .set('Authorization', `Bearer ${officerToken}`)
            .send({
                title: `${TEST_PREFIX}In Progress Task`,
                clubId: testClub.id,
                status: 'in-progress',
            });
        expect([200, 201]).toContain(res.status);
        expect(res.body.status).toBe('in-progress');
    });

    it('safely normalizes unsupported creation status (e.g. todo) to pending default', async () => {
        const res = await request(app)
            .post('/api/tasks')
            .set('Authorization', `Bearer ${officerToken}`)
            .send({
                title: `${TEST_PREFIX}Todo Status Task`,
                clubId: testClub.id,
                status: 'todo',
            });
        expect([200, 201]).toContain(res.status);
        expect(res.body.status).toBe('pending');
    });

    it('supports updating status across pending -> in-progress -> completed', async () => {
        const createRes = await request(app)
            .post('/api/tasks')
            .set('Authorization', `Bearer ${officerToken}`)
            .send({
                title: `${TEST_PREFIX}Lifecycle Task`,
                clubId: testClub.id,
            });
        const taskId = createRes.body.id;
        expect(createRes.body.status).toBe('pending');

        // Transition to in-progress
        const step1 = await request(app)
            .put(`/api/tasks/${taskId}`)
            .set('Authorization', `Bearer ${officerToken}`)
            .send({ status: 'in-progress' });
        expect(step1.status).toBe(200);
        expect(step1.body.status).toBe('in-progress');

        // Transition to completed
        const step2 = await request(app)
            .put(`/api/tasks/${taskId}`)
            .set('Authorization', `Bearer ${officerToken}`)
            .send({ status: 'completed' });
        expect(step2.status).toBe(200);
        expect(step2.body.status).toBe('completed');

        // Transition back to pending
        const step3 = await request(app)
            .put(`/api/tasks/${taskId}`)
            .set('Authorization', `Bearer ${officerToken}`)
            .send({ status: 'pending' });
        expect(step3.status).toBe(200);
        expect(step3.body.status).toBe('pending');
    });

    it('rejects update with invalid status and returns 400 with supported values', async () => {
        const createRes = await request(app)
            .post('/api/tasks')
            .set('Authorization', `Bearer ${officerToken}`)
            .send({
                title: `${TEST_PREFIX}Reject Task`,
                clubId: testClub.id,
            });
        const taskId = createRes.body.id;

        const res = await request(app)
            .put(`/api/tasks/${taskId}`)
            .set('Authorization', `Bearer ${officerToken}`)
            .send({ status: 'invalid_status_xyz' });
        expect(res.status).toBe(400);
        expect(res.body.message).toContain('Invalid task status');
        expect(res.body.message).toContain('pending');
    });
});

