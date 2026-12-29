import express from 'express';
import { Op } from 'sequelize';
import {
    User,
    UserRole,
    UserLikedClub,
    UserManagedClub,
    Club,
    ClubMember,
    Post
} from '../models/index.js';
import { verifyToken, verifyTokenOptional } from '../middleware/auth.js';
import { sendTeacherInvitationEmail } from '../services/emailService.js';
import { broadcastToUser } from '../services/sseService.js';
import { deleteAsset, parseCloudinaryUrl } from '../services/cloudinaryService.js';

const router = express.Router();

// ─── ADMIN: GET ALL TEACHERS ────────────────────────────────────────────────
router.get('/teachers', verifyToken, async (req, res) => {
    try {
        if (req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only admins can view teachers' });
        }

        const teachers = await User.findAll({
            where: {
                [Op.or]: [
                    { role: 'teacher' },
                    { '$userRoles.role$': 'teacher' }
                ]
            },
            include: [
                { model: UserRole, as: 'userRoles', required: false },
                { model: Club, as: 'managedClubsList', through: { attributes: [] }, required: false }
            ],
            attributes: { exclude: ['passwordHash', 'resetPasswordToken', 'resetPasswordExpires'] }
        });

        res.json(teachers);
    } catch (error) {
        console.error('[CRITICAL] Error fetching teachers:', error);
        res.status(500).json({ message: 'Server error', error: error.message });
    }
});

// ─── STATS: TOTAL USERS COUNT ───────────────────────────────────────────────
router.get('/stats/count', async (req, res) => {
    try {
        const total = await User.count();
        res.json({ count: total });
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── GET MY CLUB MEMBERSHIPS ────────────────────────────────────────────────
router.get('/memberships', verifyToken, async (req, res) => {
    try {
        const userIdNum = Number(req.user.id);
        const emailLower = (req.user.email || '').toLowerCase().trim();

        const userOrConds = [{ email: emailLower }];
        if (!isNaN(userIdNum) && userIdNum > 0) {
            userOrConds.push({ userId: userIdNum });
        }

        const memberships = await ClubMember.findAll({
            where: {
                isCurrent: true,
                [Op.or]: userOrConds,
            },
            include: [{ model: Club, as: 'club' }]
        });

        const result = [];
        const existingClubIds = new Set();

        for (const m of memberships) {
            const club = m.club;
            if (!club) continue;
            const cId = String(club.id);
            existingClubIds.add(cId);

            result.push({
                clubId: String(club.id),
                clubName: club.name,
                clubImage: club.image,
                clubIcon: '🏛️',
                role: m.role,
                boardType: m.boardType,
                joinedAt: m.joinedAt,
                permissionRole: m.permissionRole || null,
                clubColor: 'from-blue-500 to-cyan-500',
            });
        }

        // Also check if user is listed directly in Club document as an officer
        const directClubs = await Club.findAll({
            where: {
                [Op.or]: [
                    { presidentEmail: emailLower },
                    { secretaryEmail: emailLower },
                    { treasurerEmail: emailLower },
                    { advisorEmail: emailLower },
                ]
            }
        });

        for (const club of directClubs) {
            const cId = String(club.id);
            if (!existingClubIds.has(cId)) {
                existingClubIds.add(cId);
                let directRole = 'Member';
                let permRole = null;
                if (club.presidentEmail?.toLowerCase() === emailLower) { directRole = 'President'; permRole = 'president'; }
                else if (club.secretaryEmail?.toLowerCase() === emailLower) { directRole = 'Secretary'; permRole = 'secretary'; }
                else if (club.treasurerEmail?.toLowerCase() === emailLower) { directRole = 'Treasurer'; permRole = 'treasurer'; }
                else if (club.advisorEmail?.toLowerCase() === emailLower) { directRole = 'Advisor'; permRole = 'advisor'; }

                result.push({
                    clubId: String(club.id),
                    clubName: club.name,
                    clubImage: club.image,
                    clubIcon: '🏛️',
                    role: directRole,
                    boardType: 'main',
                    joinedAt: club.createdAt || new Date(),
                    permissionRole: permRole,
                    clubColor: 'from-blue-500 to-cyan-500',
                });
            }
        }

        res.json(result);
    } catch (error) {
        console.error('Error fetching memberships:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── GET DETAILED PROFILE BY IDENTIFIER (ID OR EMAIL) ──────────────────────
router.get('/profile/:identifier', verifyToken, async (req, res) => {
    try {
        const { identifier } = req.params;
        if (!identifier) {
            return res.status(400).json({ message: 'Identifier is required' });
        }

        const decodedIdentifier = decodeURIComponent(identifier).trim();
        const numericId = Number(decodedIdentifier);

        let user = null;
        if (!isNaN(numericId) && numericId > 0) {
            user = await User.findByPk(numericId, {
                attributes: { exclude: ['passwordHash', 'resetPasswordToken', 'resetPasswordExpires'] },
                include: [{ model: UserRole, as: 'userRoles' }]
            });
        }

        if (!user) {
            user = await User.findOne({
                where: { email: decodedIdentifier.toLowerCase() },
                attributes: { exclude: ['passwordHash', 'resetPasswordToken', 'resetPasswordExpires'] },
                include: [{ model: UserRole, as: 'userRoles' }]
            });
        }

        const emailToSearch = user?.email || (decodedIdentifier.includes('@') ? decodedIdentifier.toLowerCase() : null);

        const membershipQueries = [];
        if (user?.id) {
            membershipQueries.push({ userId: user.id });
        }
        if (emailToSearch) {
            membershipQueries.push({ email: emailToSearch });
        }

        let rawMemberships = [];
        if (membershipQueries.length > 0) {
            rawMemberships = await ClubMember.findAll({
                where: { [Op.or]: membershipQueries },
                include: [{ model: Club, as: 'club' }],
                order: [
                    ['isCurrent', 'DESC'],
                    ['termYear', 'DESC'],
                    ['joinedAt', 'DESC']
                ]
            });
        }

        if (!user && rawMemberships.length === 0) {
            return res.status(404).json({ message: 'Member not found' });
        }

        const firstMember = rawMemberships[0];
        const profileUser = {
            id: user?.id ? String(user.id) : (firstMember?.userId ? String(firstMember.userId) : null),
            _id: user?.id ? String(user.id) : (firstMember?.userId ? String(firstMember.userId) : null),
            name: user?.name || firstMember?.name || 'Student Member',
            email: user?.email || emailToSearch || '',
            profileImage: user?.profileImage || firstMember?.profileImage || '',
            bio: user?.bio || '',
            academicYear: firstMember?.academicYear || '',
            role: user?.role || 'user',
            roles: user?.userRoles ? user.userRoles.map(r => r.role) : (user?.role ? [user.role] : ['user'])
        };

        const memberships = [];
        const seenClubTerms = new Set();

        for (const m of rawMemberships) {
            const club = m.club;
            if (!club) continue;

            const termKey = (m.termYear || 'Current').trim().toLowerCase();
            const dedupeKey = `${String(club.id).toLowerCase()}_${termKey}`;
            if (seenClubTerms.has(dedupeKey)) continue;
            seenClubTerms.add(dedupeKey);

            memberships.push({
                memberId: String(m.id),
                clubId: String(club.id),
                clubName: club.name,
                clubImage: club.image || '',
                clubCategory: club.category || '',
                clubFullForm: club.fullForm || '',
                role: m.role || 'Member',
                boardType: m.boardType || 'member',
                academicYear: m.academicYear || '',
                termYear: m.termYear || '',
                joinedAt: m.joinedAt,
                isCurrent: m.isCurrent !== false,
                permissionRole: m.permissionRole || null
            });
        }

        res.json({
            user: profileUser,
            memberships
        });
    } catch (error) {
        console.error('Error fetching profile by identifier:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── GET MEMBERSHIPS BY EMAIL (PUBLIC FOR MODAL) ───────────────────────────
router.get('/email/:email/memberships', verifyTokenOptional, async (req, res) => {
    try {
        const email = decodeURIComponent(req.params.email).toLowerCase().trim();

        const memberships = await ClubMember.findAll({
            where: { email },
            include: [{ model: Club, as: 'club' }],
            order: [['joinedAt', 'DESC']]
        });

        const result = [];
        for (const m of memberships) {
            const club = m.club;
            if (!club) continue;

            result.push({
                clubId: String(club.id),
                clubName: club.name,
                clubImage: club.image || null,
                clubIcon: '🏛️',
                clubSlug: club.slug,
                role: m.role,
                boardType: m.boardType || 'member',
                academicYear: m.academicYear || '',
                termYear: m.termYear || '',
                joinedAt: m.joinedAt,
                isCurrent: m.isCurrent !== false,
                permissionRole: m.permissionRole || null,
            });
        }

        res.json(result);
    } catch (error) {
        console.error('Error fetching member profile memberships:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── GET USER PROFILE BY ID ────────────────────────────────────────────────
router.get('/:id', verifyToken, async (req, res) => {
    try {
        const userIdNum = Number(req.params.id);
        if (isNaN(userIdNum)) {
            return res.status(404).json({ message: 'User not found' });
        }

        const user = await User.findByPk(userIdNum, {
            attributes: { exclude: ['passwordHash', 'resetPasswordToken', 'resetPasswordExpires'] },
            include: [
                { model: UserRole, as: 'userRoles' },
                { model: Club, as: 'likedClubsList', through: { attributes: [] } },
                { model: Club, as: 'managedClubsList', through: { attributes: [] } },
            ]
        });

        if (!user) return res.status(404).json({ message: 'User not found' });
        res.json(user);
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── UPDATE USER PROFILE ───────────────────────────────────────────────────
router.put('/:id', verifyToken, async (req, res) => {
    try {
        if (String(req.user.id) !== String(req.params.id)) {
            return res.status(403).json({ message: 'Not authorized to update this profile' });
        }

        const userIdNum = Number(req.params.id);
        const user = await User.findByPk(userIdNum);
        if (!user) return res.status(404).json({ message: 'User not found' });

        const { name, bio, email, profileImage } = req.body;
        if (name !== undefined) user.name = name;
        if (bio !== undefined) user.bio = bio;
        if (email !== undefined) user.email = email;
        if (profileImage !== undefined) user.profileImage = profileImage;

        await user.save();

        const updated = await User.findByPk(userIdNum, {
            attributes: { exclude: ['passwordHash', 'resetPasswordToken', 'resetPasswordExpires'] },
            include: [{ model: UserRole, as: 'userRoles' }]
        });

        res.json(updated);
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── LIKE A CLUB ────────────────────────────────────────────────────────────
router.post('/:id/like/:clubId', verifyToken, async (req, res) => {
    try {
        if (String(req.user.id) !== String(req.params.id)) {
            return res.status(403).json({ message: 'Unauthorized' });
        }

        const userIdNum = Number(req.params.id);
        const clubIdNum = Number(req.params.clubId);

        if (isNaN(userIdNum) || isNaN(clubIdNum)) {
            return res.status(400).json({ message: 'Invalid User or Club ID' });
        }

        await UserLikedClub.findOrCreate({
            where: { userId: userIdNum, clubId: clubIdNum }
        });

        const liked = await UserLikedClub.findAll({
            where: { userId: userIdNum },
            attributes: ['clubId'],
            raw: true
        });

        res.json(liked.map(l => String(l.clubId)));
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── UNLIKE A CLUB ──────────────────────────────────────────────────────────
router.delete('/:id/like/:clubId', verifyToken, async (req, res) => {
    try {
        if (String(req.user.id) !== String(req.params.id)) {
            return res.status(403).json({ message: 'Unauthorized' });
        }

        const userIdNum = Number(req.params.id);
        const clubIdNum = Number(req.params.clubId);

        if (!isNaN(userIdNum) && !isNaN(clubIdNum)) {
            await UserLikedClub.destroy({
                where: { userId: userIdNum, clubId: clubIdNum }
            });
        }

        const liked = await UserLikedClub.findAll({
            where: { userId: userIdNum },
            attributes: ['clubId'],
            raw: true
        });

        res.json(liked.map(l => String(l.clubId)));
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── ADMIN: ASSIGN TEACHER ROLE ─────────────────────────────────────────────
router.post('/assign-teacher', verifyToken, async (req, res) => {
    try {
        if (req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only admins can assign teacher roles' });
        }

        const { email, name } = req.body;
        if (!email || !name) {
            return res.status(400).json({ message: 'Email and name are required' });
        }

        const emailLower = email.toLowerCase().trim();
        const existingUser = await User.findOne({
            where: { email: emailLower },
            include: [{ model: UserRole, as: 'userRoles' }]
        });

        if (existingUser) {
            if (existingUser.role === 'admin') {
                return res.status(400).json({ message: 'Cannot assign teacher role to admin users' });
            }

            await UserRole.findOrCreate({
                where: { userId: existingUser.id, role: 'teacher' }
            });

            if (existingUser.role === 'user') {
                existingUser.role = 'teacher';
                await existingUser.save();
            }

            broadcastToUser(String(existingUser.id), 'user_updated', {
                action: 'assign-teacher',
                role: existingUser.role,
            });

            return res.json({
                success: true,
                isNewUser: false,
                message: 'User role updated to teacher'
            });
        } else {
            const newUser = await User.create({
                email: emailLower,
                name: name.trim(),
                role: 'teacher',
                authProvider: 'local',
            });

            await UserRole.create({
                userId: newUser.id,
                role: 'teacher'
            });

            const signUpUrl = `${process.env.FRONTEND_URL || 'http://localhost:5173'}?page=signUp&email=${encodeURIComponent(emailLower)}`;
            await sendTeacherInvitationEmail({ name, email: emailLower, signUpUrl });

            return res.json({
                success: true,
                isNewUser: true,
                message: 'Teacher invitation created. User will receive an email to set their password during signup.'
            });
        }
    } catch (error) {
        console.error('Error assigning teacher role:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── ADMIN: REMOVE TEACHER ROLE ─────────────────────────────────────────────
router.post('/remove-teacher', verifyToken, async (req, res) => {
    try {
        if (req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only admins can remove teacher roles' });
        }

        const { userId } = req.body;
        const userIdNum = Number(userId);
        if (isNaN(userIdNum)) {
            return res.status(400).json({ message: 'Valid User ID is required' });
        }

        const user = await User.findByPk(userIdNum);
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        await UserRole.destroy({
            where: { userId: userIdNum, role: 'teacher' }
        });

        if (user.role === 'teacher') {
            user.role = 'user';
            await user.save();
        }

        await UserManagedClub.destroy({
            where: { userId: userIdNum }
        });

        broadcastToUser(String(user.id), 'user_updated', {
            action: 'remove-teacher',
            role: user.role,
        });

        res.json({ message: 'Teacher role removed successfully' });
    } catch (error) {
        console.error('Error removing teacher role:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── TEACHER: GET MANAGED CLUBS ─────────────────────────────────────────────
router.get('/teacher/clubs', verifyToken, async (req, res) => {
    try {
        const isTeacher = req.user.role === 'teacher' || (req.user.roles && req.user.roles.includes('teacher'));
        if (!isTeacher && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only teachers can access this endpoint' });
        }

        const userIdNum = Number(req.user.id);
        const user = await User.findByPk(userIdNum, {
            include: [{ model: Club, as: 'managedClubsList' }]
        });

        if (!user) return res.status(404).json({ message: 'User not found' });
        res.json(user.managedClubsList || []);
    } catch (error) {
        console.error('Error fetching teacher clubs:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── TEACHER: ADD CLUB TO MANAGED LIST ──────────────────────────────────────
router.post('/teacher/clubs', verifyToken, async (req, res) => {
    try {
        const isTeacher = req.user.role === 'teacher' || (req.user.roles && req.user.roles.includes('teacher'));
        if (!isTeacher && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only teachers can access this endpoint' });
        }

        const { clubId } = req.body;
        const clubIdNum = Number(clubId);
        if (isNaN(clubIdNum)) {
            return res.status(400).json({ message: 'Valid Club ID is required' });
        }

        const club = await Club.findByPk(clubIdNum);
        if (!club) {
            return res.status(404).json({ message: 'Club not found' });
        }

        const userIdNum = Number(req.user.id);
        await UserManagedClub.findOrCreate({
            where: { userId: userIdNum, clubId: clubIdNum }
        });

        const managed = await UserManagedClub.findAll({
            where: { userId: userIdNum },
            attributes: ['clubId'],
            raw: true
        });

        res.json({ message: 'Club added to managed list', managedClubs: managed.map(m => String(m.clubId)) });
    } catch (error) {
        console.error('Error adding club to teacher:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── TEACHER: REMOVE CLUB FROM MANAGED LIST ─────────────────────────────────
router.delete('/teacher/clubs/:clubId', verifyToken, async (req, res) => {
    try {
        const isTeacher = req.user.role === 'teacher' || (req.user.roles && req.user.roles.includes('teacher'));
        if (!isTeacher && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only teachers can access this endpoint' });
        }

        const userIdNum = Number(req.user.id);
        const clubIdNum = Number(req.params.clubId);

        if (!isNaN(userIdNum) && !isNaN(clubIdNum)) {
            await UserManagedClub.destroy({
                where: { userId: userIdNum, clubId: clubIdNum }
            });
        }

        const managed = await UserManagedClub.findAll({
            where: { userId: userIdNum },
            attributes: ['clubId'],
            raw: true
        });

        res.json({ message: 'Club removed from managed list', managedClubs: managed.map(m => String(m.clubId)) });
    } catch (error) {
        console.error('Error removing club from teacher:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── TEACHER & ADVISOR: GET EVENT REPORTS ───────────────────────────────────
router.get('/teacher/reports', verifyToken, async (req, res) => {
    try {
        const userIdNum = Number(req.user.id);
        const userRole = req.user.role;
        const userRoles = req.user.roles || [];

        const isTeacher = userRole === 'teacher' || userRoles.includes('teacher');
        const isAdvisor = userRole === 'advisor' || userRoles.includes('advisor');
        const isAdmin = userRole === 'admin';

        if (!isTeacher && !isAdvisor && !isAdmin) {
            return res.status(403).json({ message: 'Only teachers, advisors, or admins can access this endpoint' });
        }

        const user = await User.findByPk(userIdNum, {
            include: [{ model: Club, as: 'managedClubsList' }]
        });
        if (!user) return res.status(404).json({ message: 'User not found' });

        const queryWhere = {
            type: 'event',
            reportUrl: { [Op.ne]: null }
        };

        if (!isAdmin) {
            const accessibleClubIds = new Set();

            if (isTeacher && user.managedClubsList) {
                user.managedClubsList.forEach(c => accessibleClubIds.add(Number(c.id)));
            }

            if (isAdvisor) {
                const advisorMemberships = await ClubMember.findAll({
                    where: {
                        [Op.or]: [
                            { userId: userIdNum },
                            { email: user.email }
                        ],
                        role: { [Op.like]: '%advisor%' }
                    },
                    attributes: ['clubId'],
                    raw: true
                });
                advisorMemberships.forEach(m => accessibleClubIds.add(Number(m.clubId)));
            }

            const accessibleArr = Array.from(accessibleClubIds);
            if (accessibleArr.length === 0) {
                return res.json([]);
            }
            queryWhere.clubId = accessibleArr;
        }

        const events = await Post.findAll({
            where: queryWhere,
            order: [['reportSubmittedAt', 'DESC']]
        });

        const reports = events.map(event => ({
            id: String(event.id),
            eventId: String(event.id),
            eventTitle: event.title,
            eventDate: event.date,
            clubId: String(event.clubId),
            clubName: event.clubName,
            reportUrl: event.reportUrl,
            reportFilename: event.reportFilename,
            reportSubmittedBy: event.reportSubmittedBy ? String(event.reportSubmittedBy) : null,
            reportSubmittedByName: event.reportSubmittedByName,
            reportSubmittedAt: event.reportSubmittedAt,
        }));

        res.json(reports);
    } catch (error) {
        console.error('Error fetching reports:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── ADMIN: DELETE USER / TEACHER ───────────────────────────────────────────
router.delete('/:id', verifyToken, async (req, res) => {
    try {
        const isAdmin = req.user.role === 'admin' || (Array.isArray(req.user.roles) && req.user.roles.includes('admin'));
        if (!isAdmin) {
            return res.status(403).json({ message: 'Only admins can delete users/teachers' });
        }

        const userIdNum = Number(req.params.id);
        if (isNaN(userIdNum)) {
            return res.status(404).json({ message: 'User not found' });
        }

        const userToDelete = await User.findByPk(userIdNum);
        if (!userToDelete) {
            return res.status(404).json({ message: 'User not found' });
        }

        const userEmail = userToDelete.email;
        const profileImage = userToDelete.profileImage;

        // Cascade purge profile image from Cloudinary
        if (profileImage) {
            const parsed = parseCloudinaryUrl(profileImage);
            if (parsed) deleteAsset(parsed.publicId, parsed.resourceType).catch(() => {});
        }

        // Delete user (FK cascades will automatically clean up roles, tokens, likes, etc.)
        await userToDelete.destroy();

        // Also clean up any unlinked memberships that had this email
        await ClubMember.destroy({
            where: { email: userEmail }
        });

        res.json({ message: 'Teacher/User deleted successfully' });
    } catch (error) {
        console.error('[CRITICAL] Error deleting user/teacher:', error);
        res.status(500).json({ message: 'Server error', error: error.message });
    }
});

export default router;
