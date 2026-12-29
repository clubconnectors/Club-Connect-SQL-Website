import express from 'express';
import { Op } from 'sequelize';
import {
    Notification,
    NotificationReadBy,
    User,
    UserFcmToken,
    DeviceToken,
    Club,
    ClubMember
} from '../models/index.js';
import firebaseApp from '../config/firebase.js';
import { verifyToken, verifyTokenOptional } from '../middleware/auth.js';
import { sendPushToUsers, sendPushToClubMembers, sendPushGlobal } from '../services/pushService.js';
import { emitNotificationCreated, emitNotificationUpdated } from '../services/realtimeService.js';

const router = express.Router();

// ─── DIAGNOSTIC ENDPOINT: CHECK PUSH NOTIFICATION SETUP ─────────────────────
router.get('/debug-push', verifyTokenOptional, async (req, res) => {
    try {
        let userTokensCount = 0;
        if (req.user?.id) {
            const userIdNum = Number(req.user.id);
            if (!isNaN(userIdNum)) {
                userTokensCount = await UserFcmToken.count({ where: { userId: userIdNum } });
            }
        }

        const totalUserTokens = await UserFcmToken.count();
        const totalDeviceTokens = await DeviceToken.count();

        const usersWithTokens = await UserFcmToken.findAll({
            attributes: ['userId'],
            include: [{ model: User, as: 'user', attributes: ['email'] }],
            group: ['userId', 'user.id', 'user.email'],
        });

        res.json({
            firebaseAdminInitialized: !!firebaseApp,
            totalUsersWithFcmTokens: usersWithTokens.length,
            totalUserTokens,
            totalDeviceTokens,
            totalTokensInDatabase: totalUserTokens + totalDeviceTokens,
            usersRegistered: usersWithTokens.map(u => ({
                email: u.user?.email || `User #${u.userId}`,
                userId: u.userId,
            })),
            currentUserTokensCount: userTokensCount,
            status: !!firebaseApp ? 'ready' : 'missing_service_account',
            message: !!firebaseApp
                ? 'Firebase Admin is ready to dispatch notifications'
                : 'FIREBASE_SERVICE_ACCOUNT_JSON is not configured in backend environment variables',
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ─── TEST PUSH NOTIFICATION ─────────────────────────────────────────────────
router.post('/test-push', verifyTokenOptional, async (req, res) => {
    try {
        if (!firebaseApp) {
            return res.status(500).json({
                success: false,
                message: 'Firebase Admin is not initialized on the backend. Please check Render environment.',
            });
        }

        if (req.user?.id) {
            const userIdNum = Number(req.user.id);
            const userTokens = await UserFcmToken.findAll({
                where: { userId: userIdNum },
                attributes: ['token'],
                raw: true,
            });

            if (userTokens && userTokens.length > 0) {
                await sendPushToUsers([userIdNum], '🔔 Test Notification', 'Club Connect push notifications are working on your lock screen!', {
                    action: 'test_push',
                    timestamp: new Date().toISOString(),
                });
                return res.json({
                    success: true,
                    message: `Test notification dispatched to ${userTokens.length} device(s)!`,
                    tokenCount: userTokens.length,
                });
            }
        }

        // Fallback: Broadcast test notification to all active devices in DeviceToken & UserFcmToken
        const deviceDocs = await DeviceToken.findAll({ attributes: ['token'], raw: true });
        const userTokens = await UserFcmToken.findAll({ attributes: ['token'], raw: true });
        const allTokens = Array.from(new Set([
            ...deviceDocs.map(d => d.token),
            ...userTokens.map(u => u.token),
        ])).filter(Boolean);

        if (allTokens.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'No registered push devices found in database. Please click "Turn On" in the app on your phone.',
            });
        }

        await sendPushGlobal('🔔 Test Notification', 'Club Connect lock screen notifications are working!', {
            action: 'test_push',
            timestamp: new Date().toISOString(),
        });

        res.json({
            success: true,
            message: `Test notification dispatched to ${allTokens.length} registered device(s)!`,
            tokenCount: allTokens.length,
        });
    } catch (err) {
        console.error('Test push error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// ─── GET NOTIFICATIONS FOR USER OR GLOBAL ───────────────────────────────────
router.get('/', verifyTokenOptional, async (req, res) => {
    try {
        let whereClause = { userId: null };
        const currentUserIdNum = req.user?.id ? Number(req.user.id) : null;

        if (currentUserIdNum && !isNaN(currentUserIdNum)) {
            whereClause = {
                [Op.or]: [
                    { userId: null, clubId: null },
                    { userId: currentUserIdNum },
                    { clubId: { [Op.ne]: null } },
                ]
            };
        }

        const notifications = await Notification.findAll({
            where: whereClause,
            include: [{ model: NotificationReadBy, as: 'readRecords' }],
            order: [['createdAt', 'DESC']],
            limit: 50,
        });

        const result = notifications.map(doc => {
            const notifObj = doc.toJSON();
            if (currentUserIdNum) {
                const readList = notifObj.readBy || [];
                const isReadByMe = readList.includes(String(currentUserIdNum));
                const isPersonalRead = doc.userId === currentUserIdNum && doc.read === true;
                notifObj.read = isReadByMe || isPersonalRead;
            } else {
                notifObj.read = doc.read || false;
            }
            return notifObj;
        });

        res.json(result);
    } catch (error) {
        console.error('Error fetching notifications:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── CREATE NOTIFICATION ────────────────────────────────────────────────────
router.post('/', verifyToken, async (req, res) => {
    try {
        const { title, message: body, userId, clubId, type, relatedId } = req.body;

        const newNotification = await Notification.create({
            title,
            message: body,
            userId: userId ? Number(userId) : null,
            clubId: clubId ? Number(clubId) : null,
            type: type || 'info',
            relatedId: relatedId ? Number(relatedId) : null,
            read: false,
        });

        const notifObj = newNotification.toJSON();

        // Broadcast live SSE event immediately
        emitNotificationCreated(newNotification);

        // Trigger push notification asynchronously (fire-and-forget)
        const dataPayload = {
            action: 'new_notification',
            type: type || 'info',
            notificationId: String(newNotification.id),
        };
        if (newNotification.clubId) dataPayload.clubId = String(newNotification.clubId);
        if (newNotification.relatedId) dataPayload.relatedId = String(newNotification.relatedId);

        if (newNotification.userId) {
            sendPushToUsers([newNotification.userId], title, body, dataPayload).catch(err =>
                console.error('FCM async user error:', err)
            );
        } else if (newNotification.clubId) {
            sendPushToClubMembers(newNotification.clubId, title, body, dataPayload).catch(err =>
                console.error('FCM async club error:', err)
            );
        } else {
            sendPushGlobal(title, body, dataPayload).catch(err =>
                console.error('FCM async global error:', err)
            );
        }

        res.status(201).json(notifObj);
    } catch (error) {
        console.error('Create notification error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── MARK NOTIFICATION AS READ ──────────────────────────────────────────────
router.put('/:id/read', verifyToken, async (req, res) => {
    try {
        const notifIdNum = Number(req.params.id);
        const userIdNum = Number(req.user.id);

        if (isNaN(notifIdNum) || isNaN(userIdNum)) {
            return res.status(400).json({ message: 'Invalid Notification or User ID' });
        }

        const notif = await Notification.findByPk(notifIdNum);
        if (!notif) return res.status(404).json({ message: 'Notification not found' });

        await NotificationReadBy.findOrCreate({
            where: { notificationId: notifIdNum, userId: userIdNum }
        });

        if (notif.userId && notif.userId === userIdNum) {
            notif.read = true;
            await notif.save();
        }

        emitNotificationUpdated(notif);
        res.json({ success: true });
    } catch (error) {
        console.error('Error marking notification as read:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── DELETE NOTIFICATION ────────────────────────────────────────────────────
router.delete('/:id', verifyToken, async (req, res) => {
    try {
        const notifIdNum = Number(req.params.id);
        if (isNaN(notifIdNum)) {
            return res.status(404).json({ message: 'Notification not found' });
        }

        const notif = await Notification.findByPk(notifIdNum);
        if (!notif) return res.status(404).json({ message: 'Notification not found' });

        // 1. Super Admin can delete any notification
        if (req.user.role === 'admin' || (Array.isArray(req.user.roles) && req.user.roles.includes('admin'))) {
            await notif.destroy();
            return res.json({ success: true });
        }

        // 2. Teachers and Advisors CANNOT delete notifications
        const userRole = req.user.role?.toLowerCase();
        if (userRole === 'advisor' || userRole === 'teacher') {
            return res.status(403).json({ message: 'Teachers and Advisors are not permitted to delete notifications.' });
        }

        // 3. Main Board Officers of the notification's specific club ONLY
        if (notif.clubId) {
            const emailLower = (req.user.email || '').toLowerCase().trim();
            const club = await Club.findByPk(notif.clubId);

            let isMainBoardOfficer = false;

            if (club) {
                if (
                    club.presidentEmail?.toLowerCase() === emailLower ||
                    club.secretaryEmail?.toLowerCase() === emailLower ||
                    club.treasurerEmail?.toLowerCase() === emailLower
                ) {
                    isMainBoardOfficer = true;
                }
            }

            if (!isMainBoardOfficer) {
                const userIdNum = Number(req.user.id);
                const userMatch = [{ email: emailLower }];
                if (!isNaN(userIdNum) && userIdNum > 0) userMatch.push({ userId: userIdNum });

                const mainBoardMember = await ClubMember.findOne({
                    where: {
                        clubId: notif.clubId,
                        [Op.and]: [
                            { [Op.or]: userMatch },
                            {
                                [Op.or]: [
                                    { role: ['President', 'Secretary', 'Treasurer', 'president', 'secretary', 'treasurer'] },
                                    { permissionRole: ['president', 'secretary', 'treasurer'] },
                                    { boardType: 'main' }
                                ]
                            },
                            {
                                role: { [Op.notIn]: ['Advisor', 'advisor', 'Teacher', 'teacher'] }
                            }
                        ]
                    }
                });

                if (mainBoardMember) {
                    isMainBoardOfficer = true;
                }
            }

            if (isMainBoardOfficer) {
                await notif.destroy();
                return res.json({ success: true });
            }
        }

        return res.status(403).json({
            message: 'Access denied. Only Super Admin or Main Board Officers of this club can delete this notification.'
        });
    } catch (error) {
        console.error('Error deleting notification:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

export default router;
