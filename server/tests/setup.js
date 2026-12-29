/**
 * Vitest global setup file — mocks all external services.
 * Runs before any test file. All paths relative to server root.
 */

import { vi } from 'vitest';

// Email service
vi.mock('./services/emailService.js', () => ({
    sendOtpEmail: vi.fn().mockResolvedValue(true),
    sendPasswordResetEmail: vi.fn().mockResolvedValue(true),
    sendDeleteAccountOtpEmail: vi.fn().mockResolvedValue(true),
    sendClubInvitationEmail: vi.fn().mockResolvedValue(true),
    sendPasswordChangeEmail: vi.fn().mockResolvedValue(true),
    sendTeacherInvitationEmail: vi.fn().mockResolvedValue(true),
    sendTaskAssignmentEmail: vi.fn().mockResolvedValue(true),
}));

// Firebase Admin SDK
vi.mock('./config/firebase.js', () => ({
    default: {
        messaging: () => ({
            send: vi.fn().mockResolvedValue('mock-message-id'),
            sendEachForMulticast: vi.fn().mockResolvedValue({
                responses: [],
                failureCount: 0,
                successCount: 0,
            }),
        }),
    },
}));

// Push notification service
vi.mock('./services/pushService.js', () => ({
    sendPushToUsers: vi.fn().mockResolvedValue(null),
    sendPushToClubMembers: vi.fn().mockResolvedValue(null),
    sendPushGlobal: vi.fn().mockResolvedValue(null),
}));

// Cloudinary
vi.mock('./services/cloudinaryService.js', () => ({
    deleteAsset: vi.fn().mockResolvedValue(null),
    parseCloudinaryUrl: vi.fn().mockReturnValue({ publicId: 'mock-id', resourceType: 'image' }),
}));

// SSE service — prevent stream setup hanging tests
vi.mock('./services/sseService.js', () => ({
    broadcast: vi.fn(),
    broadcastToClub: vi.fn(),
    broadcastToUser: vi.fn(),
    sendHeartbeat: vi.fn(),
    addClient: vi.fn(),
    removeClient: vi.fn(),
    default: {
        broadcast: vi.fn(),
        broadcastToClub: vi.fn(),
        broadcastToUser: vi.fn(),
    },
}));

// Realtime event emitters
vi.mock('./services/realtimeService.js', () => ({
    emitPostCreated: vi.fn(),
    emitPostUpdated: vi.fn(),
    emitPostDeleted: vi.fn(),
    emitNotificationCreated: vi.fn(),
    emitNotificationUpdated: vi.fn(),
    emitClubUpdated: vi.fn(),
    emitClubMembersUpdated: vi.fn(),
    emitCertificateReady: vi.fn(),
    default: {
        emitPostCreated: vi.fn(),
        emitPostUpdated: vi.fn(),
        emitPostDeleted: vi.fn(),
        emitNotificationCreated: vi.fn(),
        emitNotificationUpdated: vi.fn(),
        emitClubUpdated: vi.fn(),
        emitClubMembersUpdated: vi.fn(),
        emitCertificateReady: vi.fn(),
    },
}));
