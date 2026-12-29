import { getMessaging } from 'firebase-admin/messaging';
import { Op } from 'sequelize';
import firebaseApp from '../config/firebase.js';
import { User, UserFcmToken, DeviceToken, Club, ClubMember, UserLikedClub } from '../models/index.js';

/**
 * Send push notification to a list of user IDs
 * @param {Array<string|number>} userIds 
 * @param {string} title 
 * @param {string} body 
 * @param {Object} dataPayload 
 */
export async function sendPushToUsers(userIds, title, body, dataPayload = {}) {
    try {
        if (!userIds || userIds.length === 0) return;
        const normalizedUserIds = userIds
            .map(id => Number(id))
            .filter(id => !isNaN(id) && id > 0);

        if (normalizedUserIds.length === 0) return;

        // Find tokens from user_fcm_tokens
        const userTokens = await UserFcmToken.findAll({
            where: { userId: normalizedUserIds },
            attributes: ['token'],
            raw: true,
        });

        // Find tokens from device_tokens
        const deviceTokens = await DeviceToken.findAll({
            where: { userId: normalizedUserIds },
            attributes: ['token'],
            raw: true,
        });

        const allTokens = Array.from(new Set([
            ...userTokens.map(u => u.token),
            ...deviceTokens.map(d => d.token)
        ])).filter(Boolean);

        if (allTokens.length === 0) return;

        await sendMulticast(allTokens, title, body, dataPayload);
    } catch (err) {
        console.error("Error in sendPushToUsers:", err);
    }
}

/**
 * Send push notification to all members, followers, or interested users of a specific club
 * @param {string|number} clubId 
 * @param {string} title 
 * @param {string} body 
 * @param {Object} dataPayload 
 */
export async function sendPushToClubMembers(clubId, title, body, dataPayload = {}) {
    try {
        let targetClub = null;
        const numericId = Number(clubId);
        const orConditions = [{ slug: String(clubId) }, { name: String(clubId) }];
        if (!isNaN(numericId) && numericId > 0) {
            orConditions.unshift({ id: numericId });
        }

        targetClub = await Club.findOne({
            where: { [Op.or]: orConditions },
            attributes: ['id', 'slug', 'name'],
            raw: true,
        });

        const resolvedClubId = targetClub ? targetClub.id : (!isNaN(numericId) && numericId > 0 ? numericId : null);
        if (!resolvedClubId) {
            console.warn("[Push] Club not found for notification:", clubId);
            return;
        }

        const memberships = await ClubMember.findAll({
            where: { clubId: resolvedClubId },
            attributes: ['userId', 'email'],
            raw: true,
        });

        const userIdsSet = new Set(
            memberships.map(m => (m.userId ? Number(m.userId) : null)).filter(id => id != null && !isNaN(id) && id > 0)
        );

        // Find users by email as fallback
        const memberEmails = memberships.map(m => m.email).filter(Boolean);
        if (memberEmails.length > 0) {
            const usersByEmail = await User.findAll({
                where: { email: memberEmails },
                attributes: ['id'],
                raw: true,
            });
            usersByEmail.forEach(u => userIdsSet.add(Number(u.id)));
        }

        // Find users who have this club set as their primary clubId or in likedClubs
        const affiliatedUsers = await User.findAll({
            where: { clubId: resolvedClubId },
            attributes: ['id'],
            raw: true,
        });
        affiliatedUsers.forEach(u => userIdsSet.add(Number(u.id)));

        const likedRecords = await UserLikedClub.findAll({
            where: { clubId: resolvedClubId },
            attributes: ['userId'],
            raw: true,
        });
        likedRecords.forEach(l => userIdsSet.add(Number(l.userId)));

        // Include author/creator so testing notifications show on creator's device
        if (dataPayload?.authorId) {
            const authorNum = Number(dataPayload.authorId);
            if (!isNaN(authorNum) && authorNum > 0) {
                userIdsSet.add(authorNum);
            }
        }

        const userIds = Array.from(userIdsSet);

        // If it's an announcement or general notification with no recipients, broadcast to all campus devices
        if (dataPayload?.type === 'announcement' || dataPayload?.type === 'general' || userIds.length === 0) {
            await sendPushGlobal(title, body, dataPayload);
            return;
        }

        await sendPushToUsers(userIds, title, body, dataPayload);
    } catch (err) {
        console.error("Error in sendPushToClubMembers:", err);
    }
}

/**
 * Send push notification globally to all registered devices
 * @param {string} title 
 * @param {string} body 
 * @param {Object} dataPayload 
 */
export async function sendPushGlobal(title, body, dataPayload = {}) {
    try {
        const userTokens = await UserFcmToken.findAll({
            attributes: ['token'],
            raw: true,
        });

        const deviceDocs = await DeviceToken.findAll({
            attributes: ['token'],
            raw: true,
        });

        const tokens = Array.from(new Set([
            ...userTokens.map(u => u.token),
            ...deviceDocs.map(d => d.token)
        ])).filter(Boolean);

        if (tokens.length === 0) return;

        await sendMulticast(tokens, title, body, dataPayload);
    } catch (err) {
        console.error("Error in sendPushGlobal:", err);
    }
}

/**
 * Send multicast notification helper with APNs / WebPush high-urgency support
 * @param {Array<string>} tokens 
 * @param {string} title 
 * @param {string} body 
 * @param {Object} dataPayload 
 */
async function sendMulticast(tokens, title, body, dataPayload) {
    if (!firebaseApp) {
        console.warn("⚠️ FCM Multicast skipped: Firebase Admin SDK is not initialized.");
        return;
    }

    if (!tokens || tokens.length === 0) return;

    // Stringify payload values to meet Firebase Admin SDK requirements (all values must be strings)
    const sanitizedData = {};
    for (const [key, val] of Object.entries(dataPayload)) {
        if (val !== undefined && val !== null) {
            sanitizedData[key] = val.toString();
        }
    }

    const notifTitle = title || 'Club Connect';
    const notifBody = body || 'New update available';

    const message = {
        data: sanitizedData,
        tokens: tokens,
        notification: {
            title: notifTitle,
            body: notifBody,
        },
        webpush: {
            headers: {
                Urgency: 'high',
            },
            notification: {
                title: notifTitle,
                body: notifBody,
                icon: '/wce-logo.png',
                badge: '/wce-logo.png',
            },
            fcmOptions: {
                link: sanitizedData.url || '/',
            },
        },
    };

    try {
        const response = await getMessaging().sendEachForMulticast(message);
        console.log(`FCM Multicast: ${response.successCount} sent successfully, ${response.failureCount} failed.`);

        // Clean up invalid/inactive tokens (uninstalled apps, revoked permissions)
        if (response.failureCount > 0) {
            const tokensToRemove = [];
            response.responses.forEach((resp, idx) => {
                if (!resp.success) {
                    const code = resp.error?.code;
                    if (
                        code === 'messaging/invalid-registration-token' ||
                        code === 'messaging/registration-token-not-registered'
                    ) {
                        tokensToRemove.push(tokens[idx]);
                    }
                }
            });

            if (tokensToRemove.length > 0) {
                await Promise.all([
                    UserFcmToken.destroy({ where: { token: tokensToRemove } }),
                    DeviceToken.destroy({ where: { token: tokensToRemove } })
                ]);
                console.log(`Cleaned up ${tokensToRemove.length} inactive FCM tokens from MySQL DB.`);
            }
        }
    } catch (error) {
        console.error("Error running FCM multicast:", error);
    }
}
