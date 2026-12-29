import express from 'express';
import { Op } from 'sequelize';
import sequelize from '../db/connection.js';
import {
    Club,
    ClubDepartment,
    ClubMember,
    ClubMessage,
    Post,
    User,
    UserRole
} from '../models/index.js';
import {
    verifySuperAdmin,
    verifyClubOfficer,
    verifyClubDetailsOfficer,
    verifyClubMember,
    verifyMemberManagementOfficer
} from '../middleware/auth.js';
import { sendClubInvitationEmail } from '../services/emailService.js';
import { sendPushToClubMembers } from '../services/pushService.js';
import { broadcastToUser, broadcastToClub } from '../services/sseService.js';
import { emitClubUpdated, emitClubMembersUpdated } from '../services/realtimeService.js';
import { deletePostAssets, deleteAsset, parseCloudinaryUrl } from '../services/cloudinaryService.js';

const router = express.Router();

function escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Recalculate and synchronize a user's global role and roles array
 * based on all their active club memberships and assigned officer slots.
 */
async function syncUserRolesAndContext(userIdOrEmail, transaction = null) {
    if (!userIdOrEmail) return null;

    const userWhere = typeof userIdOrEmail === 'number' || /^\d+$/.test(String(userIdOrEmail))
        ? { id: Number(userIdOrEmail) }
        : { email: String(userIdOrEmail).toLowerCase().trim() };

    const user = await User.findOne({
        where: userWhere,
        include: [{ model: UserRole, as: 'userRoles' }],
        transaction
    });

    if (!user || user.role === 'admin') return user;

    // Find all active memberships for this user
    const memberships = await ClubMember.findAll({
        where: {
            [Op.or]: [
                { userId: String(user.id) },
                { email: user.email }
            ],
            isCurrent: true
        },
        transaction
    });

    const newRoles = new Set();
    // Preserve existing admin/teacher roles
    const userRolesArray = Array.isArray(user.roles) ? user.roles : (user.userRoles ? user.userRoles.map(r => r.role) : []);
    if (userRolesArray.includes('teacher') || user.role === 'teacher') newRoles.add('teacher');

    let primaryRole = newRoles.has('teacher') ? 'teacher' : 'user';

    if (memberships.length > 0) {
        newRoles.add('club-member');
        primaryRole = primaryRole === 'teacher' ? 'teacher' : 'club-member';

        const rolesList = memberships.map(m => (m.role || '').toLowerCase());
        const permList = memberships.map(m => (m.permissionRole || '').toLowerCase());

        const hasAdvisor = rolesList.includes('advisor') || permList.includes('advisor');
        const hasPresident = rolesList.includes('president') || permList.includes('president');
        const hasTreasurer = rolesList.includes('treasurer') || permList.includes('treasurer');
        const hasSecretary = rolesList.includes('secretary') || permList.includes('secretary');

        if (hasAdvisor) newRoles.add('advisor');
        if (hasPresident) newRoles.add('president');
        if (hasTreasurer) newRoles.add('treasurer');
        if (hasSecretary) newRoles.add('club-secretary');

        // Order of precedence for primary role: teacher > advisor > president > treasurer > club-secretary > club-member > user
        if (primaryRole !== 'teacher') {
            if (hasAdvisor) primaryRole = 'advisor';
            else if (hasPresident) primaryRole = 'president';
            else if (hasTreasurer) primaryRole = 'treasurer';
            else if (hasSecretary) primaryRole = 'club-secretary';
            else primaryRole = 'club-member';
        }
    }

    const updatedRolesArray = Array.from(newRoles);
    user.role = primaryRole;
    user.roles = updatedRolesArray;

    // Update club context
    if (memberships.length > 0) {
        // Find if current clubId is still valid, else assign first active membership club
        const stillInCurrentClub = memberships.some(m => String(m.clubId) === String(user.clubId));
        if (!stillInCurrentClub) {
            const firstClub = await Club.findByPk(memberships[0].clubId, { transaction });
            user.clubId = firstClub ? String(firstClub.id) : null;
            user.clubName = firstClub ? firstClub.name : null;
        }
    } else {
        user.clubId = null;
        user.clubName = null;
    }

    await user.save({ transaction });

    // Sync normalized user_roles table
    await UserRole.destroy({ where: { userId: user.id }, transaction });
    if (updatedRolesArray.length > 0) {
        await UserRole.bulkCreate(
            updatedRolesArray.map(r => ({ userId: user.id, role: r })),
            { transaction }
        );
    }

    return user;
}

// ==================== CLUB CRUD ====================

// Get all clubs
router.get('/', async (req, res) => {
    try {
        const clubs = await Club.findAll({
            include: [{ model: ClubDepartment, as: 'clubDepartments' }],
            order: [['name', 'ASC']]
        });
        res.json(clubs);
    } catch (error) {
        console.error('Get all clubs error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Get all officers across all clubs in one shot (for Admin & leadership dashboards)
router.get('/all/officers', async (req, res) => {
    try {
        const officers = await ClubMember.findAll({
            where: {
                role: {
                    [Op.in]: ['Secretary', 'President', 'Treasurer', 'secretary', 'president', 'treasurer', 'Advisor', 'advisor']
                },
                isCurrent: true
            },
            attributes: ['id', 'clubId', 'name', 'email', 'role', 'boardType', 'userId']
        });
        res.json(officers);
    } catch (error) {
        console.error('Get all officers error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Get single club
router.get('/:id', async (req, res) => {
    try {
        let club = null;
        if (/^\d+$/.test(req.params.id)) {
            club = await Club.findByPk(req.params.id, {
                include: [{ model: ClubDepartment, as: 'clubDepartments' }]
            });
        }

        if (!club) {
            club = await Club.findOne({
                where: { slug: req.params.id },
                include: [{ model: ClubDepartment, as: 'clubDepartments' }]
            });
        }

        if (!club) return res.status(404).json({ message: 'Club not found' });
        res.json(club);
    } catch (error) {
        console.error('Get single club error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Create club (Protected - Super Admin Only)
router.post('/', verifySuperAdmin, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const clubData = {
            name: req.body.name,
            slug: req.body.slug,
            description: req.body.description || '',
            fullForm: req.body.fullForm || '',
            whatsappUrl: req.body.whatsappUrl || '',
            instagramUrl: req.body.instagramUrl || '',
            linkedinUrl: req.body.linkedinUrl || '',
            websiteUrl: req.body.websiteUrl || '',
            image: req.body.image || '',
            category: req.body.category || 'technical',
            secretaryEmail: req.body.secretaryEmail || null,
            secretaryId: req.body.secretaryId || null,
            presidentEmail: req.body.presidentEmail || null,
            presidentId: req.body.presidentId || null,
            treasurerEmail: req.body.treasurerEmail || null,
            treasurerId: req.body.treasurerId || null,
            advisorEmail: req.body.advisorEmail || null,
            advisorId: req.body.advisorId || null,
            advisorName: req.body.advisorName || '',
            currentTerm: req.body.currentTerm || '2025-2026',
            members: 0
        };

        const newClub = await Club.create(clubData, { transaction: t });

        // Save departments if present
        if (Array.isArray(req.body.departments) && req.body.departments.length > 0) {
            await ClubDepartment.bulkCreate(
                req.body.departments.map(d => ({
                    clubId: newClub.id,
                    department: typeof d === 'string' ? d.trim() : String(d)
                })),
                { transaction: t }
            );
        }

        // Auto-create ClubMember records for officers
        const officerRoles = [
            { email: req.body.secretaryEmail, role: 'Secretary', name: req.body.secretaryName },
            { email: req.body.presidentEmail, role: 'President', name: req.body.presidentName },
            { email: req.body.treasurerEmail, role: 'Treasurer', name: req.body.treasurerName },
            { email: req.body.advisorEmail, role: 'Advisor', name: req.body.advisorName },
        ];

        for (const officer of officerRoles) {
            if (officer.email) {
                const normEmail = officer.email.toLowerCase().trim();
                const existing = await ClubMember.findOne({
                    where: { clubId: newClub.id, email: normEmail },
                    transaction: t
                });

                const existingUser = await User.findOne({
                    where: { email: normEmail },
                    transaction: t
                });

                if (!existing) {
                    await ClubMember.create({
                        clubId: newClub.id,
                        name: existingUser?.name || officer.name || officer.role,
                        email: normEmail,
                        role: officer.role,
                        boardType: 'main',
                        userId: existingUser ? String(existingUser.id) : null,
                        termYear: newClub.currentTerm,
                        isCurrent: true,
                        joinedAt: new Date()
                    }, { transaction: t });
                }

                if (existingUser) {
                    await syncUserRolesAndContext(existingUser.id, t);
                }
            }
        }

        const count = await ClubMember.count({ where: { clubId: newClub.id, isCurrent: true }, transaction: t });
        await newClub.update({ members: count }, { transaction: t });

        await t.commit();

        const createdClub = await Club.findByPk(newClub.id, {
            include: [{ model: ClubDepartment, as: 'clubDepartments' }]
        });

        emitClubUpdated(createdClub);
        res.status(201).json(createdClub);
    } catch (error) {
        if (t && !t.finished) {
            await t.rollback();
        }
        console.error('Create club error:', error);
        res.status(500).json({ message: error.message || 'Server error' });
    }
});

// Update club (Protected - Club Details Officer or Super Admin)
router.put('/:id', verifyClubDetailsOfficer, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const baseUpdates = ['name', 'description', 'image', 'category', 'fullForm', 'whatsappUrl', 'instagramUrl', 'linkedinUrl', 'websiteUrl'];
        const adminUpdates = ['secretaryEmail', 'presidentEmail', 'treasurerEmail', 'advisorEmail',
            'secretaryId', 'presidentId', 'treasurerId', 'advisorId', 'advisorName'];

        const allowedUpdates = req.user.role === 'admin'
            ? [...baseUpdates, ...adminUpdates]
            : baseUpdates;

        const updates = {};
        allowedUpdates.forEach(field => {
            if (req.body[field] !== undefined) updates[field] = req.body[field];
        });

        const club = await Club.findByPk(req.params.id, {
            include: [{ model: ClubDepartment, as: 'clubDepartments' }],
            transaction: t
        });

        if (!club) {
            await t.rollback();
            return res.status(404).json({ message: 'Club not found' });
        }

        // Handle departments update if provided
        if (req.body.departments !== undefined && Array.isArray(req.body.departments)) {
            await ClubDepartment.destroy({ where: { clubId: club.id }, transaction: t });
            if (req.body.departments.length > 0) {
                await ClubDepartment.bulkCreate(
                    req.body.departments.map(d => ({
                        clubId: club.id,
                        department: typeof d === 'string' ? d.trim() : String(d)
                    })),
                    { transaction: t }
                );
            }
        }

        // Handle Officer Removal (Offboarding)
        const officerFields = [
            { emailField: 'secretaryEmail', role: 'Secretary' },
            { emailField: 'presidentEmail', role: 'President' },
            { emailField: 'treasurerEmail', role: 'Treasurer' },
            { emailField: 'advisorEmail', role: 'Advisor' },
        ];

        const affectedUsersToNotify = [];

        for (const officer of officerFields) {
            if (updates.hasOwnProperty(officer.emailField) && updates[officer.emailField] === null && club[officer.emailField]) {
                const oldEmail = club[officer.emailField].toLowerCase().trim();

                const clubMember = await ClubMember.findOne({
                    where: {
                        clubId: club.id,
                        email: oldEmail
                    },
                    transaction: t
                });

                if (clubMember && clubMember.role === officer.role) {
                    clubMember.role = 'Member';
                    clubMember.boardType = 'member';
                    await clubMember.save({ transaction: t });
                }

                const user = await syncUserRolesAndContext(oldEmail, t);
                if (user) {
                    affectedUsersToNotify.push({
                        userId: String(user.id),
                        event: 'user_updated',
                        data: { action: 'officer_demoted', clubId: String(club.id), role: user.role }
                    });
                }
            }
        }

        await club.update(updates, { transaction: t });

        // Auto-create/update ClubMember records when officer emails are updated
        for (const mapping of officerFields) {
            const email = req.body[mapping.emailField];
            if (email) {
                const normEmail = email.toLowerCase().trim();
                const existingUser = await User.findOne({
                    where: { email: normEmail },
                    transaction: t
                });

                const existing = await ClubMember.findOne({
                    where: { clubId: club.id, email: normEmail },
                    transaction: t
                });

                if (!existing) {
                    await ClubMember.create({
                        clubId: club.id,
                        name: existingUser?.name || mapping.role,
                        email: normEmail,
                        role: mapping.role,
                        boardType: 'main',
                        userId: existingUser ? String(existingUser.id) : null,
                        termYear: club.currentTerm,
                        isCurrent: true,
                        joinedAt: new Date()
                    }, { transaction: t });
                } else if (existing.role !== mapping.role) {
                    existing.role = mapping.role;
                    existing.boardType = 'main';
                    await existing.save({ transaction: t });
                }

                if (existingUser) {
                    const user = await syncUserRolesAndContext(existingUser.id, t);
                    if (user) {
                        affectedUsersToNotify.push({
                            userId: String(user.id),
                            event: 'user_updated',
                            data: { action: 'officer_promoted', clubId: String(club.id), role: user.role }
                        });
                    }
                }
            }
        }

        const count = await ClubMember.count({ where: { clubId: club.id, isCurrent: true }, transaction: t });
        await club.update({ members: count }, { transaction: t });

        await t.commit();

        const updatedClub = await Club.findByPk(club.id, {
            include: [{ model: ClubDepartment, as: 'clubDepartments' }]
        });

        // Dispatch notifications & SSE
        for (const n of affectedUsersToNotify) {
            broadcastToUser(n.userId, n.event, n.data);
        }
        emitClubUpdated(updatedClub);

        res.json(updatedClub);
    } catch (error) {
        await t.rollback();
        console.error('Update club error:', error);
        res.status(500).json({ message: error.message || 'Server error' });
    }
});

// Delete club (Protected - Super Admin Only)
router.delete('/:id', verifySuperAdmin, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const club = await Club.findByPk(req.params.id, { transaction: t });
        if (!club) {
            await t.rollback();
            return res.status(404).json({ message: 'Club not found' });
        }

        // Demote Officers
        const officerIds = [
            club.secretaryId,
            club.presidentId,
            club.treasurerId,
            club.advisorId
        ].filter(id => id && /^\d+$/.test(String(id)));

        if (officerIds.length > 0) {
            await User.update(
                { role: 'user', clubId: null, clubName: null },
                { where: { id: { [Op.in]: officerIds.map(Number) }, role: { [Op.ne]: 'admin' } }, transaction: t }
            );
        }

        // Cascade purge Cloudinary media for all posts belonging to this club & club logo
        const clubPosts = await Post.findAll({ where: { clubId: club.id }, transaction: t });
        for (const p of clubPosts) {
            deletePostAssets(p).catch(() => {});
        }
        if (club.image) {
            const parsedLogo = parseCloudinaryUrl(club.image);
            if (parsedLogo) deleteAsset(parsedLogo.publicId, parsedLogo.resourceType).catch(() => {});
        }

        // Delete related data
        await Post.destroy({ where: { clubId: club.id }, transaction: t });
        await ClubMember.destroy({ where: { clubId: club.id }, transaction: t });
        await ClubMessage.destroy({ where: { clubId: club.id }, transaction: t });
        await ClubDepartment.destroy({ where: { clubId: club.id }, transaction: t });

        // Delete club
        await club.destroy({ transaction: t });

        await t.commit();
        res.json({ message: 'Club and associated data deleted' });
    } catch (error) {
        await t.rollback();
        console.error('Delete club error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ==================== MEMBER ROUTES ====================

// GET members for a club
router.get('/:id/members', async (req, res) => {
    try {
        const { termYear, isCurrent } = req.query;
        const whereClause = { clubId: req.params.id };

        if (termYear) {
            whereClause.termYear = termYear;
        } else if (isCurrent !== undefined) {
            whereClause.isCurrent = isCurrent === 'true';
        } else {
            const activeCount = await ClubMember.count({ where: { clubId: req.params.id, isCurrent: true } });
            if (activeCount > 0) {
                whereClause.isCurrent = true;
            }
        }

        const page = parseInt(req.query.page, 10);
        const limit = parseInt(req.query.limit, 10);
        const options = {
            where: whereClause,
            order: [['name', 'ASC']]
        };

        if (!isNaN(page) && !isNaN(limit) && page > 0 && limit > 0) {
            options.offset = (page - 1) * limit;
            options.limit = limit;
        } else if (!isNaN(limit) && limit > 0) {
            options.limit = limit;
        } else {
            options.limit = 100;
        }

        const members = await ClubMember.findAll(options);

        // Enhance with latest User profileImage and name
        const enhancedMembers = await Promise.all(members.map(async (m) => {
            const memberObj = m.toJSON();
            let user = null;

            if (memberObj.userId && /^\d+$/.test(String(memberObj.userId))) {
                user = await User.findByPk(Number(memberObj.userId), { attributes: ['profileImage', 'name'] });
            }

            if (!user && memberObj.email) {
                user = await User.findOne({
                    where: { email: memberObj.email.toLowerCase().trim() },
                    attributes: ['profileImage', 'name']
                });
            }

            let displayName = memberObj.name;
            if (user && user.name && user.name.trim() !== '') {
                displayName = user.name;
            }

            return {
                ...memberObj,
                name: displayName,
                profileImage: user?.profileImage || memberObj.profileImage || ''
            };
        }));

        res.json(enhancedMembers);
    } catch (error) {
        console.error('Get members error:', error);
        res.status(500).json({ message: error.message });
    }
});

// GET distinct academic terms available for a club
router.get('/:id/terms', async (req, res) => {
    try {
        const members = await ClubMember.findAll({
            where: { clubId: req.params.id },
            attributes: ['termYear'],
            group: ['termYear']
        });
        const terms = members.map(m => m.termYear).filter(Boolean);
        const club = await Club.findByPk(req.params.id);
        const currentTerm = club?.currentTerm || '2025-2026';

        const allTerms = [...new Set([currentTerm, ...terms])].sort().reverse();
        res.json({ currentTerm, terms: allTerms });
    } catch (error) {
        console.error('Get club terms error:', error);
        res.status(500).json({ message: error.message });
    }
});

// POST Annual Board Handover
router.post('/:id/handover', verifyMemberManagementOfficer, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const { newTermYear, newPresidentEmail, newSecretaryEmail, newTreasurerEmail, newPresidentRoleTitle } = req.body;
        const clubId = req.params.id;

        if (!newTermYear || !newPresidentEmail) {
            await t.rollback();
            return res.status(400).json({ message: 'New academic term and new President email are required.' });
        }

        const club = await Club.findByPk(clubId, {
            include: [{ model: ClubDepartment, as: 'clubDepartments' }],
            transaction: t
        });
        if (!club) {
            await t.rollback();
            return res.status(404).json({ message: 'Club not found' });
        }

        // Fetch old active members BEFORE archiving
        const oldActiveMembers = await ClubMember.findAll({
            where: { clubId, isCurrent: true },
            transaction: t
        });

        // Archive current active members
        await ClubMember.update(
            { isCurrent: false },
            { where: { clubId, isCurrent: true }, transaction: t }
        );

        // Update club
        const clubUpdates = {
            currentTerm: newTermYear.trim(),
            presidentEmail: newPresidentEmail.trim()
        };
        if (newSecretaryEmail) clubUpdates.secretaryEmail = newSecretaryEmail.trim();
        if (newTreasurerEmail) clubUpdates.treasurerEmail = newTreasurerEmail.trim();

        await club.update(clubUpdates, { transaction: t });

        // Create new active ClubMember entries for new President & Officers
        const presidentRoleTitle = newPresidentRoleTitle || 'President';
        const newOfficers = [
            { email: newPresidentEmail.trim(), role: presidentRoleTitle, boardType: 'main' },
        ];
        if (newSecretaryEmail) newOfficers.push({ email: newSecretaryEmail.trim(), role: 'Secretary', boardType: 'main' });
        if (newTreasurerEmail) newOfficers.push({ email: newTreasurerEmail.trim(), role: 'Treasurer', boardType: 'main' });

        const usersToNotify = [];

        for (const officer of newOfficers) {
            const normEmail = officer.email.toLowerCase();
            const existingUser = await User.findOne({ where: { email: normEmail }, transaction: t });

            await ClubMember.create({
                clubId,
                name: existingUser?.name || officer.role,
                email: normEmail,
                role: officer.role,
                boardType: officer.boardType,
                userId: existingUser ? String(existingUser.id) : null,
                termYear: newTermYear.trim(),
                isCurrent: true,
                joinedAt: new Date()
            }, { transaction: t });

            if (existingUser) {
                const u = await syncUserRolesAndContext(existingUser.id, t);
                if (u) {
                    usersToNotify.push({
                        userId: String(u.id),
                        data: { action: 'handover_promoted', clubId, role: u.role }
                    });
                }
            }
        }

        const count = await ClubMember.count({ where: { clubId, isCurrent: true }, transaction: t });
        await club.update({ members: count }, { transaction: t });

        // Clean up global roles of ALL old members
        for (const oldMember of oldActiveMembers) {
            if (!oldMember.email) continue;
            const u = await syncUserRolesAndContext(oldMember.email, t);
            if (u) {
                usersToNotify.push({
                    userId: String(u.id),
                    data: { action: 'handover_updated', role: u.role }
                });
            }
        }

        await t.commit();

        const updatedClub = await Club.findByPk(clubId, {
            include: [{ model: ClubDepartment, as: 'clubDepartments' }]
        });

        // Broadcast notifications & SSE
        for (const item of usersToNotify) {
            broadcastToUser(item.userId, 'user_updated', item.data);
        }
        emitClubUpdated(updatedClub);

        res.json({ success: true, club: updatedClub, message: `Successfully transitioned to ${newTermYear}!` });
    } catch (error) {
        await t.rollback();
        console.error('Handover error:', error);
        res.status(500).json({ message: error.message });
    }
});

// POST Bulk Promote / Import Members from Previous Term
router.post('/:id/members/promote', verifyMemberManagementOfficer, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const { members, targetTermYear } = req.body;
        const clubId = req.params.id;

        if (!Array.isArray(members) || members.length === 0) {
            await t.rollback();
            return res.status(400).json({ message: 'No members provided for promotion.' });
        }

        const club = await Club.findByPk(clubId, { transaction: t });
        if (!club) {
            await t.rollback();
            return res.status(404).json({ message: 'Club not found' });
        }

        const termToUse = targetTermYear || club.currentTerm || '2026-2027';
        const results = [];

        for (const item of members) {
            const { email, name, newRole, newBoardType, newAcademicYear } = item;
            if (!email) continue;

            const normEmail = email.toLowerCase().trim();
            const existingUser = await User.findOne({ where: { email: normEmail }, transaction: t });

            let memberDoc = await ClubMember.findOne({
                where: { clubId, email: normEmail, termYear: termToUse },
                transaction: t
            });

            if (!memberDoc) {
                memberDoc = await ClubMember.create({
                    clubId,
                    name: name || existingUser?.name || 'Member',
                    email: normEmail,
                    role: newRole || 'Member',
                    boardType: newBoardType || 'executive',
                    academicYear: newAcademicYear || 'TY',
                    userId: existingUser ? String(existingUser.id) : null,
                    termYear: termToUse,
                    isCurrent: true,
                    joinedAt: new Date()
                }, { transaction: t });
            } else {
                memberDoc.role = newRole || memberDoc.role;
                memberDoc.boardType = newBoardType || memberDoc.boardType;
                if (newAcademicYear) memberDoc.academicYear = newAcademicYear;
                memberDoc.isCurrent = true;
                await memberDoc.save({ transaction: t });
            }
            results.push(memberDoc);
        }

        const count = await ClubMember.count({ where: { clubId, isCurrent: true }, transaction: t });
        await club.update({ members: count }, { transaction: t });

        await t.commit();

        emitClubMembersUpdated(clubId);
        for (const resItem of results) {
            if (resItem.userId) {
                broadcastToUser(String(resItem.userId), 'user_updated', { action: 'member_promoted', clubId });
            }
        }

        res.json({ success: true, count: results.length, members: results });
    } catch (error) {
        await t.rollback();
        console.error('Promote members error:', error);
        res.status(500).json({ message: error.message });
    }
});

// Add member to club (Protected - Member Management Officer)
router.post('/:id/members', verifyMemberManagementOfficer, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const { name, email, role, userId, boardType, academicYear, joinedAt, permissionRole } = req.body;
        const clubId = req.params.id;
        const normEmail = (email || '').toLowerCase().trim();

        // Role Verification: Only President/Admin can add Secretary or Treasurer to Main Board
        const targetRoleLower = (role || '').toLowerCase();
        const targetPermLower = (permissionRole || '').toLowerCase();
        const isSecOrTreas = ['secretary', 'treasurer'].includes(targetRoleLower) || ['secretary', 'treasurer'].includes(targetPermLower);

        if (boardType === 'main' && isSecOrTreas) {
            const club = await Club.findByPk(clubId, { transaction: t });
            const userEmailLower = req.user.email?.toLowerCase();
            const isDirectPres = club?.presidentEmail?.toLowerCase() === userEmailLower;
            const isMemberPres = await ClubMember.findOne({
                where: {
                    clubId,
                    [Op.or]: [
                        { userId: String(req.user.id) },
                        { email: userEmailLower }
                    ],
                    isCurrent: true,
                    boardType: 'main',
                    [Op.or]: [
                        { role: { [Op.in]: ['President', 'president'] } },
                        { permissionRole: 'president' }
                    ]
                },
                transaction: t
            });
            const isAdmin = req.user.role === 'admin' || req.user.roles?.includes('admin');

            if (!isAdmin && !isDirectPres && !isMemberPres) {
                await t.rollback();
                return res.status(403).json({ message: 'Only Presidents and Admins can assign Secretary or Treasurer roles.' });
            }
        }

        const existing = await ClubMember.findOne({
            where: { clubId, email: normEmail },
            transaction: t
        });
        if (existing) {
            await t.rollback();
            return res.status(400).json({ message: 'Member already exists in this club' });
        }

        const club = await Club.findByPk(clubId, { transaction: t });

        const validBoardTypes = ['main', 'executive', 'member'];
        const normalizedBoardType = validBoardTypes.includes(boardType) ? boardType : 'member';

        const newMember = await ClubMember.create({
            clubId,
            name,
            email: normEmail,
            role: role || 'Member',
            boardType: normalizedBoardType,
            userId: userId ? String(userId) : null,
            academicYear: academicYear || '',
            joinedAt: joinedAt || new Date(),
            permissionRole: permissionRole || null,
            termYear: club?.currentTerm || '2025-2026',
            isCurrent: true
        }, { transaction: t });

        let existingUser = null;
        if (userId && /^\d+$/.test(String(userId))) {
            existingUser = await User.findByPk(Number(userId), { transaction: t });
        } else if (normEmail) {
            existingUser = await User.findOne({ where: { email: normEmail }, transaction: t });
        }

        if (existingUser) {
            await syncUserRolesAndContext(existingUser.id, t);
        }

        const count = await ClubMember.count({ where: { clubId, isCurrent: true }, transaction: t });
        if (club) {
            await club.update({ members: count }, { transaction: t });
        }

        await t.commit();

        // Send invitation email if user doesn't exist
        if (!existingUser && !req.body.suppressEmail) {
            (async () => {
                try {
                    const c = await Club.findByPk(clubId);
                    const signUpUrl = `${process.env.FRONTEND_URL}?page=signUp&email=${encodeURIComponent(normEmail)}`;
                    await sendClubInvitationEmail({
                        name,
                        email: normEmail,
                        role: role || 'Member',
                        clubName: c?.name || 'a club',
                        signUpUrl
                    });
                } catch (emailError) {
                    console.error('❌ Error sending invitation email:', emailError);
                }
            })();
        }

        if (existingUser) {
            broadcastToUser(String(existingUser.id), 'user_updated', {
                action: 'member_added',
                clubId,
                role: existingUser.role
            });
        }
        emitClubMembersUpdated(clubId);

        res.status(201).json(newMember);
    } catch (error) {
        await t.rollback();
        console.error('Add member error:', error);
        res.status(500).json({ message: error.message });
    }
});

// Update member (Protected - Member Management Officer)
router.put('/:id/members/:memberId', verifyMemberManagementOfficer, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const { name, email, role, academicYear, joinedAt, boardType, permissionRole } = req.body;
        const normEmail = email ? email.toLowerCase().trim() : undefined;

        // Role Verification: Only President/Admin can assign Secretary or Treasurer to Main Board
        const targetRoleLower = (role || '').toLowerCase();
        const targetPermLower = (permissionRole || '').toLowerCase();
        const isSecOrTreas = ['secretary', 'treasurer'].includes(targetRoleLower) || ['secretary', 'treasurer'].includes(targetPermLower);

        if (boardType === 'main' && isSecOrTreas) {
            const club = await Club.findByPk(req.params.id, { transaction: t });
            const userEmailLower = req.user.email?.toLowerCase();
            const isDirectPres = club?.presidentEmail?.toLowerCase() === userEmailLower;
            const isMemberPres = await ClubMember.findOne({
                where: {
                    clubId: req.params.id,
                    [Op.or]: [
                        { userId: String(req.user.id) },
                        { email: userEmailLower }
                    ],
                    isCurrent: true,
                    boardType: 'main',
                    [Op.or]: [
                        { role: { [Op.in]: ['President', 'president'] } },
                        { permissionRole: 'president' }
                    ]
                },
                transaction: t
            });
            const isAdmin = req.user.role === 'admin' || req.user.roles?.includes('admin');

            if (!isAdmin && !isDirectPres && !isMemberPres) {
                await t.rollback();
                return res.status(403).json({ message: 'Only Presidents and Admins can assign Secretary or Treasurer roles.' });
            }
        }

        const member = await ClubMember.findByPk(req.params.memberId, { transaction: t });
        if (!member) {
            await t.rollback();
            return res.status(404).json({ message: 'Member not found' });
        }

        const updateData = {};
        if (name !== undefined) updateData.name = name;
        if (normEmail !== undefined) updateData.email = normEmail;
        if (role !== undefined) updateData.role = role;
        if (academicYear !== undefined) updateData.academicYear = academicYear;
        if (joinedAt !== undefined) updateData.joinedAt = joinedAt;
        if (boardType !== undefined) updateData.boardType = boardType;
        if (permissionRole !== undefined) updateData.permissionRole = permissionRole || null;

        await member.update(updateData, { transaction: t });

        // Update member count
        const count = await ClubMember.count({ where: { clubId: req.params.id, isCurrent: true }, transaction: t });
        await Club.update({ members: count }, { where: { id: req.params.id }, transaction: t });

        // Global role sync
        const user = await syncUserRolesAndContext(member.userId || member.email, t);

        await t.commit();

        if (user) {
            broadcastToUser(String(user.id), 'user_updated', {
                action: 'member_updated',
                clubId: req.params.id,
                role: user.role
            });
        }
        emitClubMembersUpdated(req.params.id);

        res.json(member);
    } catch (error) {
        await t.rollback();
        console.error('Update member error:', error);
        res.status(500).json({ message: error.message });
    }
});

// Remove member (Protected - Member Management Officer)
router.delete('/:id/members/:memberId', verifyMemberManagementOfficer, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const memberToDelete = await ClubMember.findByPk(req.params.memberId, { transaction: t });
        if (!memberToDelete) {
            await t.rollback();
            return res.status(404).json({ message: 'Member not found' });
        }

        const memberEmail = memberToDelete.email;
        const memberRole = memberToDelete.role;

        // Authorization Guard: Only President or Super Admin can remove/demote President or Advisor
        const isTargetPresOrAdvisor = memberRole === 'President' ||
            memberRole === 'Advisor' ||
            memberToDelete.permissionRole === 'president' ||
            memberToDelete.permissionRole === 'advisor';

        if (isTargetPresOrAdvisor) {
            const isAdmin = req.user.role === 'admin' || req.user.roles?.includes('admin');
            const club = await Club.findByPk(req.params.id, { transaction: t });
            const userEmailLower = req.user.email?.toLowerCase();
            const isDirectPres = club?.presidentEmail?.toLowerCase() === userEmailLower;
            const isMemberPres = await ClubMember.findOne({
                where: {
                    clubId: req.params.id,
                    [Op.or]: [
                        { userId: String(req.user.id) },
                        { email: userEmailLower }
                    ],
                    isCurrent: true,
                    boardType: 'main',
                    [Op.or]: [
                        { role: { [Op.in]: ['President', 'president'] } },
                        { permissionRole: 'president' }
                    ]
                },
                transaction: t
            });

            if (!isAdmin && !isDirectPres && !isMemberPres) {
                await t.rollback();
                return res.status(403).json({ message: 'Only the President or Admin can remove or demote the President or Advisor.' });
            }
        }

        // Logic Change: If President, demote to Member instead of deleting
        if (memberRole === 'President') {
            memberToDelete.role = 'Member';
            memberToDelete.boardType = 'member';
            memberToDelete.name = memberToDelete.name || 'Member';
            await memberToDelete.save({ transaction: t });
        } else {
            await memberToDelete.destroy({ transaction: t });
        }

        // Check and clear officer fields in Club if affected
        const club = await Club.findByPk(req.params.id, { transaction: t });
        if (club) {
            const updates = {};
            const isMatch = (e1, e2) => e1 && e2 && e1.toLowerCase() === e2.toLowerCase();

            if (isMatch(club.secretaryEmail, memberEmail)) {
                const anotherSec = await ClubMember.findOne({
                    where: { clubId: req.params.id, role: 'Secretary' },
                    transaction: t
                });
                updates.secretaryEmail = anotherSec ? anotherSec.email : null;
                updates.secretaryId = anotherSec ? anotherSec.userId : null;
            }
            if (isMatch(club.presidentEmail, memberEmail)) {
                const anotherPres = await ClubMember.findOne({
                    where: { clubId: req.params.id, role: { [Op.in]: ['President', 'president'] }, boardType: 'main' },
                    transaction: t
                });
                updates.presidentEmail = anotherPres ? anotherPres.email : null;
                updates.presidentId = anotherPres ? anotherPres.userId : null;
            }
            if (isMatch(club.treasurerEmail, memberEmail)) {
                const anotherTreas = await ClubMember.findOne({
                    where: { clubId: req.params.id, role: 'Treasurer' },
                    transaction: t
                });
                updates.treasurerEmail = anotherTreas ? anotherTreas.email : null;
                updates.treasurerId = anotherTreas ? anotherTreas.userId : null;
            }
            if (isMatch(club.advisorEmail, memberEmail)) {
                updates.advisorEmail = null;
                updates.advisorName = '';
                updates.advisorId = null;
            }

            if (Object.keys(updates).length > 0) {
                await club.update(updates, { transaction: t });
            }
        }

        // Recalculate user roles
        const user = await syncUserRolesAndContext(memberEmail, t);

        const count = await ClubMember.count({ where: { clubId: req.params.id, isCurrent: true }, transaction: t });
        if (club) {
            await club.update({ members: count }, { transaction: t });
        }

        await t.commit();

        if (user) {
            broadcastToUser(String(user.id), 'user_updated', {
                action: 'member_removed',
                clubId: req.params.id,
                role: user.role
            });
        }
        emitClubMembersUpdated(req.params.id);

        const message = memberRole === 'President' ? 'President demoted to member' : 'Member removed';
        res.json({ message });
    } catch (error) {
        await t.rollback();
        console.error('Remove member error:', error);
        res.status(500).json({ message: error.message });
    }
});

// ==================== MESSAGE ROUTES ====================

// GET messages for a club (Protected - Club Member Only)
router.get('/:id/messages', verifyClubMember, async (req, res) => {
    try {
        const messages = await ClubMessage.findAll({
            where: { clubId: req.params.id },
            order: [['createdAt', 'DESC']],
            limit: 50
        });
        res.json(messages);
    } catch (error) {
        console.error('Get club messages error:', error);
        res.status(500).json({ message: error.message });
    }
});

// Create club message (Protected - Club Officer)
router.post('/:id/messages', verifyClubOfficer, async (req, res) => {
    try {
        const { title, body } = req.body;
        const clubId = req.params.id;
        const userId = req.user.id;

        const dbUser = await User.findByPk(userId);
        const resolvedSenderName = dbUser ? dbUser.name : (req.user.name || 'Club Officer');

        let officerRole = null;
        if (req.user.role === 'admin') {
            officerRole = 'Admin';
        } else if (req.user.role === 'teacher') {
            officerRole = 'Teacher';
        } else if (req.user.role === 'advisor') {
            officerRole = 'Advisor';
        } else {
            const member = await ClubMember.findOne({
                where: {
                    clubId,
                    [Op.or]: [
                        { userId: String(userId) },
                        { email: (req.user.email || '').toLowerCase().trim() }
                    ]
                }
            });
            officerRole = member ? member.role : 'Officer';
        }

        const club = await Club.findByPk(clubId);
        if (!club) return res.status(404).json({ message: 'Club not found' });

        const newMessage = await ClubMessage.create({
            clubId,
            clubName: club.name,
            senderId: String(userId),
            senderName: resolvedSenderName,
            senderRole: officerRole,
            title,
            body
        });

        // Fire-and-forget FCM push to club members
        sendPushToClubMembers(
            clubId,
            `${club.name} • ${title}`,
            `${resolvedSenderName} (${officerRole}): ${body.substring(0, 80)}`,
            {
                type: 'club_message',
                action: 'new_club_message',
                clubId: String(clubId),
                messageId: String(newMessage.id)
            }
        ).catch(err => console.error('[FCM] Club message push error:', err));

        res.status(201).json(newMessage);
    } catch (error) {
        console.error('Create message error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

export default router;
