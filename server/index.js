import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import hpp from 'hpp';
import compression from 'compression';

import './config/firebase.js';
import sequelize from './db/connection.js';

import authRoutes from './routes/auth.js';
import clubRoutes from './routes/clubs.js';
import postRoutes from './routes/posts.js';
import notificationRoutes from './routes/notifications.js';
import userRoutes from './routes/users.js';
import bulkImportRoutes from './routes/bulk-import.js';
import tasksRoutes from './routes/tasks.js';
import sseRoutes from './routes/sse.js';

import { sendHeartbeat } from './services/sseService.js';

const app = express();
app.set('trust proxy', 1);
const PORT = (process.env.PORT && process.env.PORT != 5000) ? process.env.PORT : 5001;

// Gzip / Brotli response compression to minimize network egress
app.use(compression({
    filter: (req, res) => {
        // Skip compressing SSE streams so chunks are pushed immediately without buffering
        if (req.path === '/api/sse' || req.headers['x-no-compression']) {
            return false;
        }
        return compression.filter(req, res);
    }
}));

// Middleware
const allowedOrigins = [
    ...(process.env.FRONTEND_URL ? process.env.FRONTEND_URL.split(',').map(u => u.trim().replace(/\/$/, '')) : []),
    'http://localhost:5173',
    'http://localhost:3000'
].filter(Boolean);

app.use(cors({
    origin: (origin, callback) => {
        if (!origin) return callback(null, true);

        const isAllowed =
            allowedOrigins.includes(origin) ||
            origin.endsWith('.vercel.app') ||
            origin.includes('wceclubconnect.com') ||
            origin.includes('localhost');

        if (isAllowed) {
            callback(null, true);
        } else {
            callback(null, false);
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'RateLimit-Remaining', 'RateLimit-Reset', 'Retry-After'],
    exposedHeaders: ['RateLimit-Remaining', 'RateLimit-Reset', 'Retry-After']
}));
app.use(helmet());
app.use(hpp());

// Rate limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 500,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: 'Too many requests from this IP, please try again after 15 minutes',
    skipSuccessfulRequests: false,
});
app.use('/api', limiter);
app.use(express.json());

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/clubs', bulkImportRoutes);
app.use('/api/clubs', clubRoutes);
app.use('/api/posts', postRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/users', userRoutes);
app.use('/api/tasks', tasksRoutes);
app.use('/api/sse', sseRoutes);

// Basic health routes
app.get('/', (req, res) => {
    res.send('Club Connect API is running');
});
app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok', uptime: process.uptime() });
});

// Privacy Policy (Required for Google Play Store)
app.get('/privacy', (req, res) => {
    res.send(`
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Privacy Policy - Club Connect</title>
            <style>
                body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; max-width: 800px; margin: 0 auto; padding: 20px; color: #333; }
                h1, h2, h3 { color: #2c3e50; }
                a { color: #3498db; }
                hr { border: 0; border-top: 1px solid #eee; margin: 30px 0; }
            </style>
        </head>
        <body>
            <h1>Privacy Policy for Club Connect</h1>
            <p><strong>Effective Date:</strong> September 13, 2026<br>
            <strong>Governing Institution:</strong> Walchand College of Engineering (WCE), Sangli</p>
            
            <p>This Privacy Policy ("Policy") governs the collection, use, maintenance, and disclosure of information collected from users ("Users") of the Club Connect application ("App"). This Policy applies to the App and all services offered by Walchand College of Engineering through this platform.</p>
            
            <p>By accessing or using the App, you explicitly consent to the data practices described in this Policy. If you do not agree with this Policy, you are strictly prohibited from using the App.</p>
            
            <hr>

            <h3>1. Role-Based Information Collection & Responsibilities</h3>
            <p>The App operates on a role-based architecture. The data collected and the privacy responsibilities depend strictly on the assigned role:</p>
            
            <p><strong>A. General Users (Students/Faculty)</strong></p>
            <ul>
                <li><strong>Data Collected:</strong> Official college email address, Full Name, PRN/Roll Number, usage metrics, and user-uploaded media (e.g., profile pictures).</li>
                <li><strong>Responsibility:</strong> General Users are responsible for ensuring the accuracy of their personal data and maintaining the confidentiality of their authentication credentials. Users must not share credentials with any third party.</li>
            </ul>
            
            <p><strong>B. Club Representatives (Core Committee / Board Members)</strong></p>
            <ul>
                <li><strong>Data Collected:</strong> All General User data, plus administrative activity logs, event creation metadata, and communications sent on behalf of a club.</li>
                <li><strong>Responsibility:</strong> Club Representatives are granted access to manage club data. They are strictly prohibited from exporting, scraping, or utilizing User data (such as event attendee lists) for any purpose outside official club operations. Misuse of User data constitutes a severe violation of college policy.</li>
            </ul>
            
            <p><strong>C. System Administrators (College Authority / IT)</strong></p>
            <ul>
                <li><strong>Data Collected:</strong> Comprehensive system logs, administrative override logs, and global user data.</li>
                <li><strong>Responsibility:</strong> System Administrators are bound by strict confidentiality agreements. Data access is restricted to maintenance, security auditing, and official college investigations.</li>
            </ul>
            
            <hr>

            <h3>2. Strict Use of Collected Information</h3>
            <p>Walchand College of Engineering collects and utilizes User personal information for the following purposes:</p>
            <ul>
                <li><strong>Identity Verification:</strong> To ensure only authorized WCE students and faculty access the platform.</li>
                <li><strong>Operational Necessity:</strong> To facilitate club registrations, event ticketing, announcements, and notifications.</li>
                <li><strong>Security & Compliance:</strong> To monitor for fraudulent activity, unauthorized access, or violations of the WCE Code of Conduct.</li>
                <li><strong>No Commercial Exploitation:</strong> Under no circumstances will personal data be sold, rented, or leased to third-party marketers, advertisers, or external organizations.</li>
            </ul>
            
            <hr>

            <h3>3. Cookies, Local Storage, and Session Tracking</h3>
            <p>While native mobile applications do not use traditional browser cookies, the App utilizes device-level local storage (Android SharedPreferences, iOS UserDefaults/Keychains) to securely store session tokens, authentication states, and user preferences.</p>
            <ul>
                <li><strong>Strictly Necessary Storage:</strong> Local storage is strictly necessary for the App to function, keeping you securely logged in between app sessions.</li>
                <li><strong>No Third-Party Tracking:</strong> We do not track your activity across other apps or websites. Clearing the App's data from device settings logs you out and permanently removes local session data.</li>
            </ul>
            
            <hr>

            <h3>4. Third-Party Data Processors & Infrastructure</h3>
            <p>The App relies on authorized third-party infrastructure providers to deliver its services. We do not sell data to these providers, but they may process technical metadata (IP addresses, device identifiers, crash logs):</p>
            <ul>
                <li><strong>Google LLC (Firebase & Google Identity):</strong> Used for authentication, database hosting, push notifications, and crash analytics. <a href="https://policies.google.com/privacy" target="_blank">Google Privacy Policy</a></li>
                <li><strong>Cloudinary:</strong> Used for the secure storage, optimization, and delivery of user-uploaded media (profile pictures, club banners). <a href="https://cloudinary.com/privacy" target="_blank">Cloudinary Privacy Policy</a></li>
                <li><strong>Render:</strong> Used for secure hosting and execution of our backend API services. <a href="https://render.com/privacy" target="_blank">Render Privacy Policy</a></li>
            </ul>
            
            <hr>

            <h3>5. User Obligations Regarding Uploaded Media</h3>
            <p>Users may upload images, club banners, and profile pictures. By uploading media, the User warrants that:</p>
            <ul>
                <li>They possess the copyright or express permission to distribute the media.</li>
                <li>The media does not contain defamatory, explicit, illegal, or harassing content.</li>
                <li>The media does not violate the privacy rights of any third party.</li>
            </ul>
            <p>WCE reserves the right to delete any media and suspend offending accounts without prior notice if these standards are breached.</p>
            
            <hr>

            <h3 id="delete-account">7. Account Deletion & Data Retention Rights (Mandatory Store Compliance)</h3>
            <p>Users have full rights regarding their personal data and account status:</p>
            <ul>
                <li><strong>Account Deletion Request:</strong> Users can request the permanent deletion of their account and associated data at any time by sending an email from their registered college email address to <a href="mailto:club.connectors@gmail.com">club.connectors@gmail.com</a> with the subject line <code>"Account Deletion Request - Club Connect"</code>.</li>
                <li><strong>Data Purge Timeline:</strong> Upon receiving a verified deletion request, all personal data (including profile information, authentication records, and membership entries) will be permanently purged from active production databases within <strong>30 days</strong>.</li>
                <li><strong>Retention Period:</strong> We retain User personal data only for the duration of the student's active affiliation with WCE, or as required for institutional auditing and academic compliance.</li>
            </ul>
            
            <hr>

            <h3>8. Children's Privacy</h3>
            <p>Club Connect is intended exclusively for college students, faculty, and authorized campus affiliates. The App does not knowingly collect or solicit personal information from children under the age of 13. If we discover that a child under 13 has provided personal information, we will immediately delete it from our servers.</p>
            
            <hr>

            <h3>9. Changes to This Privacy Policy</h3>
            <p>Walchand College of Engineering reserves the right to update this Privacy Policy as new features are introduced. Users will be notified of material changes through an in-app notice or announcement.</p>
            
            <hr>

            <h3>10. Device Permissions</h3>
            <p>The App requests specific device permissions to provide core functionality. You may grant or revoke these permissions at any time via your device settings:</p>
            <ul>
                <li><strong>Camera & Photo Library:</strong> We request access to your camera and photo library solely to allow you to upload profile pictures and club banners. We do not scan, access, or upload any images in the background without your explicit action.</li>
                <li><strong>Push Notifications:</strong> We request permission to send push notifications for club events, announcements, and important updates. You can opt out of these at any time.</li>
            </ul>
            
            <hr>

            <h3>11. Contact Information</h3>
            <p>For privacy inquiries, data deletion requests, or reports of policy violations, contact:</p>
            <ul>
                <li><strong>Project Team / Administrator:</strong> Club Connect Technical Team</li>
                <li><strong>Governing Body:</strong> Walchand College of Engineering, Sangli</li>
                <li><strong>Email:</strong> <a href="mailto:club.connectors@gmail.com">club.connectors@gmail.com</a></li>
            </ul>
        </body>
        </html>
    `);
});

// Terms & Conditions (Consolidated route from App backend)
app.get('/terms', (req, res) => {
    res.send(`
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Terms & Conditions - Club Connect</title>
            <style>
                body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; max-width: 800px; margin: 0 auto; padding: 20px; color: #333; }
                h1, h2, h3 { color: #2c3e50; }
                a { color: #3498db; }
                hr { border: 0; border-top: 1px solid #eee; margin: 30px 0; }
            </style>
        </head>
        <body>
            <h1>Terms & Conditions for Club Connect</h1>
            <p><strong>Effective Date:</strong> September 13, 2026<br>
            <strong>Governing Institution:</strong> Walchand College of Engineering (WCE), Sangli</p>
            
            <p>Welcome to Club Connect. These Terms and Conditions ("Terms") govern your access to and use of the Club Connect mobile application and platform ("App"), managed under the aegis of Walchand College of Engineering, Sangli.</p>
            
            <p>By downloading, installing, registering for, or using this App, you agree to be bound by these Terms and the college Code of Conduct. If you disagree with any part of these Terms, you must refrain from using the platform.</p>
            
            <hr>

            <h3>1. Eligibility & Account Security</h3>
            <p>Club Connect is designed for students, faculty, and authorized community members affiliated with Walchand College of Engineering.</p>
            <ul>
                <li><strong>Authentication:</strong> Users must use valid college-authorized credentials (such as institutional email accounts) to sign in.</li>
                <li><strong>Account Integrity:</strong> You are responsible for maintaining the confidentiality of your login credentials and for all activities that occur under your account.</li>
                <li><strong>Unauthorized Access:</strong> Any attempt to impersonate another student, faculty member, or club representative will result in immediate disciplinary and administrative action.</li>
            </ul>

            <hr>

            <h3>2. User Conduct & Acceptable Use</h3>
            <p>All users agree to adhere to the highest standards of academic integrity and student conduct. You agree not to:</p>
            <ul>
                <li>Post or transmit unlawful, harassing, defamatory, abusive, threatening, vulgar, or obscene material.</li>
                <li>Engage in disruptive behavior, harassment of other members, or unauthorized commercial solicitation.</li>
                <li>Attempt to reverse-engineer, exploit vulnerabilities, scrap data, or disrupt server infrastructure.</li>
                <li>Upload malicious scripts, files, or viruses into the platform.</li>
            </ul>

            <hr>

            <h3>3. Club Representation & Content Publishing</h3>
            <p>Club board members, core committees, and administrators granted elevated privileges must:</p>
            <ul>
                <li>Ensure all event announcements, descriptions, and media accurately represent authorized club activities.</li>
                <li>Respect intellectual property rights and only upload banners and media with proper authorization.</li>
                <li>Use member registration data solely for the administration of approved club activities.</li>
            </ul>

            <hr>

            <h3>4. Event Registration & Ticketing</h3>
            <ul>
                <li>Event entries, tickets, and QR pass verifications generated via Club Connect are non-transferable unless explicitly permitted by the organizing club.</li>
                <li>Event organizers reserve the right to verify student identification cards at the venue.</li>
            </ul>

            <hr>

            <h3>5. Intellectual Property</h3>
            <p>The Club Connect interface, code, branding, and institutional logos are the intellectual property of Walchand College of Engineering and the Club Connect Development Team. User-submitted club content remains the property of the respective creators or clubs.</p>

            <hr>

            <h3>6. Account Suspension & Termination</h3>
            <p>Walchand College of Engineering reserves the right to suspend or terminate accounts that violate these Terms, breach security policies, or engage in behavior contrary to campus guidelines.</p>

            <hr>

            <h3>7. Contact & Grievances</h3>
            <p>For questions or reports regarding these Terms & Conditions, please reach out to:</p>
            <ul>
                <li><strong>Team:</strong> Club Connect Administration Team</li>
                <li><strong>Governing Body:</strong> Walchand College of Engineering, Sangli</li>
                <li><strong>Email:</strong> <a href="mailto:club.connectors@gmail.com">club.connectors@gmail.com</a></li>
            </ul>
        </body>
        </html>
    `);
});

// Database connection & server startup
sequelize.authenticate()
    .then(() => {
        console.log(`Connected to MySQL database [${process.env.DB_NAME || 'club_connect_dev'}] on ${process.env.DB_HOST || '127.0.0.1'}`);
        app.listen(PORT, '0.0.0.0', () => {
            console.log(`Server is running on http://0.0.0.0:${PORT}`);
        });

        // Send heartbeat every 45 seconds to keep SSE connections alive
        setInterval(sendHeartbeat, 45000);
    })
    .catch((err) => {
        console.error('Failed to connect to MySQL database', err);
    });

export default app;
