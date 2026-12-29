/**
 * Test application factory — creates a supertest-ready Express app.
 * vi.mock paths are resolved relative to the project root (where vitest.config.js is).
 * Routes and services are imported with paths relative to this file (tests/helpers/).
 */

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import hpp from 'hpp';

import authRoutes from '../../routes/auth.js';
import clubRoutes from '../../routes/clubs.js';
import postRoutes from '../../routes/posts.js';
import notificationRoutes from '../../routes/notifications.js';
import userRoutes from '../../routes/users.js';
import bulkImportRoutes from '../../routes/bulk-import.js';
import tasksRoutes from '../../routes/tasks.js';
import sseRoutes from '../../routes/sse.js';

export function createApp() {
    const app = express();
    app.set('trust proxy', 1);
    app.use(cors({ origin: true, credentials: true }));
    app.use(helmet({ contentSecurityPolicy: false }));
    app.use(hpp());
    app.use(express.json());

    app.use('/api/auth', authRoutes);
    app.use('/api/clubs', bulkImportRoutes);
    app.use('/api/clubs', clubRoutes);
    app.use('/api/posts', postRoutes);
    app.use('/api/notifications', notificationRoutes);
    app.use('/api/users', userRoutes);
    app.use('/api/tasks', tasksRoutes);
    app.use('/api/sse', sseRoutes);

    app.get('/', (req, res) => res.send('Club Connect API is running'));
    app.get('/health', (req, res) => res.status(200).json({ status: 'ok' }));
    app.get('/privacy', (req, res) => res.status(200).send('<html><body>Privacy Policy</body></html>'));
    app.get('/terms', (req, res) => res.status(200).send('<html><body>Terms of Service</body></html>'));

    return app;
}
