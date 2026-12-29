import express from 'express';
import PDFDocument from 'pdfkit';
import { Op } from 'sequelize';
import sequelize from '../db/connection.js';
import {
    Post,
    PostAttachment,
    EventRSVP,
    RsvpSessionAttendance,
    EventInterest,
    Club,
    ClubMember,
    Notification,
    Task,
    User
} from '../models/index.js';
import {
    verifyToken,
    verifyTokenOptional,
    verifyClubOfficer,
    verifyEventOfficer
} from '../middleware/auth.js';
import { sendEventUpdateEmail } from '../services/emailService.js';
import { sendPushToClubMembers, sendPushToUsers } from '../services/pushService.js';
import {
    emitPostCreated,
    emitPostUpdated,
    emitPostDeleted,
    emitCertificateReady
} from '../services/realtimeService.js';
import { deletePostAssets, purgeRemovedPostMedia } from '../services/cloudinaryService.js';

const router = express.Router();

function escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ==================== RSVP USER LOOKUP ====================

// Get user RSVPs by email (for viewing registered events and certificates)
router.get('/user/rsvps', verifyToken, async (req, res) => {
    try {
        const userEmail = (req.user.email || '').toLowerCase().trim();

        const rsvps = await EventRSVP.findAll({
            where: { email: userEmail },
            include: [{ model: RsvpSessionAttendance, as: 'sessionAttendances' }],
            order: [['rsvpedAt', 'DESC']]
        });

        res.json(rsvps);
    } catch (error) {
        console.error('Error fetching user RSVPs:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ==================== POSTS LIST & GET ====================

// GET all posts
router.get('/', verifyTokenOptional, async (req, res) => {
    try {
        const posts = await Post.findAll({
            include: [{ model: PostAttachment, as: 'attachmentsList' }],
            order: [['date', 'ASC']],
            limit: 60
        });

        let userMemberships = [];
        if (req.user) {
            userMemberships = await ClubMember.findAll({
                where: {
                    [Op.or]: [
                        { userId: String(req.user.id) },
                        { email: (req.user.email || '').toLowerCase().trim() }
                    ]
                }
            });
        }

        const filteredPosts = posts.reduce((acc, post) => {
            const postObj = post.toJSON();
            let canViewSensitive = false;
            let isMember = false;
            let isTYOfficer = false;
            const isAuthor = !!(req.user && postObj.authorId && String(postObj.authorId) === String(req.user.id));

            if (req.user) {
                const userRole = req.user.role || '';
                const userRoles = req.user.roles || [];
                const isTeacher = userRole === 'teacher' || userRoles.includes('teacher');
                const isAdvisor = userRole === 'advisor' || userRoles.includes('advisor');
                const isAdmin = userRole === 'admin' || userRoles.includes('admin');

                if (isAdmin || isTeacher || isAdvisor) {
                    canViewSensitive = true;
                    isMember = true;
                    if (isAdmin) isTYOfficer = true;
                } else {
                    const membership = userMemberships.find(m => String(m.clubId) === String(postObj.clubId));
                    if (membership) {
                        isMember = true;
                        canViewSensitive = true;
                        const roleLower = (membership.role || '').toLowerCase();
                        if (membership.boardType === 'main' && (
                            ['president', 'secretary'].includes(roleLower) ||
                            ['president', 'secretary'].includes((membership.permissionRole || '').toLowerCase())
                        )) {
                            isTYOfficer = true;
                        }
                    }
                }
            }

            // Drafts are ONLY visible to Admins, TY officers of this club, or the author who created the draft
            if (postObj.status === 'draft' && !isTYOfficer && !isAuthor && req.user?.role !== 'admin') {
                return acc;
            }

            if (!canViewSensitive) {
                delete postObj.budgetImage;
                delete postObj.budgetVerified;
                delete postObj.budgetVerifiedBy;
                delete postObj.budgetVerifiedAt;
                delete postObj.reportUrl;
                delete postObj.reportSubmittedByName;
                delete postObj.reportSubmittedAt;
                delete postObj.reportFilename;
            }

            if (postObj.type === 'service' && postObj.visibility === 'private' && !isMember) {
                return acc;
            }

            acc.push(postObj);
            return acc;
        }, []);

        res.json(filteredPosts);
    } catch (error) {
        console.error('Error fetching posts:', error);
        res.status(500).json({ message: error.message });
    }
});

// GET specific post
router.get('/:id', verifyTokenOptional, async (req, res) => {
    try {
        const post = await Post.findByPk(req.params.id, {
            include: [{ model: PostAttachment, as: 'attachmentsList' }]
        });
        if (!post) return res.status(404).json({ message: 'Post not found' });

        const rsvpCount = await EventRSVP.count({ where: { eventId: post.id } });
        const postObj = post.toJSON();
        postObj.rsvps = rsvpCount;

        // Draft protection for GET /:id: Only admin, author, or TY officer of the club can view
        if (postObj.status === 'draft') {
            const isAdmin = req.user?.role === 'admin';
            const isAuthor = !!(req.user && String(postObj.authorId) === String(req.user.id));
            let isTYOfficer = false;

            if (req.user && !isAdmin && !isAuthor) {
                const membership = await ClubMember.findOne({
                    where: {
                        clubId: postObj.clubId,
                        [Op.or]: [
                            { userId: String(req.user.id) },
                            { email: (req.user.email || '').toLowerCase().trim() }
                        ],
                        boardType: 'main',
                        [Op.or]: [
                            { role: { [Op.in]: ['Secretary', 'President', 'secretary', 'president'] } },
                            { permissionRole: { [Op.in]: ['president', 'secretary'] } }
                        ]
                    }
                });
                if (membership) isTYOfficer = true;
            }

            if (!isAdmin && !isAuthor && !isTYOfficer) {
                return res.status(404).json({ message: 'Post not found' });
            }
        }

        let canViewSensitive = false;
        let isMember = false;
        if (req.user) {
            const userRole = req.user.role || '';
            const userRoles = req.user.roles || [];
            const isTeacher = userRole === 'teacher' || userRoles.includes('teacher');
            const isAdvisor = userRole === 'advisor' || userRoles.includes('advisor');
            const isAdmin = userRole === 'admin' || userRoles.includes('admin');

            if (isAdmin || isTeacher || isAdvisor) {
                canViewSensitive = true;
                isMember = true;
            } else {
                const membership = await ClubMember.findOne({
                    where: {
                        clubId: postObj.clubId,
                        [Op.or]: [
                            { userId: String(req.user.id) },
                            { email: (req.user.email || '').toLowerCase().trim() }
                        ]
                    }
                });
                if (membership) {
                    isMember = true;
                    canViewSensitive = true;
                }
            }
        }

        if (postObj.type === 'service' && postObj.visibility === 'private' && !isMember) {
            return res.status(403).json({ message: 'This service is private to club members.' });
        }

        if (!canViewSensitive) {
            delete postObj.budgetImage;
            delete postObj.budgetVerified;
            delete postObj.budgetVerifiedBy;
            delete postObj.budgetVerifiedAt;
            delete postObj.reportUrl;
            delete postObj.reportSubmittedByName;
            delete postObj.reportSubmittedAt;
            delete postObj.reportFilename;
        }

        res.json(postObj);
    } catch (error) {
        console.error('Error getting single post:', error);
        res.status(500).json({ message: error.message });
    }
});

// ==================== RSVP MIDDLEWARE & ROUTES ====================

// Helper middleware to check if user is an officer of the event's club, super admin, or assigned event manager
const verifyEventClubOfficer = async (req, res, next) => {
    try {
        if (req.user.role === 'admin') return next();

        const post = await Post.findByPk(req.params.id);
        if (!post) return res.status(404).json({ message: 'Event not found' });

        const userEmailLower = req.user.email ? req.user.email.trim().toLowerCase() : '';

        // 1. Assigned Event Manager has full management access to this specific event
        if (post.eventManagerEmail && userEmailLower &&
            post.eventManagerEmail.trim().toLowerCase() === userEmailLower) {
            req.post = post;
            return next();
        }

        // 2. Direct Club Email check (President or Secretary)
        const club = await Club.findByPk(post.clubId);
        if (club && userEmailLower) {
            if (club.secretaryEmail?.toLowerCase() === userEmailLower ||
                club.presidentEmail?.toLowerCase() === userEmailLower) {
                req.post = post;
                return next();
            }
        }

        // 3. Check ClubMember for TY Main Board officers only
        const isOfficer = await ClubMember.findOne({
            where: {
                clubId: post.clubId,
                boardType: 'main',
                [Op.or]: [
                    { userId: String(req.user.id) },
                    { email: userEmailLower }
                ],
                [Op.or]: [
                    { role: { [Op.in]: ['Secretary', 'President', 'Treasurer', 'Advisor', 'secretary', 'president', 'treasurer', 'advisor'] } },
                    { permissionRole: { [Op.in]: ['president', 'secretary', 'treasurer', 'advisor'] } }
                ]
            }
        });

        if (!isOfficer) {
            return res.status(403).json({ message: 'Access denied. You are not an officer or the assigned event manager for this event.' });
        }
        req.post = post;
        next();
    } catch (error) {
        console.error('verifyEventClubOfficer error:', error);
        res.status(500).json({ message: error.message });
    }
};

// GET RSVPs for an event (Club Officer / Admin only)
router.get('/:id/rsvps', verifyToken, verifyEventClubOfficer, async (req, res) => {
    try {
        const rsvps = await EventRSVP.findAll({
            where: { eventId: req.params.id },
            include: [{ model: RsvpSessionAttendance, as: 'sessionAttendances' }],
            order: [['rsvpedAt', 'DESC']]
        });
        res.json(rsvps);
    } catch (error) {
        console.error('Get RSVPs error:', error);
        res.status(500).json({ message: error.message });
    }
});

// Export RSVPs to PDF (Club Officer / Admin only)
router.get('/:id/rsvps/export-pdf', verifyToken, verifyEventClubOfficer, async (req, res) => {
    try {
        const post = req.post || await Post.findByPk(req.params.id);
        if (!post) return res.status(404).json({ message: 'Post not found' });

        const rsvps = await EventRSVP.findAll({
            where: { eventId: req.params.id },
            include: [{ model: RsvpSessionAttendance, as: 'sessionAttendances' }],
            order: [['name', 'ASC']]
        });

        const doc = new PDFDocument({ margin: 50 });

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=attendance_${req.params.id}.pdf`);

        doc.pipe(res);

        // Header
        doc.fontSize(20).text(`Attendance Report: ${post.title}`, { align: 'center' });
        doc.moveDown();
        doc.fontSize(12).text(`Total Registered: ${rsvps.length}`);
        doc.moveDown();

        // Table Header
        const tableTop = doc.y;
        doc.font('Helvetica-Bold');
        doc.text('Name', 50, tableTop);
        doc.text('Email', 250, tableTop);
        doc.text('Status', 450, tableTop);

        doc.moveTo(50, tableTop + 15).lineTo(550, tableTop + 15).stroke();

        let y = tableTop + 25;
        doc.font('Helvetica');

        rsvps.forEach((rsvp) => {
            if (y > 700) {
                doc.addPage();
                y = 50;
            }
            doc.text(rsvp.name || 'N/A', 50, y, { width: 190, lineBreak: false });
            doc.text(rsvp.email || 'N/A', 250, y, { width: 190, lineBreak: false });
            doc.text(rsvp.attendance || 'Pending', 450, y);
            y += 20;

            doc.strokeColor('#e0e0e0').moveTo(50, y - 5).lineTo(550, y - 5).stroke();
            doc.strokeColor('black');
        });

        doc.end();
    } catch (error) {
        console.error('PDF Export Error:', error);
        if (!res.headersSent) res.status(500).json({ message: 'Error generating PDF' });
    }
});

// Create RSVP
router.post('/:id/rsvp', async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const { name, email, userId } = req.body;
        const eventId = req.params.id;
        const normEmail = (email || '').toLowerCase().trim();

        const existing = await EventRSVP.findOne({
            where: { eventId, email: normEmail },
            transaction: t
        });
        if (existing) {
            await t.rollback();
            return res.status(400).json({ message: 'You have already RSVPed to this event.' });
        }

        const event = await Post.findByPk(eventId, { transaction: t });
        const totalSessions = event?.totalSessions || 1;

        const newRSVP = await EventRSVP.create({
            eventId,
            name,
            email: normEmail,
            userId: userId ? Number(userId) : null,
            source: 'rsvp',
        }, { transaction: t });

        // Initialize session attendance
        const sessionRows = [];
        for (let i = 1; i <= totalSessions; i++) {
            sessionRows.push({
                rsvpId: newRSVP.id,
                eventId,
                sessionNumber: i,
                status: 'pending'
            });
        }
        await RsvpSessionAttendance.bulkCreate(sessionRows, { transaction: t });

        const rsvpCount = await EventRSVP.count({ where: { eventId }, transaction: t });
        if (event) {
            await event.update({ rsvps: rsvpCount }, { transaction: t });
        }

        await t.commit();

        const createdRsvp = await EventRSVP.findByPk(newRSVP.id, {
            include: [{ model: RsvpSessionAttendance, as: 'sessionAttendances' }]
        });

        res.status(201).json(createdRsvp);
    } catch (error) {
        await t.rollback();
        console.error('Create RSVP error:', error);
        res.status(500).json({ message: error.message });
    }
});

// Update Participant Attendance (Secretary/Admin only) - session-based
router.patch('/:id/rsvps/:rsvpId', verifyToken, verifyEventClubOfficer, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const { status, session } = req.body;
        if (!['present', 'absent', 'pending'].includes(status)) {
            await t.rollback();
            return res.status(400).json({ message: 'Invalid status' });
        }

        const sessionNumber = parseInt(session || 1, 10);
        const rsvp = await EventRSVP.findByPk(req.params.rsvpId, { transaction: t });
        if (!rsvp) {
            await t.rollback();
            return res.status(404).json({ message: 'RSVP not found' });
        }

        const [sessionRecord, created] = await RsvpSessionAttendance.findOrCreate({
            where: {
                rsvpId: rsvp.id,
                sessionNumber
            },
            defaults: {
                eventId: rsvp.eventId,
                rsvpId: rsvp.id,
                sessionNumber,
                status
            },
            transaction: t
        });

        if (!created) {
            await sessionRecord.update({ status }, { transaction: t });
        }

        await t.commit();

        const updatedRsvp = await EventRSVP.findByPk(rsvp.id, {
            include: [{ model: RsvpSessionAttendance, as: 'sessionAttendances' }]
        });

        res.json(updatedRsvp);
    } catch (error) {
        await t.rollback();
        console.error('Update participant attendance error:', error);
        res.status(500).json({ message: error.message });
    }
});

// Delete Participant (Secretary/Admin only)
router.delete('/:id/rsvps/:rsvpId', verifyToken, verifyEventClubOfficer, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const rsvp = await EventRSVP.findByPk(req.params.rsvpId, { transaction: t });
        if (rsvp) {
            await RsvpSessionAttendance.destroy({ where: { rsvpId: rsvp.id }, transaction: t });
            await rsvp.destroy({ transaction: t });
        }

        const rsvpCount = await EventRSVP.count({ where: { eventId: req.params.id }, transaction: t });
        await Post.update({ rsvps: rsvpCount }, { where: { id: req.params.id }, transaction: t });

        await t.commit();
        res.json({ message: 'Participant removed' });
    } catch (error) {
        await t.rollback();
        console.error('Delete participant error:', error);
        res.status(500).json({ message: error.message });
    }
});

// Add Manual Participant (Secretary/Admin only)
router.post('/:id/rsvps/add', verifyToken, verifyEventClubOfficer, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const { name, email, source } = req.body;
        const eventId = req.params.id;
        const normEmail = (email || '').toLowerCase().trim();

        const existing = await EventRSVP.findOne({
            where: { eventId, email: normEmail },
            transaction: t
        });
        if (existing) {
            await t.rollback();
            return res.status(400).json({ message: 'Participant with this email already exists.' });
        }

        const event = req.post || await Post.findByPk(eventId, { transaction: t });
        const totalSessions = event?.totalSessions || 1;

        const newRSVP = await EventRSVP.create({
            eventId,
            name,
            email: normEmail,
            source: source || 'manual',
        }, { transaction: t });

        const sessionRows = [];
        for (let i = 1; i <= totalSessions; i++) {
            sessionRows.push({
                rsvpId: newRSVP.id,
                eventId,
                sessionNumber: i,
                status: 'pending'
            });
        }
        await RsvpSessionAttendance.bulkCreate(sessionRows, { transaction: t });

        const rsvpCount = await EventRSVP.count({ where: { eventId }, transaction: t });
        if (event) {
            await event.update({ rsvps: rsvpCount }, { transaction: t });
        }

        await t.commit();

        const createdRsvp = await EventRSVP.findByPk(newRSVP.id, {
            include: [{ model: RsvpSessionAttendance, as: 'sessionAttendances' }]
        });

        res.status(201).json(createdRsvp);
    } catch (error) {
        await t.rollback();
        console.error('Add manual participant error:', error);
        res.status(500).json({ message: error.message });
    }
});

// ==================== INTEREST ROUTES ====================

// Get all interested events for current user
router.get('/user/interests', verifyToken, async (req, res) => {
    try {
        const userId = req.user.id;
        const interests = await EventInterest.findAll({
            where: { userId },
            attributes: ['eventId']
        });
        res.json(interests.map(i => String(i.eventId)));
    } catch (error) {
        console.error('Error fetching user interests:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Mark interest in an event (logged-in users only)
router.post('/:id/interest', verifyToken, async (req, res) => {
    try {
        const eventId = req.params.id;
        const userId = req.user.id;
        const email = req.user.email;
        const name = req.user.name || 'User';

        const event = await Post.findByPk(eventId);
        if (!event) return res.status(404).json({ message: 'Event not found' });

        const [interest, created] = await EventInterest.findOrCreate({
            where: { eventId, userId },
            defaults: { eventId, userId, email, name }
        });

        if (!created) {
            return res.status(400).json({ message: 'You are already interested in this event.' });
        }

        res.status(201).json(interest);
    } catch (error) {
        console.error('Error marking interest:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Remove interest in an event
router.delete('/:id/interest', verifyToken, async (req, res) => {
    try {
        await EventInterest.destroy({
            where: {
                eventId: req.params.id,
                userId: req.user.id
            }
        });
        res.json({ message: 'Interest removed' });
    } catch (error) {
        console.error('Error removing interest:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Check if current user is interested in an event
router.get('/:id/interest/check', verifyToken, async (req, res) => {
    try {
        const interest = await EventInterest.findOne({
            where: {
                eventId: req.params.id,
                userId: req.user.id
            }
        });
        res.json({ interested: !!interest });
    } catch (error) {
        console.error('Error checking interest:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ==================== TASKS ROUTE ====================

// GET tasks assigned to current user
router.get('/user/tasks', verifyToken, async (req, res) => {
    try {
        const userEmail = (req.user.email || '').toLowerCase().trim();

        // Find tasks from Task model
        const tasks = await Task.findAll({
            include: [{
                model: (await import('../models/TaskAssignee.js')).default,
                as: 'taskAssignees',
                where: { userEmail }
            }],
            order: [['deadline', 'ASC'], ['createdAt', 'DESC']]
        });

        const userTasks = await Promise.all(tasks.map(async (task) => {
            const club = await Club.findByPk(task.clubId);
            const taskObj = task.toJSON();
            return {
                ...taskObj,
                id: task.id,
                clubName: club?.name || 'Club Task',
                eventTitle: task.relatedEventTitle || 'General Task',
                eventId: task.relatedEventId || null,
                type: 'standalone-task'
            };
        }));

        res.json(userTasks);
    } catch (error) {
        console.error('Error fetching user tasks:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ==================== POST CREATE / UPDATE / DELETE ====================

// Create post (Protected - Event Officer Only)
router.post('/', verifyEventOfficer, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const allowedFields = [
            'title', 'content', 'image', 'coverImage', 'type', 'status', 'visibility',
            'clubId', 'clubName', 'clubImage',
            'date', 'time', 'timeFrom', 'timeTo', 'location', 'locationType', 'locationUrl',
            'registrationStart', 'registrationStartTime', 'registrationEnd', 'registrationEndTime',
            'registrationLink', 'responseSpreadsheetUrl', 'eventWhatsappLink',
            'totalSessions', 'relatedEventId', 'relatedEventTitle', 'eventManagerEmail'
        ];

        const postData = {};
        allowedFields.forEach(field => {
            if (req.body[field] !== undefined) postData[field] = req.body[field];
        });

        postData.authorId = req.user.id;
        postData.authorName = req.user.name || 'Club Officer';

        if (postData.type !== 'service') {
            postData.visibility = 'public';
        }

        if (req.isSYMember) {
            postData.status = 'draft';
        }

        postData.likes = 0;
        postData.rsvps = 0;
        postData.budgetVerified = false;
        postData.budgetVerifiedBy = null;
        postData.budgetVerifiedAt = null;

        const newPost = await Post.create(postData, { transaction: t });

        // Save attachments
        const attachmentsToCreate = [];
        if (Array.isArray(req.body.attachments)) {
            req.body.attachments.forEach(a => {
                if (a.url) {
                    attachmentsToCreate.push({
                        postId: newPost.id,
                        url: a.url,
                        publicId: a.publicId || null,
                        type: a.type || 'image',
                        label: a.label || null,
                        kind: 'attachment'
                    });
                }
            });
        }
        if (Array.isArray(req.body.descriptionImages)) {
            req.body.descriptionImages.forEach(img => {
                const url = typeof img === 'string' ? img : img.url;
                if (url) {
                    attachmentsToCreate.push({
                        postId: newPost.id,
                        url,
                        kind: 'descriptionImage'
                    });
                }
            });
        }
        if (Array.isArray(req.body.eventPhotos)) {
            req.body.eventPhotos.forEach(p => {
                if (p.url) {
                    attachmentsToCreate.push({
                        postId: newPost.id,
                        url: p.url,
                        publicId: p.publicId || null,
                        type: p.type || 'image',
                        label: p.label || null,
                        kind: 'eventPhoto'
                    });
                }
            });
        }

        if (attachmentsToCreate.length > 0) {
            await PostAttachment.bulkCreate(attachmentsToCreate, { transaction: t });
        }

        let savedNotification = null;

        // Auto-register members if published service
        if (newPost.status === 'published' && newPost.type === 'service') {
            const clubMembers = await ClubMember.findAll({
                where: { clubId: newPost.clubId },
                transaction: t
            });

            for (const member of clubMembers) {
                const rsvp = await EventRSVP.create({
                    eventId: newPost.id,
                    name: member.name,
                    email: member.email,
                    userId: member.userId ? Number(member.userId) : null,
                    source: 'auto-service',
                }, { transaction: t });

                const sessionRows = [];
                for (let i = 1; i <= (newPost.totalSessions || 1); i++) {
                    sessionRows.push({
                        rsvpId: rsvp.id,
                        eventId: newPost.id,
                        sessionNumber: i,
                        status: 'pending'
                    });
                }
                await RsvpSessionAttendance.bulkCreate(sessionRows, { transaction: t });
            }

            const count = await EventRSVP.count({ where: { eventId: newPost.id }, transaction: t });
            await newPost.update({ rsvps: count }, { transaction: t });
        }

        // Notification for published post
        if (newPost.status === 'published') {
            const clubPrefix = newPost.clubName ? `${newPost.clubName} • ` : '';
            const notifTitle = `${clubPrefix}${newPost.title}`;

            let notifMessage;
            if (newPost.type === 'event') {
                const loc = newPost.location ? ` at ${newPost.location}` : '';
                let dateStr = '';
                if (newPost.date) {
                    const eventDate = new Date(newPost.date);
                    if (!isNaN(eventDate.getTime())) {
                        dateStr = ` on ${eventDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
                    }
                }
                notifMessage = `New event scheduled${loc}${dateStr}`;
            } else if (newPost.type === 'service') {
                notifMessage = `New club service available`;
            } else {
                notifMessage = newPost.content
                    ? (newPost.content.length > 90 ? `${newPost.content.substring(0, 87)}...` : newPost.content)
                    : `New announcement posted`;
            }

            savedNotification = await Notification.create({
                title: notifTitle,
                message: notifMessage,
                type: newPost.type || 'info',
                clubId: newPost.clubId,
                relatedId: String(newPost.id),
            }, { transaction: t });
        }

        await t.commit();

        const createdPost = await Post.findByPk(newPost.id, {
            include: [{ model: PostAttachment, as: 'attachmentsList' }]
        });

        // Post-commit SSE dispatch and push
        emitPostCreated(createdPost);

        if (savedNotification) {
            sendPushToClubMembers(
                createdPost.clubId,
                savedNotification.title,
                savedNotification.message,
                {
                    type: savedNotification.type,
                    notificationId: String(savedNotification.id),
                    clubId: String(createdPost.clubId),
                    relatedId: String(createdPost.id),
                    authorId: createdPost.authorId ? String(createdPost.authorId) : undefined,
                }
            ).catch(err => console.error("FCM post creation error:", err));
        }

        res.status(201).json(createdPost);
    } catch (error) {
        await t.rollback();
        console.error("Error creating post:", error);
        res.status(500).json({ message: error.message || 'Server error' });
    }
});

// Update post
router.put('/:id', verifyToken, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const post = await Post.findByPk(req.params.id, {
            include: [{ model: PostAttachment, as: 'attachmentsList' }],
            transaction: t
        });
        if (!post) {
            await t.rollback();
            return res.status(404).json({ message: 'Post not found' });
        }

        const isAdmin = req.user.role === 'admin';
        const isAuthor = String(post.authorId) === String(req.user.id);
        let isAuthorized = isAdmin;
        let isTYOfficer = isAdmin;

        if (!isAuthorized && post.status === 'draft' && isAuthor) {
            isAuthorized = true;
        }

        if (!isAuthorized && post.eventManagerEmail &&
            post.eventManagerEmail.toLowerCase() === req.user.email?.toLowerCase()) {
            isAuthorized = true;
        }

        if (!isTYOfficer) {
            const club = await Club.findByPk(post.clubId, { transaction: t });
            if (club) {
                const userEmail = req.user.email?.toLowerCase();
                if (club.secretaryEmail?.toLowerCase() === userEmail ||
                    club.presidentEmail?.toLowerCase() === userEmail) {
                    isAuthorized = true;
                    isTYOfficer = true;
                }
            }
        }

        if (!isTYOfficer) {
            const tyMember = await ClubMember.findOne({
                where: {
                    clubId: post.clubId,
                    [Op.or]: [
                        { userId: String(req.user.id) },
                        { email: (req.user.email || '').toLowerCase().trim() }
                    ],
                    boardType: 'main',
                    [Op.or]: [
                        { role: { [Op.in]: ['Secretary', 'President', 'secretary', 'president'] } },
                        { permissionRole: { [Op.in]: ['president', 'secretary'] } }
                    ]
                },
                transaction: t
            });
            if (tyMember) {
                isAuthorized = true;
                isTYOfficer = true;
            }
        }

        if (!isAuthorized) {
            await t.rollback();
            return res.status(403).json({ message: 'Not authorized to update this post' });
        }

        const allowedUpdates = [
            'title', 'content', 'image', 'coverImage', 'type', 'status', 'visibility',
            'date', 'time', 'timeFrom', 'timeTo', 'location', 'locationType', 'locationUrl',
            'registrationStart', 'registrationStartTime', 'registrationEnd', 'registrationEndTime',
            'registrationLink', 'responseSpreadsheetUrl', 'eventWhatsappLink',
            'totalSessions', 'relatedEventId', 'relatedEventTitle', 'eventManagerEmail'
        ];

        const updates = {};
        allowedUpdates.forEach(field => {
            if (req.body[field] !== undefined) updates[field] = req.body[field];
        });

        if (!isTYOfficer) {
            delete updates.status;
            delete updates.eventManagerEmail;
            delete updates.approvedBy;
            delete updates.approvedByName;
            delete updates.approvedAt;
        }

        const effectiveType = updates.type !== undefined ? updates.type : post.type;
        if (effectiveType !== 'service') {
            updates.visibility = 'public';
        }

        // Handle attachment replacements if provided
        if (req.body.attachments !== undefined) {
            await PostAttachment.destroy({ where: { postId: post.id, kind: 'attachment' }, transaction: t });
            if (Array.isArray(req.body.attachments) && req.body.attachments.length > 0) {
                await PostAttachment.bulkCreate(
                    req.body.attachments.filter(a => a.url).map(a => ({
                        postId: post.id,
                        url: a.url,
                        publicId: a.publicId || null,
                        type: a.type || 'image',
                        label: a.label || null,
                        kind: 'attachment'
                    })),
                    { transaction: t }
                );
            }
        }

        if (req.body.descriptionImages !== undefined) {
            await PostAttachment.destroy({ where: { postId: post.id, kind: 'descriptionImage' }, transaction: t });
            if (Array.isArray(req.body.descriptionImages) && req.body.descriptionImages.length > 0) {
                await PostAttachment.bulkCreate(
                    req.body.descriptionImages.map(img => ({
                        postId: post.id,
                        url: typeof img === 'string' ? img : img.url,
                        kind: 'descriptionImage'
                    })),
                    { transaction: t }
                );
            }
        }

        if (req.body.eventPhotos !== undefined) {
            await PostAttachment.destroy({ where: { postId: post.id, kind: 'eventPhoto' }, transaction: t });
            if (Array.isArray(req.body.eventPhotos) && req.body.eventPhotos.length > 0) {
                await PostAttachment.bulkCreate(
                    req.body.eventPhotos.filter(p => p.url).map(p => ({
                        postId: post.id,
                        url: p.url,
                        publicId: p.publicId || null,
                        type: p.type || 'image',
                        label: p.label || null,
                        kind: 'eventPhoto'
                    })),
                    { transaction: t }
                );
            }
        }

        purgeRemovedPostMedia(post, updates).catch(err => console.error('[Cloudinary] Media update purge error:', err));

        await post.update(updates, { transaction: t });

        await t.commit();

        const updatedPost = await Post.findByPk(post.id, {
            include: [{ model: PostAttachment, as: 'attachmentsList' }]
        });

        emitPostUpdated(updatedPost);

        // Notify interested users about event update
        if (updatedPost && updatedPost.type === 'event') {
            (async () => {
                try {
                    const interests = await EventInterest.findAll({ where: { eventId: updatedPost.id } });
                    if (interests.length > 0) {
                        const interestedUserIds = interests.map(i => String(i.userId)).filter(Boolean);
                        if (interestedUserIds.length > 0) {
                            const clubPrefix = updatedPost.clubName ? `${updatedPost.clubName} • ` : '';
                            const notifTitle = `${clubPrefix}Event Update: ${updatedPost.title}`;
                            const notifMessage = `The event schedule or details have been updated.`;

                            for (const uid of interestedUserIds) {
                                await Notification.create({
                                    title: notifTitle,
                                    message: notifMessage,
                                    type: 'event',
                                    userId: Number(uid),
                                    clubId: updatedPost.clubId,
                                    relatedId: String(updatedPost.id),
                                });
                            }

                            sendPushToUsers(interestedUserIds, notifTitle, notifMessage, {
                                type: 'event',
                                relatedId: String(updatedPost.id),
                                clubId: String(updatedPost.clubId),
                            }).catch(err => console.error('FCM interest update error:', err));
                        }
                    }
                } catch (notifErr) {
                    console.error('Failed to notify interested users:', notifErr);
                }
            })();
        }

        // Silent FCM push to club members to sync feed
        sendPushToClubMembers(
            updatedPost.clubId,
            "",
            "",
            {
                action: 'update_post',
                relatedId: String(updatedPost.id),
                clubId: String(updatedPost.clubId),
            }
        ).catch(err => console.error('[FCM] Post update broadcast error:', err));

        res.json(updatedPost);
    } catch (error) {
        await t.rollback();
        console.error("Error updating post:", error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Delete post (Protected)
router.delete('/:id', verifyToken, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const post = await Post.findByPk(req.params.id, {
            include: [{ model: PostAttachment, as: 'attachmentsList' }],
            transaction: t
        });
        if (!post) {
            await t.rollback();
            return res.status(404).json({ message: 'Post not found' });
        }

        const isAdmin = req.user.role === 'admin';
        const isAuthor = String(post.authorId) === String(req.user.id);
        let isAuthorized = isAdmin;

        if (!isAuthorized && post.status === 'draft' && isAuthor) {
            isAuthorized = true;
        }

        if (!isAuthorized) {
            const club = await Club.findByPk(post.clubId, { transaction: t });
            if (club) {
                const userEmail = req.user.email?.toLowerCase();
                if (club.secretaryEmail?.toLowerCase() === userEmail ||
                    club.presidentEmail?.toLowerCase() === userEmail) {
                    isAuthorized = true;
                }
            }
        }

        if (!isAuthorized) {
            const tyMember = await ClubMember.findOne({
                where: {
                    clubId: post.clubId,
                    [Op.or]: [
                        { userId: String(req.user.id) },
                        { email: (req.user.email || '').toLowerCase().trim() }
                    ],
                    boardType: 'main',
                    [Op.or]: [
                        { role: { [Op.in]: ['Secretary', 'President', 'secretary', 'president'] } },
                        { permissionRole: { [Op.in]: ['president', 'secretary'] } }
                    ]
                },
                transaction: t
            });
            if (tyMember) isAuthorized = true;
        }

        if (!isAuthorized) {
            await t.rollback();
            return res.status(403).json({ message: 'Not authorized to delete this post' });
        }

        const clubId = post.clubId;
        const postId = post.id;

        // Cascade purge attached Cloudinary media
        deletePostAssets(post).catch(err => console.error("[Cloudinary] Cascade purge error:", err));

        await Notification.destroy({ where: { relatedId: String(postId) }, transaction: t });
        await PostAttachment.destroy({ where: { postId }, transaction: t });
        await post.destroy({ transaction: t });

        await t.commit();

        emitPostDeleted(postId, clubId);

        sendPushToClubMembers(
            clubId,
            "",
            "",
            {
                action: "delete_post",
                relatedId: String(postId)
            }
        ).catch(err => console.error("FCM delete broadcast error:", err));

        res.json({ message: 'Post deleted' });
    } catch (error) {
        await t.rollback();
        console.error("Error deleting post:", error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ==================== BUDGET MANAGEMENT ====================

// Upload/Update budget image (Treasurer only)
router.put('/:id/budget', verifyToken, async (req, res) => {
    try {
        const post = await Post.findByPk(req.params.id);
        if (!post) return res.status(404).json({ message: 'Post not found' });

        if (req.user.role !== 'admin' && !req.user.roles?.includes('admin')) {
            const club = await Club.findByPk(post.clubId);
            const userEmailLower = req.user.email?.toLowerCase();
            const isDirectOfficer = club && (
                club.treasurerEmail?.toLowerCase() === userEmailLower ||
                club.presidentEmail?.toLowerCase() === userEmailLower ||
                club.secretaryEmail?.toLowerCase() === userEmailLower
            );

            const isTreasurerOrMain = isDirectOfficer || await ClubMember.findOne({
                where: {
                    clubId: post.clubId,
                    [Op.or]: [
                        { userId: String(req.user.id) },
                        { email: userEmailLower }
                    ],
                    [Op.or]: [
                        { role: { [Op.in]: ['Treasurer', 'Assistant Treasurer', 'President', 'Secretary', 'treasurer', 'assistant treasurer', 'president', 'secretary'] } },
                        { permissionRole: { [Op.in]: ['treasurer', 'president', 'secretary'] } },
                        { boardType: 'main' }
                    ]
                }
            });

            if (!isTreasurerOrMain) {
                return res.status(403).json({ message: 'Only the treasurer or main board members of this club can upload budgets' });
            }
        }

        const { budgetImage } = req.body;
        if (!budgetImage) {
            return res.status(400).json({ message: 'Budget image URL is required' });
        }

        await post.update({
            budgetImage,
            budgetVerified: false,
            budgetVerifiedBy: null,
            budgetVerifiedAt: null,
        });

        res.json(post);
    } catch (error) {
        console.error('Error uploading budget:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Verify budget (Advisor only)
router.put('/:id/budget/verify', verifyToken, async (req, res) => {
    try {
        const post = await Post.findByPk(req.params.id);
        if (!post) return res.status(404).json({ message: 'Post not found' });

        if (req.user.role !== 'admin' && !req.user.roles?.includes('admin')) {
            const club = await Club.findByPk(post.clubId);
            const userEmailLower = req.user.email?.toLowerCase();
            const isDirectAdvisor = club && club.advisorEmail?.toLowerCase() === userEmailLower;

            const isAdvisor = isDirectAdvisor || await ClubMember.findOne({
                where: {
                    clubId: post.clubId,
                    [Op.or]: [
                        { userId: String(req.user.id) },
                        { email: userEmailLower }
                    ],
                    [Op.or]: [
                        { role: { [Op.like]: '%advisor%' } },
                        { permissionRole: 'advisor' },
                        { boardType: 'main' }
                    ]
                }
            });

            if (!isAdvisor) {
                return res.status(403).json({ message: 'Only the advisor or main board members of this club can verify budgets' });
            }
        }

        if (!post.budgetImage) {
            return res.status(400).json({ message: 'No budget uploaded for this event' });
        }

        await post.update({
            budgetVerified: true,
            budgetVerifiedBy: String(req.user.id),
            budgetVerifiedAt: new Date(),
        });

        res.json(post);
    } catch (error) {
        console.error('Error verifying budget:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ==================== CERTIFICATES ====================

// Save certificate template configuration
router.put('/:id/certificate-template', verifyToken, async (req, res) => {
    try {
        const post = await Post.findByPk(req.params.id);
        if (!post) return res.status(404).json({ message: 'Post not found' });

        if (req.user.role !== 'admin') {
            const userEmailLower = req.user.email ? req.user.email.trim().toLowerCase() : '';
            const isEventManager = post.eventManagerEmail && userEmailLower &&
                post.eventManagerEmail.trim().toLowerCase() === userEmailLower;

            if (!isEventManager) {
                const club = await Club.findByPk(post.clubId);
                const isDirectHead = club && userEmailLower && (
                    club.secretaryEmail?.toLowerCase() === userEmailLower ||
                    club.presidentEmail?.toLowerCase() === userEmailLower
                );

                const isOfficer = isDirectHead || await ClubMember.findOne({
                    where: {
                        clubId: post.clubId,
                        boardType: 'main',
                        [Op.or]: [
                            { userId: String(req.user.id) },
                            { email: userEmailLower }
                        ],
                        [Op.or]: [
                            { role: { [Op.in]: ['Secretary', 'President', 'secretary', 'president'] } },
                            { permissionRole: { [Op.in]: ['president', 'secretary'] } }
                        ]
                    }
                });

                if (!isOfficer) {
                    return res.status(403).json({ message: 'Only presidents, secretaries, and the assigned event manager can manage certificates' });
                }
            }
        }

        const { templateUrl, namePosition } = req.body;
        if (!templateUrl) {
            return res.status(400).json({ message: 'Template URL is required' });
        }

        await post.update({
            certificateTemplateUrl: templateUrl,
            certificateNamePosition: namePosition || {
                x: 50,
                y: 50,
                fontSize: 48,
                fontFamily: 'Arial',
                color: '#000000'
            }
        });

        res.json(post);
    } catch (error) {
        console.error('Error saving certificate template:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Update participant certificate URL
router.patch('/:id/rsvps/:rsvpId/certificate', verifyToken, async (req, res) => {
    try {
        const rsvp = await EventRSVP.findByPk(req.params.rsvpId);
        if (!rsvp) return res.status(404).json({ message: 'RSVP not found' });

        const post = await Post.findByPk(req.params.id);
        if (!post) return res.status(404).json({ message: 'Event not found' });

        if (req.user.role !== 'admin') {
            const userEmailLower = req.user.email ? req.user.email.trim().toLowerCase() : '';
            const isEventManager = post.eventManagerEmail && userEmailLower &&
                post.eventManagerEmail.trim().toLowerCase() === userEmailLower;

            if (!isEventManager) {
                const club = await Club.findByPk(post.clubId);
                const isDirectHead = club && userEmailLower && (
                    club.secretaryEmail?.toLowerCase() === userEmailLower ||
                    club.presidentEmail?.toLowerCase() === userEmailLower
                );

                const isOfficer = isDirectHead || await ClubMember.findOne({
                    where: {
                        clubId: post.clubId,
                        boardType: 'main',
                        [Op.or]: [
                            { userId: String(req.user.id) },
                            { email: userEmailLower }
                        ],
                        [Op.or]: [
                            { role: { [Op.in]: ['Secretary', 'President', 'secretary', 'president'] } },
                            { permissionRole: { [Op.in]: ['president', 'secretary'] } }
                        ]
                    }
                });

                if (!isOfficer) {
                    return res.status(403).json({ message: 'Only presidents, secretaries, and the assigned event manager can update certificates' });
                }
            }
        }

        const { certificateUrl } = req.body;
        if (!certificateUrl) {
            return res.status(400).json({ message: 'Certificate URL is required' });
        }

        await rsvp.update({ certificateUrl });

        // Certificate-ready push & DB notification
        if (rsvp.email) {
            (async () => {
                try {
                    const participantUser = await User.findOne({
                        where: { email: rsvp.email.toLowerCase().trim() }
                    });

                    if (participantUser) {
                        const certNotif = await Notification.create({
                            title: 'Your Certificate is Ready! 🎉',
                            message: `Your participation certificate for the event is now available. Tap to download it.`,
                            type: 'event',
                            userId: participantUser.id,
                            relatedId: String(req.params.id),
                        });

                        emitCertificateReady(participantUser.id, req.params.id, rsvp.id, certificateUrl);

                        sendPushToUsers(
                            [String(participantUser.id)],
                            'Your Certificate is Ready! 🎉',
                            'Your participation certificate is now available. Tap to download.',
                            {
                                action: 'certificate_ready',
                                type: 'event',
                                relatedId: String(req.params.id),
                                rsvpId: String(req.params.rsvpId),
                                notificationId: String(certNotif.id),
                            }
                        ).catch(err => console.error('[FCM] Certificate push error:', err));
                    }
                } catch (certNotifErr) {
                    console.error('[Certificate] Failed to send certificate notification:', certNotifErr);
                }
            })();
        }

        res.json(rsvp);
    } catch (error) {
        console.error('Error updating certificate:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ==================== REPORT SUBMISSION ====================

// Submit event report (President/Secretary only)
router.put('/:id/report', verifyToken, async (req, res) => {
    try {
        const post = await Post.findByPk(req.params.id);
        if (!post) return res.status(404).json({ message: 'Event not found' });

        if (post.type !== 'event') {
            return res.status(400).json({ message: 'Reports can only be submitted for events' });
        }

        if (req.user.role !== 'admin') {
            const isAuthorized = await ClubMember.findOne({
                where: {
                    clubId: post.clubId,
                    [Op.or]: [
                        { userId: String(req.user.id) },
                        { email: (req.user.email || '').toLowerCase().trim() }
                    ],
                    [Op.or]: [
                        { role: { [Op.in]: ['Secretary', 'President', 'secretary', 'president'] } },
                        { boardType: { [Op.in]: ['main', 'executive'] } }
                    ]
                }
            });

            if (!isAuthorized) {
                return res.status(403).json({ message: 'Only presidents and secretaries can submit event reports' });
            }
        }

        const { reportUrl, reportFilename } = req.body;
        if (reportUrl === undefined) {
            return res.status(400).json({ message: 'Report URL is required' });
        }

        await post.update({
            reportUrl,
            reportFilename: reportUrl ? reportFilename : null,
            reportSubmittedBy: reportUrl ? Number(req.user.id) : null,
            reportSubmittedByName: reportUrl ? (req.user.name || 'Club Officer') : null,
            reportSubmittedAt: reportUrl ? new Date() : null,
        });

        res.json(post);
    } catch (error) {
        console.error('Error submitting report:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Delete event report (President/Secretary only)
router.delete('/:id/report', verifyToken, async (req, res) => {
    try {
        const post = await Post.findByPk(req.params.id);
        if (!post) return res.status(404).json({ message: 'Event not found' });

        if (post.type !== 'event') {
            return res.status(400).json({ message: 'Reports can only be deleted for events' });
        }

        if (req.user.role !== 'admin') {
            const isAuthorized = await ClubMember.findOne({
                where: {
                    clubId: post.clubId,
                    [Op.or]: [
                        { userId: String(req.user.id) },
                        { email: (req.user.email || '').toLowerCase().trim() }
                    ],
                    [Op.or]: [
                        { role: { [Op.in]: ['Secretary', 'President', 'secretary', 'president'] } },
                        { boardType: { [Op.in]: ['main', 'executive'] } }
                    ]
                }
            });

            if (!isAuthorized) {
                return res.status(403).json({ message: 'Only presidents and secretaries can delete event reports' });
            }
        }

        await post.update({
            reportUrl: null,
            reportFilename: null,
            reportSubmittedBy: null,
            reportSubmittedByName: null,
            reportSubmittedAt: null,
        });

        res.json(post);
    } catch (error) {
        console.error('Error deleting report:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Send event update emails to all attendees
router.post('/send-event-update', verifyClubOfficer, async (req, res) => {
    try {
        const { eventId, updateMessage, attendees, eventTitle, clubName } = req.body;

        if (!eventId || !updateMessage || !attendees || !Array.isArray(attendees)) {
            return res.status(400).json({ message: 'Missing required fields' });
        }

        const promises = attendees.map(attendee =>
            sendEventUpdateEmail({
                recipientEmail: attendee.email,
                recipientName: attendee.name,
                eventTitle,
                updateMessage,
                clubName
            })
        );

        await Promise.allSettled(promises);
        res.json({ message: `Successfully processed ${attendees.length} email notifications` });
    } catch (error) {
        console.error('Error in send-event-update route:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ==================== DRAFT APPROVAL ROUTE ====================

// Approve a draft post (President, Secretary, or Super Admin only)
router.patch('/:id/approve', verifyToken, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const post = await Post.findByPk(req.params.id, { transaction: t });
        if (!post) {
            await t.rollback();
            return res.status(404).json({ message: 'Post not found' });
        }

        if (post.status !== 'draft') {
            await t.rollback();
            return res.status(400).json({ message: 'Post is already published' });
        }

        const isAdmin = req.user.role === 'admin';
        let isTYOfficer = false;

        if (!isAdmin) {
            const club = await Club.findByPk(post.clubId, { transaction: t });
            if (club) {
                const userEmail = req.user.email?.toLowerCase();
                if (club.secretaryEmail?.toLowerCase() === userEmail ||
                    club.presidentEmail?.toLowerCase() === userEmail) {
                    isTYOfficer = true;
                }
            }

            if (!isTYOfficer) {
                const tyMember = await ClubMember.findOne({
                    where: {
                        clubId: post.clubId,
                        [Op.or]: [
                            { userId: String(req.user.id) },
                            { email: (req.user.email || '').toLowerCase().trim() }
                        ],
                        boardType: 'main',
                        [Op.or]: [
                            { role: { [Op.in]: ['Secretary', 'President', 'secretary', 'president'] } },
                            { permissionRole: { [Op.in]: ['president', 'secretary'] } }
                        ]
                    },
                    transaction: t
                });
                if (tyMember) isTYOfficer = true;
            }
        }

        if (!isAdmin && !isTYOfficer) {
            await t.rollback();
            return res.status(403).json({ message: 'Only the President or Secretary can approve events.' });
        }

        await post.update({
            status: 'published',
            approvedBy: Number(req.user.id),
            approvedByName: req.user.name || 'President / Secretary',
            approvedAt: new Date(),
        }, { transaction: t });

        // Auto-register members if it's a club service
        if (post.type === 'service') {
            const clubMembers = await ClubMember.findAll({
                where: { clubId: post.clubId },
                transaction: t
            });

            for (const member of clubMembers) {
                const rsvp = await EventRSVP.create({
                    eventId: post.id,
                    name: member.name,
                    email: member.email,
                    userId: member.userId ? Number(member.userId) : null,
                    source: 'auto-service',
                }, { transaction: t });

                const sessionRows = [];
                for (let i = 1; i <= (post.totalSessions || 1); i++) {
                    sessionRows.push({
                        rsvpId: rsvp.id,
                        eventId: post.id,
                        sessionNumber: i,
                        status: 'pending'
                    });
                }
                await RsvpSessionAttendance.bulkCreate(sessionRows, { transaction: t });
            }

            const rsvpCount = await EventRSVP.count({ where: { eventId: post.id }, transaction: t });
            await post.update({ rsvps: rsvpCount }, { transaction: t });
        }

        const clubPrefix = post.clubName ? `${post.clubName} • ` : '';
        const notifTitle = `${clubPrefix}${post.title}`;

        let notifMessage;
        if (post.type === 'event') {
            const loc = post.location ? ` at ${post.location}` : '';
            let dateStr = '';
            if (post.date) {
                const eventDate = new Date(post.date);
                if (!isNaN(eventDate.getTime())) {
                    dateStr = ` on ${eventDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
                }
            }
            notifMessage = `New event scheduled${loc}${dateStr}`;
        } else if (post.type === 'service') {
            notifMessage = `New club service available`;
        } else {
            notifMessage = post.content
                ? (post.content.length > 90 ? `${post.content.substring(0, 87)}...` : post.content)
                : `New announcement posted`;
        }

        const savedNotification = await Notification.create({
            title: notifTitle,
            message: notifMessage,
            type: post.type || 'info',
            clubId: post.clubId,
            relatedId: String(post.id),
        }, { transaction: t });

        await t.commit();

        const publishedPost = await Post.findByPk(post.id, {
            include: [{ model: PostAttachment, as: 'attachmentsList' }]
        });

        emitPostCreated(publishedPost);

        sendPushToClubMembers(
            post.clubId,
            savedNotification.title,
            savedNotification.message,
            {
                type: savedNotification.type,
                notificationId: String(savedNotification.id),
                clubId: String(post.clubId),
                relatedId: String(post.id),
            }
        ).catch(err => console.error("FCM post approval push error:", err));

        res.json(publishedPost);
    } catch (error) {
        await t.rollback();
        console.error('Error approving post:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

export default router;
