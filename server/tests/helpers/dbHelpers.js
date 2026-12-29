/**
 * DB setup/teardown helpers for integration tests.
 * All paths relative to tests/helpers/ — models are at ../../models/
 */

import { randomBytes } from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
    sequelize,
    User,
    UserRole,
    Club,
    ClubMember,
    Post,
    Otp,
    UserFcmToken,
    DeviceToken,
    Task,
    TaskAssignee,
    Notification,
    NotificationReadBy,
    EventRSVP,
    EventInterest,
} from '../../models/index.js';
import { Op } from 'sequelize';

export const TEST_PREFIX = `__test_${randomBytes(4).toString('hex')}__`;
export const TEST_EMAIL_DOMAIN = '@walchandsangli.ac.in';

export async function createTestUser({
    emailPrefix = 'user',
    password = 'TestPass123!',
    role = 'user',
    name = 'Test User',
} = {}) {
    const email = `${TEST_PREFIX}${emailPrefix}${TEST_EMAIL_DOMAIN}`;
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({ email, passwordHash, name, role });
    const token = signToken(user);
    return { user, token, password };
}

export async function createTestClub({ nameSuffix = 'club' } = {}) {
    const name = `${TEST_PREFIX}${nameSuffix}`;
    const slug = name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-');
    const club = await Club.create({
        name,
        slug,
        description: 'A test club',
        category: 'Technical',
        status: 'active',
    });
    return { club };
}

export function signToken(user) {
    return jwt.sign(
        { id: user.id, email: user.email, role: user.role },
        process.env.JWT_SECRET || 'test_jwt_secret_key_for_tests',
        { expiresIn: '1h' }
    );
}

export async function cleanupTestData() {
    try {
        const emailPattern = `${TEST_PREFIX}%${TEST_EMAIL_DOMAIN}`;
        const namePattern = `${TEST_PREFIX}%`;

        const testUsers = await User.findAll({
            where: { email: { [Op.like]: emailPattern } },
            attributes: ['id']
        });
        const testUserIds = testUsers.map(u => u.id);

        const testClubs = await Club.findAll({
            where: { name: { [Op.like]: namePattern } },
            attributes: ['id']
        });
        const testClubIds = testClubs.map(c => c.id);

        if (testUserIds.length > 0) {
            await NotificationReadBy.destroy({ where: { userId: testUserIds } });
            await Notification.destroy({ where: { userId: testUserIds } });
            await EventInterest.destroy({ where: { userId: testUserIds } });
            await EventRSVP.destroy({ where: { userId: testUserIds } });
            await UserFcmToken.destroy({ where: { userId: testUserIds } });
            await DeviceToken.destroy({ where: { userId: testUserIds } });
            await UserRole.destroy({ where: { userId: testUserIds } });
            await ClubMember.destroy({ where: { userId: testUserIds } });
            await Otp.destroy({ where: { email: { [Op.like]: emailPattern } } });
        }

        if (testClubIds.length > 0) {
            await Task.destroy({ where: { clubId: testClubIds } });
            await ClubMember.destroy({ where: { clubId: testClubIds } });
            await Post.destroy({ where: { clubId: testClubIds } });
            await Notification.destroy({ where: { clubId: testClubIds } });
        }

        if (testUserIds.length > 0) {
            await User.destroy({ where: { id: testUserIds } });
        }

        if (testClubIds.length > 0) {
            await Club.destroy({ where: { id: testClubIds } });
        }
    } catch (err) {
        console.error('[TestDB] Cleanup error:', err.message);
    }
}

export async function setupDatabase() {
    await sequelize.authenticate();
    if (!process.env.JWT_SECRET) {
        process.env.JWT_SECRET = 'test_jwt_secret_key_for_tests';
    }
}

export { sequelize };
