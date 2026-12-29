import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { Op } from 'sequelize';
import rateLimit from 'express-rate-limit';

import {
    User,
    UserRole,
    UserFcmToken,
    UserLikedClub,
    UserManagedClub,
    Club,
    ClubMember,
    DeviceToken,
    Otp,
    sequelize
} from '../models/index.js';
import { verifyToken, verifyTokenOptional, verifySuperAdmin } from '../middleware/auth.js';
import {
    sendPasswordResetEmail,
    sendOtpEmail,
    sendDeleteAccountOtpEmail,
    sendClubInvitationEmail,
    sendPasswordChangeEmail
} from '../services/emailService.js';

// Rate limit key generator (combines IP + Email)
function getClientKey(req) {
    const email = (req.body?.email || req.user?.email || '').toLowerCase().trim();
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    const cleanIp = (ip === '::1' || ip === '::ffff:127.0.0.1') ? '127.0.0.1' : ip;
    return email ? `${cleanIp}_${email}` : `ip_${cleanIp}`;
}

// Stricter rate limit for auth routes (5 attempts per 15 mins)
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    keyGenerator: (req) => getClientKey(req),
    message: { message: 'Too many login attempts, please try again after 15 minutes' },
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    validate: { keyGeneratorIpFallback: false, xForwardedForHeader: false, default: true },
});

// 1. Global IP Limiter for sending OTPs (15 requests per 15 mins per IP across all emails)
const otpGlobalIpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    message: { message: 'Too many OTP requests from this network. Please try again after 15 minutes.', code: 'IP_RATE_LIMITED' },
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, default: true },
});

// 2. Email-Only Limiter for sending OTPs (5 requests per 15 mins per target email across all IPs)
const otpEmailLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    keyGenerator: (req) => {
        return (req.body?.email || req.user?.email || '').toLowerCase().trim() || 'anonymous';
    },
    message: { message: 'Too many OTP requests for this email address. Please try again after 15 minutes.', code: 'EMAIL_RATE_LIMITED' },
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    validate: { keyGeneratorIpFallback: false, xForwardedForHeader: false, default: true },
});

// Combined dual-tier send limiter
const otpSendLimiter = [otpGlobalIpLimiter, otpEmailLimiter];

// Rate Limiter for OTP Verification attempts (15 attempts per 15 mins per Email/IP)
const otpVerifyLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    keyGenerator: (req) => getClientKey(req),
    message: { message: 'Too many verification attempts. Please try again after 15 minutes.', code: 'TOO_MANY_ATTEMPTS' },
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    validate: { keyGeneratorIpFallback: false, xForwardedForHeader: false, default: true },
});

const router = express.Router();
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const allowedGoogleAudiences = [
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_WEB_CLIENT_ID,
    '507618298940-j2173uqae0u940daabqghl7moq32agls.apps.googleusercontent.com',
    '158552043080-f7nf9tej36hgo4oidu1dnn9shkq8tan1.apps.googleusercontent.com',
    '158552043080-7dc8k37ipftcqi0gqv5v56vtto76b6up.apps.googleusercontent.com',
].filter(Boolean);

// Generate cryptographically secure 6-digit OTP
function generateOTP() {
    return crypto.randomInt(100000, 1000000).toString();
}

// Hash OTP with SHA-256 for secure DB storage
function hashOTP(otp) {
    return crypto.createHash('sha256').update(otp.toString().trim()).digest('hex');
}

// Constant-time safe comparison of hashes
function verifyOTPHash(inputOtp, storedHash) {
    if (!inputOtp || !storedHash) return false;
    const inputHash = hashOTP(inputOtp);
    if (inputHash.length !== storedHash.length) return false;
    return crypto.timingSafeEqual(Buffer.from(inputHash), Buffer.from(storedHash));
}

// Helper to determine effective user role & club context
async function determineEffectiveRole(user) {
    let effectiveRole = user.role;
    let effectiveClubId = user.clubId ? String(user.clubId) : null;
    let effectiveClubName = user.clubName;

    if (['user', 'club-member', 'club-secretary', 'president', 'treasurer', 'advisor'].includes(effectiveRole)) {
        const userIdNum = Number(user.id);
        const userMatch = [{ email: user.email.toLowerCase() }];
        if (!isNaN(userIdNum) && userIdNum > 0) userMatch.push({ userId: userIdNum });

        const officerMembership = await ClubMember.findOne({
            where: {
                [Op.or]: userMatch,
                isCurrent: true,
                boardType: 'main',
                [Op.or]: [
                    { role: ['Secretary', 'President', 'Treasurer', 'Advisor', 'secretary', 'president', 'treasurer', 'advisor'] },
                    { permissionRole: ['secretary', 'president', 'treasurer', 'advisor'] }
                ]
            }
        });

        if (officerMembership) {
            const roleMap = {
                'Secretary': 'club-secretary',
                'President': 'president',
                'Treasurer': 'treasurer',
                'Advisor': 'advisor',
                'secretary': 'club-secretary',
                'president': 'president',
                'treasurer': 'treasurer',
                'advisor': 'advisor'
            };
            const perm = officerMembership.permissionRole || officerMembership.role;
            if (effectiveRole === 'user' || effectiveRole === 'club-member') {
                effectiveRole = roleMap[perm] || roleMap[officerMembership.role] || effectiveRole;
            }
            if (!effectiveClubId) {
                effectiveClubId = String(officerMembership.clubId);
            }
        } else {
            const emailLower = user.email.toLowerCase();
            const directClub = await Club.findOne({
                where: {
                    [Op.or]: [
                        { presidentEmail: emailLower },
                        { secretaryEmail: emailLower },
                        { treasurerEmail: emailLower },
                        { advisorEmail: emailLower },
                    ]
                }
            });
            if (directClub) {
                if (directClub.presidentEmail?.toLowerCase() === emailLower) effectiveRole = 'president';
                else if (directClub.secretaryEmail?.toLowerCase() === emailLower) effectiveRole = 'club-secretary';
                else if (directClub.treasurerEmail?.toLowerCase() === emailLower) effectiveRole = 'treasurer';
                else if (directClub.advisorEmail?.toLowerCase() === emailLower) effectiveRole = 'advisor';
                if (!effectiveClubId) effectiveClubId = String(directClub.id);
                if (!effectiveClubName) effectiveClubName = directClub.name;
            }
        }
    }

    return { effectiveRole, effectiveClubId, effectiveClubName };
}

// ─── SEND OTP FOR SIGNUP ────────────────────────────────────────────────────
router.post('/send-otp-signup', otpSendLimiter, async (req, res) => {
    try {
        const email = (req.body.email || '').toLowerCase().trim();

        if (!email) {
            return res.status(400).json({ message: 'Email is required' });
        }

        if (!email.endsWith('@walchandsangli.ac.in')) {
            return res.status(400).json({ message: 'Only @walchandsangli.ac.in email addresses are allowed' });
        }

        const existingUser = await User.findOne({ where: { email } });
        if (existingUser && existingUser.passwordHash) {
            return res.status(400).json({ message: 'User already exists' });
        }

        const otp = generateOTP();
        const otpHash = hashOTP(otp);

        const existingOtp = await Otp.findOne({ where: { email, purpose: 'signup' } });
        if (existingOtp) {
            existingOtp.otp = otpHash;
            existingOtp.attempts = 0;
            existingOtp.createdAt = new Date();
            existingOtp.expiresAt = new Date(Date.now() + 10 * 60 * 1000);
            await existingOtp.save();
        } else {
            await Otp.create({
                email,
                purpose: 'signup',
                otp: otpHash,
                attempts: 0,
                createdAt: new Date(),
                expiresAt: new Date(Date.now() + 10 * 60 * 1000),
            });
        }

        await sendOtpEmail(email, otp);
        res.json({ message: 'OTP sent successfully' });
    } catch (error) {
        console.error('Send OTP error:', error);
        res.status(500).json({ message: 'Failed to send OTP' });
    }
});

// ─── VERIFY OTP (CHECK ONLY) ────────────────────────────────────────────────
router.post('/verify-otp', otpVerifyLimiter, async (req, res) => {
    try {
        const email = (req.body.email || '').toLowerCase().trim();
        const { otp } = req.body;

        if (!email || !otp) {
            return res.status(400).json({ message: 'Email and OTP are required', code: 'INVALID_INPUT' });
        }

        const otpRecord = await Otp.findOne({ where: { email, purpose: 'signup' } });
        if (!otpRecord) {
            return res.status(400).json({ message: 'OTP expired or not found. Please request a new one.', code: 'OTP_EXPIRED' });
        }

        if (new Date() > new Date(otpRecord.expiresAt)) {
            await otpRecord.destroy();
            return res.status(400).json({ message: 'OTP code has expired. Please request a new one.', code: 'OTP_EXPIRED' });
        }

        if (!verifyOTPHash(otp, otpRecord.otp)) {
            const newAttempts = (otpRecord.attempts || 0) + 1;
            if (newAttempts >= 3) {
                await otpRecord.destroy();
                return res.status(400).json({
                    message: 'Too many incorrect attempts. Code has been invalidated. Please request a new one.',
                    code: 'OTP_EXHAUSTED',
                    remainingAttempts: 0
                });
            }
            otpRecord.attempts = newAttempts;
            await otpRecord.save();
            const remaining = 3 - newAttempts;
            return res.status(400).json({
                message: `Invalid verification code. ${remaining} ${remaining === 1 ? 'try' : 'tries'} remaining.`,
                code: 'OTP_INVALID',
                remainingAttempts: remaining
            });
        }

        res.json({ message: 'OTP verified successfully' });
    } catch (error) {
        console.error('Verify OTP error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── SIGNUP ─────────────────────────────────────────────────────────────────
router.post('/signup', otpVerifyLimiter, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const { password, name, role } = req.body;
        const email = (req.body.email || '').toLowerCase().trim();

        if (!email || typeof password !== 'string') {
            await t.rollback();
            return res.status(400).json({ message: 'Invalid input format' });
        }

        if (!email.endsWith('@walchandsangli.ac.in')) {
            await t.rollback();
            return res.status(400).json({ message: 'Only @walchandsangli.ac.in email addresses are allowed' });
        }

        const existingUser = await User.findOne({ where: { email } });
        if (existingUser && existingUser.passwordHash) {
            await t.rollback();
            return res.status(400).json({ message: 'User already exists' });
        }

        let isFirstAdmin = false;
        if (role === 'admin') {
            const adminCount = await User.count({ where: { role: 'admin' } });
            if (adminCount === 0) isFirstAdmin = true;
        }

        if (!isFirstAdmin) {
            if (!req.body.otp) {
                await t.rollback();
                return res.status(400).json({ message: 'OTP is required' });
            }

            const otpRecord = await Otp.findOne({ where: { email, purpose: 'signup' } });
            if (!otpRecord) {
                await t.rollback();
                return res.status(400).json({ message: 'OTP expired or not found. Please request a new one.', code: 'OTP_EXPIRED' });
            }

            if (new Date() > new Date(otpRecord.expiresAt)) {
                await otpRecord.destroy();
                await t.rollback();
                return res.status(400).json({ message: 'OTP code has expired. Please request a new one.', code: 'OTP_EXPIRED' });
            }

            if (!verifyOTPHash(req.body.otp, otpRecord.otp)) {
                const newAttempts = (otpRecord.attempts || 0) + 1;
                if (newAttempts >= 3) {
                    await otpRecord.destroy();
                    await t.rollback();
                    return res.status(400).json({
                        message: 'Too many incorrect attempts. Code has been invalidated. Please request a new one.',
                        code: 'OTP_EXHAUSTED'
                    });
                }
                otpRecord.attempts = newAttempts;
                await otpRecord.save();
                await t.rollback();
                return res.status(400).json({ message: 'Invalid verification code', code: 'OTP_INVALID' });
            }

            await otpRecord.destroy({ transaction: t });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        let assignedRole = isFirstAdmin ? 'admin' : 'user';

        let userRecord;
        if (existingUser && !existingUser.passwordHash) {
            // Pre-assigned user (e.g. teacher invitation)
            assignedRole = existingUser.role;
            existingUser.passwordHash = hashedPassword;
            existingUser.name = name || existingUser.name;
            await existingUser.save({ transaction: t });
            userRecord = existingUser;
        } else {
            userRecord = await User.create({
                email,
                passwordHash: hashedPassword,
                name,
                role: assignedRole,
                authProvider: 'local',
            }, { transaction: t });

            await UserRole.create({
                userId: userRecord.id,
                role: assignedRole,
            }, { transaction: t });
        }

        // Link existing club memberships to this user
        await ClubMember.update(
            { userId: userRecord.id },
            { where: { email }, transaction: t }
        );

        await t.commit();

        const token = jwt.sign(
            {
                id: userRecord.id,
                email: userRecord.email,
                role: userRecord.role,
                roles: [userRecord.role]
            },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );

        res.status(201).json({
            token,
            user: {
                id: String(userRecord.id),
                _id: String(userRecord.id),
                email: userRecord.email,
                name: userRecord.name,
                role: userRecord.role,
                roles: [userRecord.role],
                profileImage: userRecord.profileImage || '',
                likedClubs: [],
            },
        });
    } catch (error) {
        await t.rollback();
        console.error('Signup error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── ASSIGN OFFICER (INVITATION) ────────────────────────────────────────────
router.post('/assign-officer', verifyToken, verifySuperAdmin, async (req, res) => {
    try {
        const { email, name, role, clubId } = req.body;
        if (!email || !name || !role || !clubId) {
            return res.status(400).json({ message: 'All fields are required' });
        }

        const emailLower = email.toLowerCase().trim();
        if (!emailLower.endsWith('@walchandsangli.ac.in')) {
            return res.status(400).json({ message: 'Only @walchandsangli.ac.in emails allowed' });
        }

        const user = await User.findOne({ where: { email: emailLower } });
        if (user) {
            return res.status(200).json({
                message: 'User already exists',
                userId: String(user.id)
            });
        }

        const club = await Club.findByPk(Number(clubId) || 0);
        const clubName = club ? club.name : 'Unknown Club';

        const signUpUrl = `${process.env.FRONTEND_URL || 'http://localhost:5173'}?page=signUp&email=${encodeURIComponent(emailLower)}`;
        await sendClubInvitationEmail({
            name,
            email: emailLower,
            role,
            clubName,
            signUpUrl
        });

        res.status(201).json({
            message: 'Invitation sent. User must create an account.',
            userId: null
        });
    } catch (error) {
        console.error('Assign officer error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── LOGIN ──────────────────────────────────────────────────────────────────
router.post('/login', authLimiter, async (req, res) => {
    try {
        const { password } = req.body;
        const email = (req.body.email || '').toLowerCase().trim();

        if (!email || typeof password !== 'string') {
            return res.status(400).json({ message: 'Invalid input format' });
        }

        const user = await User.findOne({
            where: { email },
            include: [
                { model: UserRole, as: 'userRoles' },
                { model: Club, as: 'likedClubsList', through: { attributes: [] } },
            ]
        });

        if (!user || !user.passwordHash) {
            return res.status(400).json({ message: 'Invalid credentials' });
        }

        const isMatch = await bcrypt.compare(password, user.passwordHash);
        if (!isMatch) {
            return res.status(400).json({ message: 'Invalid credentials' });
        }

        const { effectiveRole, effectiveClubId, effectiveClubName } = await determineEffectiveRole(user);

        const rolesList = user.userRoles ? user.userRoles.map(r => r.role) : [effectiveRole];
        if (!rolesList.includes(effectiveRole)) rolesList.push(effectiveRole);

        const token = jwt.sign(
            {
                id: user.id,
                email: user.email,
                role: effectiveRole,
                roles: rolesList
            },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );

        const likedClubs = user.likedClubsList ? user.likedClubsList.map(c => String(c.id)) : [];

        res.json({
            token,
            user: {
                id: String(user.id),
                _id: String(user.id),
                email: user.email,
                name: user.name,
                role: effectiveRole,
                roles: rolesList,
                clubId: effectiveClubId,
                clubName: effectiveClubName,
                profileImage: user.profileImage || '',
                likedClubs,
            },
        });

        // Background sync: Link any unlinked ClubMember records by email
        (async () => {
            try {
                await ClubMember.update(
                    { userId: user.id },
                    { where: { email, userId: null } }
                );
            } catch (err) {
                console.error('Background membership sync error:', err);
            }
        })();
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── GET CURRENT USER (ME) ──────────────────────────────────────────────────
router.get('/me', verifyToken, async (req, res) => {
    try {
        const userIdNum = Number(req.user.id);
        if (isNaN(userIdNum)) {
            return res.status(404).json({ message: 'User not found' });
        }

        const user = await User.findByPk(userIdNum, {
            attributes: { exclude: ['passwordHash', 'resetPasswordToken', 'resetPasswordExpires'] },
            include: [
                { model: UserRole, as: 'userRoles' },
                { model: Club, as: 'likedClubsList', through: { attributes: [] } },
            ]
        });

        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        const { effectiveRole, effectiveClubId, effectiveClubName } = await determineEffectiveRole(user);

        const userMatch = [{ email: user.email.toLowerCase() }, { userId: user.id }];
        const memberships = await ClubMember.findAll({
            where: {
                isCurrent: true,
                [Op.or]: userMatch
            },
            include: [{ model: Club, as: 'club' }]
        });

        const membershipDetails = [];
        const existingClubIds = new Set();

        for (const m of memberships) {
            const club = m.club;
            if (!club) continue;
            existingClubIds.add(String(club.id));

            const emailLower = user.email.toLowerCase();
            let officerRole = null;
            if (club.secretaryEmail?.toLowerCase() === emailLower) officerRole = 'secretary';
            else if (club.presidentEmail?.toLowerCase() === emailLower) officerRole = 'president';
            else if (club.treasurerEmail?.toLowerCase() === emailLower) officerRole = 'treasurer';
            else if (club.advisorEmail?.toLowerCase() === emailLower) officerRole = 'advisor';

            membershipDetails.push({
                clubId: String(club.id),
                clubName: club.name,
                clubImage: club.image || '',
                clubSlug: club.slug || '',
                role: m.role,
                boardType: m.boardType,
                email: m.email,
                isCurrent: m.isCurrent !== false,
                officerRole,
                permissionRole: m.permissionRole || null
            });
        }

        const directClubs = await Club.findAll({
            where: {
                [Op.or]: [
                    { presidentEmail: user.email.toLowerCase() },
                    { secretaryEmail: user.email.toLowerCase() },
                    { treasurerEmail: user.email.toLowerCase() },
                    { advisorEmail: user.email.toLowerCase() },
                ]
            }
        });

        for (const club of directClubs) {
            const cId = String(club.id);
            if (!existingClubIds.has(cId)) {
                existingClubIds.add(cId);
                const emailLower = user.email.toLowerCase();
                let directRole = 'Member';
                let permRole = null;
                if (club.presidentEmail?.toLowerCase() === emailLower) { directRole = 'President'; permRole = 'president'; }
                else if (club.secretaryEmail?.toLowerCase() === emailLower) { directRole = 'Secretary'; permRole = 'secretary'; }
                else if (club.treasurerEmail?.toLowerCase() === emailLower) { directRole = 'Treasurer'; permRole = 'treasurer'; }
                else if (club.advisorEmail?.toLowerCase() === emailLower) { directRole = 'Advisor'; permRole = 'advisor'; }

                membershipDetails.push({
                    clubId: cId,
                    clubName: club.name,
                    clubImage: club.image || '',
                    clubSlug: club.slug || '',
                    role: directRole,
                    boardType: 'main',
                    email: user.email,
                    isCurrent: true,
                    officerRole: permRole,
                    permissionRole: permRole
                });
            }
        }

        const rolesList = user.userRoles ? user.userRoles.map(r => r.role) : [effectiveRole];
        if (!rolesList.includes(effectiveRole)) rolesList.push(effectiveRole);

        const likedClubs = user.likedClubsList ? user.likedClubsList.map(c => String(c.id)) : [];

        res.json({
            id: String(user.id),
            _id: String(user.id),
            email: user.email,
            name: user.name,
            role: effectiveRole,
            roles: rolesList,
            clubId: effectiveClubId,
            clubName: effectiveClubName,
            profileImage: user.profileImage || '',
            likedClubs,
            memberships: membershipDetails,
            createdAt: user.createdAt,
            updatedAt: user.updatedAt,
        });
    } catch (error) {
        console.error('Me error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── GOOGLE OAUTH LOGIN ─────────────────────────────────────────────────────
router.post('/google', async (req, res) => {
    try {
        const { credential } = req.body;
        if (!credential) {
            return res.status(400).json({ message: 'Google credential is required' });
        }

        const ticket = await googleClient.verifyIdToken({
            idToken: credential,
            audience: allowedGoogleAudiences,
        });

        const payload = ticket.getPayload();
        const { email, name, picture } = payload;
        const emailLower = (email || '').toLowerCase().trim();

        if (!emailLower.endsWith('@walchandsangli.ac.in')) {
            return res.status(403).json({
                message: 'Only @walchandsangli.ac.in email addresses are allowed to sign in.'
            });
        }

        let user = await User.findOne({
            where: { email: emailLower },
            include: [
                { model: UserRole, as: 'userRoles' },
                { model: Club, as: 'likedClubsList', through: { attributes: [] } },
            ]
        });

        if (!user) {
            user = await User.create({
                email: emailLower,
                name: name || 'Google User',
                profileImage: picture || '',
                authProvider: 'google',
                role: 'user',
            });
            await UserRole.create({ userId: user.id, role: 'user' });
            user = await User.findByPk(user.id, {
                include: [
                    { model: UserRole, as: 'userRoles' },
                    { model: Club, as: 'likedClubsList', through: { attributes: [] } },
                ]
            });
        }

        const { effectiveRole, effectiveClubId, effectiveClubName } = await determineEffectiveRole(user);
        const rolesList = user.userRoles ? user.userRoles.map(r => r.role) : [effectiveRole];
        if (!rolesList.includes(effectiveRole)) rolesList.push(effectiveRole);

        const token = jwt.sign(
            {
                id: user.id,
                email: user.email,
                role: effectiveRole,
                roles: rolesList
            },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );

        const likedClubs = user.likedClubsList ? user.likedClubsList.map(c => String(c.id)) : [];

        res.json({
            token,
            user: {
                id: String(user.id),
                _id: String(user.id),
                email: user.email,
                name: user.name,
                role: effectiveRole,
                roles: rolesList,
                clubId: effectiveClubId,
                clubName: effectiveClubName,
                profileImage: user.profileImage || '',
                likedClubs,
            },
        });
    } catch (error) {
        console.error('Google login error:', error);
        res.status(500).json({ message: 'Google authentication failed' });
    }
});

// ─── GOOGLE OAUTH SIGNUP (FALLBACK) ─────────────────────────────────────────
router.post('/google/signup', async (req, res) => {
    try {
        const { credential } = req.body;
        if (!credential) {
            return res.status(400).json({ message: 'Google credential is required' });
        }

        const ticket = await googleClient.verifyIdToken({
            idToken: credential,
            audience: allowedGoogleAudiences,
        });

        const payload = ticket.getPayload();
        const { email, name, picture } = payload;
        const emailLower = (email || '').toLowerCase().trim();

        if (!emailLower.endsWith('@walchandsangli.ac.in')) {
            return res.status(403).json({
                message: 'Only @walchandsangli.ac.in email addresses are allowed.'
            });
        }

        let user = await User.findOne({ where: { email: emailLower } });
        if (user) {
            return res.status(400).json({ message: 'Account already exists. Please log in.' });
        }

        user = await User.create({
            email: emailLower,
            name: name || 'Google User',
            profileImage: picture || '',
            authProvider: 'google',
            role: 'user',
        });
        await UserRole.create({ userId: user.id, role: 'user' });

        const token = jwt.sign(
            {
                id: user.id,
                email: user.email,
                role: user.role,
                roles: [user.role]
            },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );

        res.status(201).json({
            token,
            user: {
                id: String(user.id),
                _id: String(user.id),
                email: user.email,
                name: user.name,
                role: user.role,
                roles: [user.role],
                profileImage: user.profileImage || '',
                likedClubs: [],
            },
        });
    } catch (error) {
        console.error('Google signup error:', error);
        res.status(500).json({ message: 'Google signup failed' });
    }
});

// ─── FORGOT PASSWORD: REQUEST RESET OTP ─────────────────────────────────────
router.post('/forgot-password', otpSendLimiter, async (req, res) => {
    try {
        const email = (req.body.email || '').toLowerCase().trim();
        if (!email) {
            return res.status(400).json({ message: 'Email is required' });
        }

        const user = await User.findOne({ where: { email } });
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        const resetToken = generateOTP();
        const resetTokenHash = hashOTP(resetToken);

        user.resetPasswordToken = resetTokenHash;
        user.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000); // 15 mins
        user.resetPasswordAttempts = 0;
        await user.save();

        await sendPasswordResetEmail(user.email, resetToken);
        res.json({ message: 'Password reset code sent to your email' });
    } catch (error) {
        console.error('Forgot password error:', error);
        res.status(500).json({ message: 'Failed to process request' });
    }
});

// ─── VERIFY RESET TOKEN (CHECK ONLY) ────────────────────────────────────────
router.post('/verify-reset-token', otpVerifyLimiter, async (req, res) => {
    try {
        const email = (req.body.email || '').toLowerCase().trim();
        const { token } = req.body;

        if (!email || !token) {
            return res.status(400).json({ message: 'Email and verification code are required', code: 'INVALID_INPUT' });
        }

        const user = await User.findOne({ where: { email } });
        if (!user || !user.resetPasswordToken || !user.resetPasswordExpires) {
            return res.status(400).json({ message: 'Reset code expired or not found. Please request a new code.', code: 'TOKEN_EXPIRED' });
        }

        if (new Date() > new Date(user.resetPasswordExpires)) {
            user.resetPasswordToken = null;
            user.resetPasswordExpires = null;
            await user.save();
            return res.status(400).json({ message: 'Reset code has expired. Please request a new code.', code: 'TOKEN_EXPIRED' });
        }

        if (!verifyOTPHash(token, user.resetPasswordToken)) {
            user.resetPasswordAttempts = (user.resetPasswordAttempts || 0) + 1;
            if (user.resetPasswordAttempts >= 3) {
                user.resetPasswordToken = null;
                user.resetPasswordExpires = null;
                await user.save();
                return res.status(400).json({
                    message: 'Too many incorrect attempts. Code has been invalidated. Please request a new code.',
                    code: 'OTP_EXHAUSTED',
                    remainingAttempts: 0
                });
            }
            await user.save();
            const remaining = 3 - user.resetPasswordAttempts;
            return res.status(400).json({
                message: `Invalid verification code. ${remaining} ${remaining === 1 ? 'try' : 'tries'} remaining.`,
                code: 'OTP_INVALID',
                remainingAttempts: remaining
            });
        }

        res.json({ message: 'Reset code verified successfully' });
    } catch (error) {
        console.error('Verify reset token error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── RESET PASSWORD ─────────────────────────────────────────────────────────
router.post('/reset-password', otpVerifyLimiter, async (req, res) => {
    try {
        const email = (req.body.email || '').toLowerCase().trim();
        const { token, newPassword } = req.body;

        if (!email || !token || !newPassword) {
            return res.status(400).json({ message: 'All fields are required' });
        }

        const user = await User.findOne({ where: { email } });
        if (!user || !user.resetPasswordToken || !user.resetPasswordExpires) {
            return res.status(400).json({ message: 'Reset code expired or not found. Please request a new code.', code: 'TOKEN_EXPIRED' });
        }

        if (new Date() > new Date(user.resetPasswordExpires)) {
            user.resetPasswordToken = null;
            user.resetPasswordExpires = null;
            await user.save();
            return res.status(400).json({ message: 'Reset code has expired. Please request a new code.', code: 'TOKEN_EXPIRED' });
        }

        if (!verifyOTPHash(token, user.resetPasswordToken)) {
            return res.status(400).json({ message: 'Invalid verification code', code: 'OTP_INVALID' });
        }

        user.passwordHash = await bcrypt.hash(newPassword, 10);
        user.resetPasswordToken = null;
        user.resetPasswordExpires = null;
        user.resetPasswordAttempts = 0;
        await user.save();

        res.json({ message: 'Password reset successful. You can now log in.' });
    } catch (error) {
        console.error('Reset password error:', error);
        res.status(500).json({ message: 'Failed to reset password' });
    }
});

// ─── REQUEST DELETE ACCOUNT OTP ─────────────────────────────────────────────
router.post('/request-delete-otp', verifyToken, otpSendLimiter, async (req, res) => {
    try {
        const userIdNum = Number(req.user.id);
        const user = await User.findByPk(userIdNum);
        if (!user) return res.status(404).json({ message: 'User not found' });

        const otp = generateOTP();
        const otpHash = hashOTP(otp);

        const existingOtp = await Otp.findOne({ where: { email: user.email, purpose: 'delete_account' } });
        if (existingOtp) {
            existingOtp.otp = otpHash;
            existingOtp.attempts = 0;
            existingOtp.createdAt = new Date();
            existingOtp.expiresAt = new Date(Date.now() + 10 * 60 * 1000);
            await existingOtp.save();
        } else {
            await Otp.create({
                email: user.email,
                purpose: 'delete_account',
                otp: otpHash,
                attempts: 0,
                createdAt: new Date(),
                expiresAt: new Date(Date.now() + 10 * 60 * 1000),
            });
        }

        await sendDeleteAccountOtpEmail(user.email, otp);
        res.json({ message: 'Verification code sent to your email' });
    } catch (error) {
        console.error('Request delete OTP error:', error);
        res.status(500).json({ message: 'Failed to send verification code' });
    }
});

// ─── CONFIRM DELETE ACCOUNT ─────────────────────────────────────────────────
router.delete('/delete-account', verifyToken, otpVerifyLimiter, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const userIdNum = Number(req.user.id);
        const { otp } = req.body;

        if (!otp) {
            await t.rollback();
            return res.status(400).json({ message: 'Verification code is required' });
        }

        const user = await User.findByPk(userIdNum);
        if (!user) {
            await t.rollback();
            return res.status(404).json({ message: 'User not found' });
        }

        const otpRecord = await Otp.findOne({ where: { email: user.email, purpose: 'delete_account' } });
        if (!otpRecord) {
            await t.rollback();
            return res.status(400).json({ message: 'Verification code expired or not found. Please request a new code.', code: 'OTP_EXPIRED' });
        }

        if (new Date() > new Date(otpRecord.expiresAt)) {
            await otpRecord.destroy();
            await t.rollback();
            return res.status(400).json({ message: 'Verification code has expired. Please request a new code.', code: 'OTP_EXPIRED' });
        }

        if (!verifyOTPHash(otp, otpRecord.otp)) {
            const newAttempts = (otpRecord.attempts || 0) + 1;
            if (newAttempts >= 3) {
                await otpRecord.destroy();
                await t.rollback();
                return res.status(400).json({
                    message: 'Too many incorrect attempts. Code has been invalidated. Please request a new code.',
                    code: 'OTP_EXHAUSTED',
                    remainingAttempts: 0
                });
            }
            otpRecord.attempts = newAttempts;
            await otpRecord.save();
            await t.rollback();
            const remaining = 3 - newAttempts;
            return res.status(400).json({
                message: `Invalid verification code. ${remaining} ${remaining === 1 ? 'try' : 'tries'} remaining.`,
                code: 'OTP_INVALID',
                remainingAttempts: remaining
            });
        }

        await otpRecord.destroy({ transaction: t });

        // Delete user (cascade handles roles, tokens, personal notifications, etc.)
        await user.destroy({ transaction: t });

        // Clean up club memberships
        await ClubMember.destroy({
            where: { email: user.email },
            transaction: t
        });

        await t.commit();
        res.json({ message: 'Account deleted successfully' });
    } catch (error) {
        await t.rollback();
        console.error('Delete account error:', error);
        res.status(500).json({ message: 'Failed to delete account' });
    }
});

// ─── REQUEST CHANGE PASSWORD OTP ────────────────────────────────────────────
router.post('/request-change-password-otp', verifyToken, otpSendLimiter, async (req, res) => {
    try {
        const userIdNum = Number(req.user.id);
        const { currentPassword } = req.body;

        if (!currentPassword) {
            return res.status(400).json({ message: 'Current password is required to request an OTP' });
        }

        const user = await User.findByPk(userIdNum);
        if (!user || !user.passwordHash) {
            return res.status(404).json({ message: 'User not found or using Google auth' });
        }

        const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
        if (!isMatch) {
            return res.status(400).json({ message: 'Incorrect current password' });
        }

        const otp = generateOTP();
        const otpHash = hashOTP(otp);

        const existingOtp = await Otp.findOne({ where: { email: user.email, purpose: 'change_password' } });
        if (existingOtp) {
            existingOtp.otp = otpHash;
            existingOtp.attempts = 0;
            existingOtp.createdAt = new Date();
            existingOtp.expiresAt = new Date(Date.now() + 10 * 60 * 1000);
            await existingOtp.save();
        } else {
            await Otp.create({
                email: user.email,
                purpose: 'change_password',
                otp: otpHash,
                attempts: 0,
                createdAt: new Date(),
                expiresAt: new Date(Date.now() + 10 * 60 * 1000),
            });
        }

        await sendPasswordChangeEmail(user.email, otp);
        res.json({ message: 'Verification code sent to your email' });
    } catch (error) {
        console.error('Request change password OTP error:', error);
        res.status(500).json({ message: 'Failed to send verification code' });
    }
});

// ─── CONFIRM CHANGE PASSWORD ────────────────────────────────────────────────
router.post('/change-password', verifyToken, otpVerifyLimiter, async (req, res) => {
    try {
        const userIdNum = Number(req.user.id);
        const { otp, newPassword } = req.body;

        if (!otp || !newPassword) {
            return res.status(400).json({ message: 'Verification code and new password are required' });
        }

        const user = await User.findByPk(userIdNum);
        if (!user) return res.status(404).json({ message: 'User not found' });

        const otpRecord = await Otp.findOne({ where: { email: user.email, purpose: 'change_password' } });
        if (!otpRecord) {
            return res.status(400).json({ message: 'Verification code expired or not found. Please request a new code.', code: 'OTP_EXPIRED' });
        }

        if (new Date() > new Date(otpRecord.expiresAt)) {
            await otpRecord.destroy();
            return res.status(400).json({ message: 'Verification code has expired. Please request a new code.', code: 'OTP_EXPIRED' });
        }

        if (!verifyOTPHash(otp, otpRecord.otp)) {
            const newAttempts = (otpRecord.attempts || 0) + 1;
            if (newAttempts >= 3) {
                await otpRecord.destroy();
                return res.status(400).json({
                    message: 'Too many incorrect attempts. Code has been invalidated. Please request a new code.',
                    code: 'OTP_EXHAUSTED',
                    remainingAttempts: 0
                });
            }
            otpRecord.attempts = newAttempts;
            await otpRecord.save();
            const remaining = 3 - newAttempts;
            return res.status(400).json({
                message: `Invalid verification code. ${remaining} ${remaining === 1 ? 'try' : 'tries'} remaining.`,
                code: 'OTP_INVALID',
                remainingAttempts: remaining
            });
        }

        await otpRecord.destroy();
        user.passwordHash = await bcrypt.hash(newPassword, 10);
        await user.save();

        res.json({ message: 'Password changed successfully' });
    } catch (error) {
        console.error('Change password error:', error);
        res.status(500).json({ message: 'Failed to change password' });
    }
});

// ─── SETUP FIRST ADMIN ──────────────────────────────────────────────────────
router.post('/setup-admin', authLimiter, async (req, res) => {
    try {
        const adminCount = await User.count({ where: { role: 'admin' } });
        if (adminCount > 0) {
            return res.status(403).json({ message: 'Admin account has already been set up.' });
        }

        const { email, password, name } = req.body;
        const emailLower = (email || '').toLowerCase().trim();

        if (!emailLower || !password || !name) {
            return res.status(400).json({ message: 'Email, password, and name are required' });
        }

        if (!emailLower.endsWith('@walchandsangli.ac.in')) {
            return res.status(400).json({ message: 'Only @walchandsangli.ac.in email addresses allowed' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const adminUser = await User.create({
            email: emailLower,
            passwordHash: hashedPassword,
            name,
            role: 'admin',
            authProvider: 'local',
        });

        await UserRole.create({
            userId: adminUser.id,
            role: 'admin',
        });

        const token = jwt.sign(
            { id: adminUser.id, email: adminUser.email, role: 'admin', roles: ['admin'] },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );

        res.status(201).json({
            message: 'Super Admin account created successfully',
            token,
            user: {
                id: String(adminUser.id),
                _id: String(adminUser.id),
                email: adminUser.email,
                name: adminUser.name,
                role: 'admin',
                roles: ['admin'],
            }
        });
    } catch (error) {
        console.error('Setup admin error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── REGISTER FCM TOKEN (SUPPORTS AUTH & GUEST) ─────────────────────────────
router.post('/fcm-token', verifyTokenOptional, async (req, res) => {
    try {
        const { token } = req.body;
        if (!token) return res.status(400).json({ message: 'Token is required' });

        const userIdNum = req.user?.id ? Number(req.user.id) : null;

        // Upsert into device_tokens
        const existingDevice = await DeviceToken.findOne({ where: { token } });
        if (existingDevice) {
            existingDevice.userId = userIdNum;
            existingDevice.updatedAt = new Date();
            await existingDevice.save();
        } else {
            await DeviceToken.create({
                token,
                userId: userIdNum,
                createdAt: new Date(),
                updatedAt: new Date(),
            });
        }

        // If authenticated, also register in user_fcm_tokens
        if (userIdNum && !isNaN(userIdNum)) {
            await UserFcmToken.findOrCreate({
                where: { userId: userIdNum, token }
            });
        }

        res.json({
            success: true,
            message: 'FCM token registered successfully',
            linkedUser: !!userIdNum
        });
    } catch (error) {
        console.error('FCM Token registration error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── REMOVE FCM TOKEN (ON LOGOUT) ───────────────────────────────────────────
router.delete('/fcm-token', verifyTokenOptional, async (req, res) => {
    try {
        const { token } = req.body;
        if (!token) return res.status(400).json({ message: 'Token is required' });

        const userIdNum = req.user?.id ? Number(req.user.id) : null;

        if (userIdNum && !isNaN(userIdNum)) {
            await UserFcmToken.destroy({ where: { userId: userIdNum, token } });
            await DeviceToken.update({ userId: null }, { where: { token } });
        } else {
            await DeviceToken.destroy({ where: { token } });
        }

        res.json({ success: true, message: 'FCM token removed successfully' });
    } catch (error) {
        console.error('FCM Token deletion error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── REFRESH JWT TOKEN ────────────────────────────────────────────────────────
router.post('/refresh', verifyToken, async (req, res) => {
    try {
        const user = await User.findByPk(req.user.id);
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }
        const token = jwt.sign(
            { id: user.id, email: user.email, role: user.role },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );
        res.json({
            token,
            user: user.toJSON()
        });
    } catch (error) {
        console.error('Token refresh error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

export default router;
