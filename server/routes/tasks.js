import express from 'express';
import { Op } from 'sequelize';
import { Task, TaskAssignee, Club, ClubMember, sequelize } from '../models/index.js';
import { verifyToken, verifyClubOfficer } from '../middleware/auth.js';
import { sendTaskAssignmentEmail } from '../services/emailService.js';

const router = express.Router();

// ─── GET ALL TASKS FOR A CLUB ───────────────────────────────────────────────
router.get('/', verifyToken, async (req, res) => {
    try {
        const { clubId } = req.query;
        if (!clubId) {
            return res.status(400).json({ message: 'Club ID is required' });
        }

        const clubIdNum = Number(clubId);
        if (isNaN(clubIdNum)) {
            return res.status(400).json({ message: 'Valid Club ID is required' });
        }

        const tasks = await Task.findAll({
            where: { clubId: clubIdNum },
            include: [{ model: TaskAssignee, as: 'assignees' }],
            order: [
                ['deadline', 'ASC'],
                ['createdAt', 'DESC'],
            ],
            limit: 60,
        });

        res.json(tasks);
    } catch (error) {
        console.error('Error fetching tasks:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── CREATE A NEW TASK ──────────────────────────────────────────────────────
router.post('/', verifyClubOfficer, async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const {
            title,
            description,
            clubId,
            assignedTo,
            assignedToEmails,
            status,
            deadline,
            relatedEventId,
            relatedEventTitle
        } = req.body;

        const clubIdNum = Number(clubId);
        if (isNaN(clubIdNum)) {
            await t.rollback();
            return res.status(400).json({ message: 'Valid Club ID is required' });
        }

        const validStatuses = ['pending', 'in-progress', 'completed'];
        const taskStatus = (status && validStatuses.includes(status)) ? status : 'pending';

        const newTask = await Task.create({
            title,
            description: description || '',
            clubId: clubIdNum,
            status: taskStatus,
            deadline: deadline || null,
            relatedEventId: relatedEventId ? Number(relatedEventId) : null,
            relatedEventTitle: relatedEventTitle || '',
            createdBy: req.user.name || req.user.email || 'Club Officer',
            createdById: Number(req.user.id) || null,
        }, { transaction: t });

        const emailsList = Array.isArray(assignedToEmails) ? assignedToEmails : [];
        const namesList = Array.isArray(assignedTo) ? assignedTo : [];

        if (emailsList.length > 0) {
            const assigneeRecords = emailsList.map((email, idx) => ({
                taskId: newTask.id,
                email: (email || '').toLowerCase().trim(),
                name: namesList[idx] || namesList[0] || '',
            }));
            await TaskAssignee.bulkCreate(assigneeRecords, { transaction: t });
        }

        await t.commit();

        const savedTask = await Task.findByPk(newTask.id, {
            include: [{ model: TaskAssignee, as: 'assignees' }]
        });

        // Fire-and-forget email notifications
        (async () => {
            try {
                if (emailsList.length > 0) {
                    const club = await Club.findByPk(clubIdNum);
                    const clubName = club?.name || 'Your Club';
                    const assignedBy = req.user.name || 'a Club Officer';

                    for (const email of emailsList) {
                        await sendTaskAssignmentEmail({
                            recipientEmail: email,
                            recipientName: 'Team Member',
                            taskTitle: title,
                            description,
                            deadline,
                            clubName,
                            assignedBy
                        });
                    }
                }
            } catch (err) {
                console.error('Error in task creation email trigger:', err);
            }
        })();

        res.status(201).json(savedTask);
    } catch (error) {
        await t.rollback();
        console.error('Error creating task:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── UPDATE A TASK ──────────────────────────────────────────────────────────
router.put('/:id', verifyToken, async (req, res) => {
    try {
        const taskIdNum = Number(req.params.id);
        if (isNaN(taskIdNum)) {
            return res.status(404).json({ message: 'Task not found' });
        }

        const oldTask = await Task.findByPk(taskIdNum, {
            include: [{ model: TaskAssignee, as: 'assignees' }]
        });

        if (!oldTask) {
            return res.status(404).json({ message: 'Task not found' });
        }

        const userEmailLower = (req.user.email || '').toLowerCase().trim();
        let isOfficer = req.user.role === 'admin' || (Array.isArray(req.user.roles) && req.user.roles.includes('admin'));

        if (!isOfficer) {
            const club = await Club.findByPk(oldTask.clubId);
            if (club && (
                club.presidentEmail?.toLowerCase() === userEmailLower ||
                club.secretaryEmail?.toLowerCase() === userEmailLower ||
                club.treasurerEmail?.toLowerCase() === userEmailLower ||
                club.advisorEmail?.toLowerCase() === userEmailLower
            )) {
                isOfficer = true;
            }
        }

        if (!isOfficer) {
            const userIdNum = Number(req.user.id);
            const userMatch = [{ email: userEmailLower }];
            if (!isNaN(userIdNum) && userIdNum > 0) userMatch.push({ userId: userIdNum });

            const officerMember = await ClubMember.findOne({
                where: {
                    clubId: oldTask.clubId,
                    [Op.and]: [
                        { [Op.or]: userMatch },
                        {
                            [Op.or]: [
                                { role: ['Secretary', 'President', 'Treasurer', 'Advisor', 'secretary', 'president', 'treasurer', 'advisor'] },
                                { permissionRole: ['president', 'secretary', 'treasurer', 'advisor'] },
                                { boardType: ['main', 'executive'] }
                            ]
                        }
                    ]
                }
            });
            if (officerMember) isOfficer = true;
        }

        const existingEmails = oldTask.assignees ? oldTask.assignees.map(a => a.email.toLowerCase()) : [];
        const isAssigned = existingEmails.includes(userEmailLower);

        if (!isOfficer && !isAssigned) {
            return res.status(403).json({ message: 'Access denied. You are not authorized to update this task.' });
        }

        const {
            title,
            description,
            assignedTo,
            assignedToEmails,
            status,
            deadline,
            relatedEventId,
            relatedEventTitle
        } = req.body;

        const validStatuses = ['pending', 'in-progress', 'completed'];
        if (status !== undefined && !validStatuses.includes(status)) {
            return res.status(400).json({
                message: `Invalid task status '${status}'. Supported statuses: ${validStatuses.join(', ')}`
            });
        }

        const t = await sequelize.transaction();
        try {
            if (title !== undefined) oldTask.title = title;
            if (description !== undefined) oldTask.description = description;
            if (status !== undefined) oldTask.status = status;
            if (deadline !== undefined) oldTask.deadline = deadline || null;
            if (relatedEventId !== undefined) oldTask.relatedEventId = relatedEventId ? Number(relatedEventId) : null;
            if (relatedEventTitle !== undefined) oldTask.relatedEventTitle = relatedEventTitle;

            await oldTask.save({ transaction: t });

            if (assignedToEmails !== undefined && Array.isArray(assignedToEmails)) {
                await TaskAssignee.destroy({ where: { taskId: oldTask.id }, transaction: t });
                const namesList = Array.isArray(assignedTo) ? assignedTo : [];
                const newAssignees = assignedToEmails.map((em, idx) => ({
                    taskId: oldTask.id,
                    email: (em || '').toLowerCase().trim(),
                    name: namesList[idx] || namesList[0] || '',
                }));
                if (newAssignees.length > 0) {
                    await TaskAssignee.bulkCreate(newAssignees, { transaction: t });
                }
            }

            await t.commit();
        } catch (err) {
            await t.rollback();
            throw err;
        }

        const updatedTask = await Task.findByPk(oldTask.id, {
            include: [{ model: TaskAssignee, as: 'assignees' }]
        });

        // Fire email notifications for newly added assignees
        (async () => {
            try {
                if (Array.isArray(assignedToEmails)) {
                    const newEmails = assignedToEmails.filter(e => !existingEmails.includes(e.toLowerCase()));
                    if (newEmails.length > 0) {
                        const club = await Club.findByPk(updatedTask.clubId);
                        const clubName = club?.name || 'Your Club';
                        const assignedBy = req.user.name || 'a Club Officer';

                        for (const email of newEmails) {
                            await sendTaskAssignmentEmail({
                                recipientEmail: email,
                                recipientName: 'Team Member',
                                taskTitle: updatedTask.title,
                                description: updatedTask.description,
                                deadline: updatedTask.deadline,
                                clubName,
                                assignedBy
                            });
                        }
                    }
                }
            } catch (err) {
                console.error('Error in task update email trigger:', err);
            }
        })();

        res.json(updatedTask);
    } catch (error) {
        console.error('Error updating task:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// ─── DELETE A TASK ──────────────────────────────────────────────────────────
router.delete('/:id', verifyToken, async (req, res) => {
    try {
        const taskIdNum = Number(req.params.id);
        if (isNaN(taskIdNum)) {
            return res.status(404).json({ message: 'Task not found' });
        }

        const task = await Task.findByPk(taskIdNum);
        if (!task) {
            return res.status(404).json({ message: 'Task not found' });
        }

        const userEmailLower = (req.user.email || '').toLowerCase().trim();
        let isOfficer = req.user.role === 'admin' || (Array.isArray(req.user.roles) && req.user.roles.includes('admin'));

        if (!isOfficer) {
            const club = await Club.findByPk(task.clubId);
            if (club && (
                club.presidentEmail?.toLowerCase() === userEmailLower ||
                club.secretaryEmail?.toLowerCase() === userEmailLower ||
                club.treasurerEmail?.toLowerCase() === userEmailLower ||
                club.advisorEmail?.toLowerCase() === userEmailLower
            )) {
                isOfficer = true;
            }
        }

        if (!isOfficer) {
            const userIdNum = Number(req.user.id);
            const userMatch = [{ email: userEmailLower }];
            if (!isNaN(userIdNum) && userIdNum > 0) userMatch.push({ userId: userIdNum });

            const officerMember = await ClubMember.findOne({
                where: {
                    clubId: task.clubId,
                    [Op.and]: [
                        { [Op.or]: userMatch },
                        {
                            [Op.or]: [
                                { role: ['Secretary', 'President', 'Treasurer', 'Advisor', 'secretary', 'president', 'treasurer', 'advisor'] },
                                { permissionRole: ['president', 'secretary', 'treasurer', 'advisor'] },
                                { boardType: ['main', 'executive'] }
                            ]
                        }
                    ]
                }
            });
            if (officerMember) isOfficer = true;
        }

        if (!isOfficer) {
            return res.status(403).json({ message: 'Access denied. You are not an officer of this club.' });
        }

        await task.destroy();
        res.json({ message: 'Task deleted successfully' });
    } catch (error) {
        console.error('Error deleting task:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

export default router;
