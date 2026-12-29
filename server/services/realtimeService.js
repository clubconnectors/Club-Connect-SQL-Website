/**
 * Centralized Real-Time Event Dispatcher (SSE)
 * Replaces MongoDB Change Streams with deterministic post-commit event emissions.
 */

import { broadcast, broadcastToClub, broadcastToUser } from './sseService.js';

function sanitizePublicPost(rawPost) {
    const post = rawPost && typeof rawPost.toJSON === 'function' ? rawPost.toJSON() : { ...rawPost };
    delete post.reportUrl;
    delete post.reportSubmittedByName;
    delete post.reportSubmittedAt;
    delete post.reportFilename;
    delete post.budgetImage;
    delete post.budgetVerified;
    delete post.budgetVerifiedBy;
    delete post.budgetVerifiedAt;
    return post;
}

export function emitPostCreated(postInstance) {
    try {
        const post = postInstance && typeof postInstance.toJSON === 'function' ? postInstance.toJSON() : { ...postInstance };
        if (post.status === 'draft') {
            if (post.clubId) {
                broadcastToClub(String(post.clubId), 'post_created', post);
            }
        } else {
            const publicPost = sanitizePublicPost(post);
            broadcast('post_created', publicPost);
            if (post.clubId) {
                broadcastToClub(String(post.clubId), 'post_created', post);
            }
        }
    } catch (err) {
        console.error('[RealTime] emitPostCreated error:', err);
    }
}

export function emitPostUpdated(postInstance) {
    try {
        const post = postInstance && typeof postInstance.toJSON === 'function' ? postInstance.toJSON() : { ...postInstance };
        const publicPost = sanitizePublicPost(post);
        broadcast('post_updated', publicPost);
        if (post.clubId) {
            broadcastToClub(String(post.clubId), 'post_updated', post);
        }
    } catch (err) {
        console.error('[RealTime] emitPostUpdated error:', err);
    }
}

export function emitPostDeleted(postId, clubId = null) {
    try {
        broadcast('post_deleted', { id: String(postId) });
        if (clubId) {
            broadcastToClub(String(clubId), 'post_deleted', { id: String(postId) });
        }
    } catch (err) {
        console.error('[RealTime] emitPostDeleted error:', err);
    }
}

export function emitNotificationCreated(notifInstance) {
    try {
        const notif = notifInstance && typeof notifInstance.toJSON === 'function' ? notifInstance.toJSON() : { ...notifInstance };
        if (notif.userId) {
            broadcastToUser(String(notif.userId), 'notification_created', notif);
        } else {
            broadcast('notification_created', notif);
        }
    } catch (err) {
        console.error('[RealTime] emitNotificationCreated error:', err);
    }
}

export function emitNotificationUpdated(notifInstance) {
    try {
        const notif = notifInstance && typeof notifInstance.toJSON === 'function' ? notifInstance.toJSON() : { ...notifInstance };
        if (notif.userId) {
            broadcastToUser(String(notif.userId), 'notification_updated', notif);
        } else {
            broadcast('notification_updated', notif);
        }
    } catch (err) {
        console.error('[RealTime] emitNotificationUpdated error:', err);
    }
}

export function emitClubUpdated(clubInstance) {
    try {
        const club = clubInstance && typeof clubInstance.toJSON === 'function' ? clubInstance.toJSON() : { ...clubInstance };
        const clubId = club.id ? String(club.id) : null;
        if (clubId) {
            broadcastToClub(clubId, 'club_updated', club);
        }
        broadcast('club_updated', club);
    } catch (err) {
        console.error('[RealTime] emitClubUpdated error:', err);
    }
}

export function emitClubMembersUpdated(clubId) {
    try {
        broadcast('club_members_updated', { clubId: clubId ? String(clubId) : null });
    } catch (err) {
        console.error('[RealTime] emitClubMembersUpdated error:', err);
    }
}

export function emitCertificateReady({ rsvpId, eventId, certificateUrl, name, userId }) {
    try {
        if (userId) {
            broadcastToUser(String(userId), 'certificate_ready', {
                rsvpId: String(rsvpId),
                eventId: eventId ? String(eventId) : null,
                certificateUrl,
                name,
            });
        }
    } catch (err) {
        console.error('[RealTime] emitCertificateReady error:', err);
    }
}

export default {
    emitPostCreated,
    emitPostUpdated,
    emitPostDeleted,
    emitNotificationCreated,
    emitNotificationUpdated,
    emitClubUpdated,
    emitClubMembersUpdated,
    emitCertificateReady,
};
