import express from 'express';
import multer from 'multer';
import ExcelJS from 'exceljs';
import { Op } from 'sequelize';
import sequelize from '../db/connection.js';
import {
    Club,
    ClubMember,
    User,
    UserRole
} from '../models/index.js';
import { verifyToken } from '../middleware/auth.js';
import { sendClubInvitationEmail } from '../services/emailService.js';
import { broadcastToUser } from '../services/sseService.js';
import { emitClubMembersUpdated } from '../services/realtimeService.js';

const router = express.Router();

// Configure multer for file upload (memory storage)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024, // 5MB limit
    },
    fileFilter: (req, file, cb) => {
        const allowedTypes = [
            'application/vnd.ms-excel',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'text/csv',
            'application/csv',
            'application/x-csv',
            'application/octet-stream'
        ];
        const ext = file.originalname?.split('.').pop()?.toLowerCase();
        if (allowedTypes.includes(file.mimetype) || ['xlsx', 'xls', 'csv'].includes(ext)) {
            cb(null, true);
        } else {
            cb(new Error('Invalid file type. Only Excel (.xlsx, .xls) and CSV files are allowed.'));
        }
    }
});

// Bulk import members from Excel
router.post('/:clubId/members/bulk-import', verifyToken, upload.single('file'), async (req, res) => {
    try {
        const { clubId } = req.params;
        const { id: userId, role, email } = req.user;

        // Check authorization - only club secretary, president, treasurer, advisor, or admin
        if (role !== 'admin') {
            const officer = await ClubMember.findOne({
                where: {
                    clubId,
                    [Op.or]: [
                        { userId: String(userId) },
                        { email: (email || '').toLowerCase().trim() }
                    ],
                    [Op.or]: [
                        { role: { [Op.in]: ['Secretary', 'President', 'Treasurer', 'Advisor', 'secretary', 'president', 'treasurer', 'advisor', 'club-secretary'] } },
                        { boardType: { [Op.in]: ['main', 'executive'] } }
                    ]
                }
            });
            if (!officer) {
                return res.status(403).json({ message: 'Unauthorized to import members for this club' });
            }
        }

        if (!req.file) {
            return res.status(400).json({ message: 'No file uploaded' });
        }

        // Parse Excel file using ExcelJS
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(req.file.buffer);
        const worksheet = workbook.getWorksheet(1);

        if (!worksheet || worksheet.rowCount <= 1) {
            return res.status(400).json({ message: 'Excel file is empty or missing data' });
        }

        const data = [];
        const headers = [];

        worksheet.getRow(1).eachCell((cell, colNumber) => {
            headers[colNumber] = cell.value;
        });

        if (headers.length === 0) {
            return res.status(400).json({ message: 'Excel file appears to be empty or has no headers' });
        }

        worksheet.eachRow((row, rowNumber) => {
            if (rowNumber === 1) return;

            const rowData = {};
            row.eachCell((cell, colNumber) => {
                const header = headers[colNumber];
                if (header) {
                    let cellValue = cell.value;
                    if (cellValue && typeof cellValue === 'object') {
                        if (cellValue.text) cellValue = cellValue.text;
                        else if (cellValue.result) cellValue = cellValue.result;
                    }
                    rowData[header] = cellValue;
                }
            });
            if (Object.keys(rowData).length > 0) {
                data.push(rowData);
            }
        });

        if (data.length === 0) {
            return res.status(400).json({ message: 'Excel file contains no valid data rows' });
        }

        if (data.length > 500) {
            return res.status(400).json({ message: 'Maximum 500 members allowed per import' });
        }

        const club = await Club.findByPk(clubId);
        const currentTerm = club?.currentTerm || '2025-2026';

        const results = {
            total: data.length,
            added: 0,
            updated: 0,
            failed: 0,
            emailsSent: 0,
            details: {
                added: [],
                updated: [],
                failed: []
            }
        };

        const officerRoles = ['president', 'secretary', 'treasurer', 'advisor', 'assistant secretary', 'assistant treasurer'];

        for (let i = 0; i < data.length; i++) {
            const row = data[i];
            const rowNumber = i + 2;

            try {
                if (!row.Name || !row.Email || !row.Role) {
                    results.failed++;
                    results.details.failed.push({
                        row: rowNumber,
                        email: row.Email || 'N/A',
                        error: 'Missing required fields (Name, Email, or Role)'
                    });
                    continue;
                }

                const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                if (!emailRegex.test(row.Email)) {
                    results.failed++;
                    results.details.failed.push({
                        row: rowNumber,
                        email: row.Email,
                        error: 'Invalid email format'
                    });
                    continue;
                }

                const normEmail = row.Email.toLowerCase().trim();
                const name = String(row.Name).trim();
                const memberRole = String(row.Role).toLowerCase().trim();

                const existingUser = await User.findOne({ where: { email: normEmail } });
                const existingMember = await ClubMember.findOne({
                    where: { clubId, email: normEmail }
                });

                if (existingMember) {
                    existingMember.name = name;

                    const isCurrentOfficer = officerRoles.includes((existingMember.role || '').toLowerCase()) || existingMember.boardType === 'main';
                    const isImportGenericMember = ['member', 'club-member', 'user', ''].includes(memberRole);

                    if (!isCurrentOfficer || !isImportGenericMember) {
                        existingMember.role = row.Role;
                    }

                    if (row['Board Type'] && (!isCurrentOfficer || row['Board Type'] !== 'member')) {
                        existingMember.boardType = row['Board Type'];
                    }
                    if (row['Academic Year']) existingMember.academicYear = row['Academic Year'];
                    if (row['Year Joined']) {
                        const parsedDate = new Date(row['Year Joined']);
                        if (!isNaN(parsedDate.getTime())) existingMember.joinedAt = parsedDate;
                    }
                    await existingMember.save();

                    results.updated++;
                    results.details.updated.push({
                        name,
                        email: normEmail,
                        role: existingMember.role
                    });
                } else {
                    let joinedDate = new Date();
                    if (row['Year Joined']) {
                        const parsedDate = new Date(row['Year Joined']);
                        if (!isNaN(parsedDate.getTime())) joinedDate = parsedDate;
                    }

                    await ClubMember.create({
                        clubId,
                        name,
                        email: normEmail,
                        role: row.Role,
                        boardType: row['Board Type'] || 'member',
                        academicYear: row['Academic Year'] || '',
                        userId: existingUser ? String(existingUser.id) : null,
                        termYear: currentTerm,
                        isCurrent: true,
                        joinedAt: joinedDate
                    });

                    if (existingUser && existingUser.role === 'user') {
                        const isUserOfficer = officerRoles.includes((existingUser.role || '').toLowerCase());
                        if (!isUserOfficer) {
                            existingUser.role = 'club-member';
                            if (!existingUser.roles) existingUser.roles = [];
                            if (!existingUser.roles.includes('club-member')) existingUser.roles.push('club-member');
                            await existingUser.save();

                            await UserRole.findOrCreate({
                                where: { userId: existingUser.id, role: 'club-member' },
                                defaults: { userId: existingUser.id, role: 'club-member' }
                            });

                            broadcastToUser(String(existingUser.id), 'user_updated', {
                                action: 'bulk_import_assigned',
                                clubId,
                                role: existingUser.role
                            });
                        }
                    }

                    results.added++;
                    results.details.added.push({
                        name,
                        email: normEmail,
                        role: row.Role
                    });

                    // Send invitation email if user doesn't exist
                    if (!existingUser) {
                        try {
                            const signUpUrl = `${process.env.FRONTEND_URL}?page=signUp&email=${encodeURIComponent(normEmail)}`;
                            const result = await sendClubInvitationEmail({
                                name,
                                email: normEmail,
                                role: row.Role,
                                clubName: club?.name || 'a club',
                                signUpUrl
                            });

                            if (result && result.success) {
                                results.emailsSent++;
                            }
                        } catch (emailError) {
                            console.error('Error sending invitation email:', emailError);
                        }
                    }
                }
            } catch (error) {
                console.error(`Error processing row ${rowNumber}:`, error);
                results.failed++;
                results.details.failed.push({
                    row: rowNumber,
                    email: row.Email || 'N/A',
                    error: error.message || 'Unknown error'
                });
            }
        }

        // Update club members count
        const totalClubMembers = await ClubMember.count({ where: { clubId, isCurrent: true } });
        if (club) {
            await club.update({ members: totalClubMembers });
        }

        emitClubMembersUpdated(clubId);

        res.json({
            success: true,
            message: 'Bulk import completed',
            summary: {
                total: results.total,
                added: results.added,
                updated: results.updated,
                failed: results.failed,
                emailsSent: results.emailsSent
            },
            details: results.details
        });

    } catch (error) {
        console.error('Bulk import error:', error);
        res.status(500).json({
            message: 'Failed to import members',
            error: error.message
        });
    }
});

// Export members to Excel
router.get('/:clubId/members/export', verifyToken, async (req, res) => {
    try {
        const { clubId } = req.params;
        const { id: userId, role } = req.user;

        if (role !== 'admin') {
            const officer = await ClubMember.findOne({
                where: {
                    clubId,
                    [Op.or]: [
                        { userId: String(userId) },
                        { email: (req.user.email || '').toLowerCase().trim() }
                    ],
                    [Op.or]: [
                        { role: { [Op.in]: ['Secretary', 'President', 'Treasurer', 'Advisor', 'secretary', 'president', 'treasurer', 'advisor', 'club-secretary'] } },
                        { boardType: { [Op.in]: ['main', 'executive'] } }
                    ]
                }
            });
            if (!officer) {
                return res.status(403).json({ message: 'Unauthorized to export members for this club' });
            }
        }

        const members = await ClubMember.findAll({ where: { clubId } });

        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Members');

        worksheet.columns = [
            { header: 'Name', key: 'name', width: 20 },
            { header: 'Email', key: 'email', width: 30 },
            { header: 'Role', key: 'role', width: 15 },
            { header: 'Board Type', key: 'boardType', width: 15 },
            { header: 'Academic Year', key: 'academicYear', width: 15 },
            { header: 'Year Joined', key: 'joinedAt', width: 15 }
        ];

        members.forEach(member => {
            worksheet.addRow({
                name: member.name || '',
                email: member.email || '',
                role: member.role || '',
                boardType: member.boardType || '',
                academicYear: member.academicYear || '',
                joinedAt: member.joinedAt ? new Date(member.joinedAt).getFullYear() : ''
            });
        });

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=members.xlsx');

        await workbook.xlsx.write(res);
        res.end();
    } catch (error) {
        console.error('Export error:', error);
        if (!res.headersSent) {
            res.status(500).json({ message: 'Failed to export members', error: error.message });
        }
    }
});

// Download members template
router.get('/template/members', async (req, res) => {
    try {
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Template');

        worksheet.columns = [
            { header: 'Name', key: 'name', width: 20 },
            { header: 'Email', key: 'email', width: 30 },
            { header: 'Role', key: 'role', width: 15 },
            { header: 'Board Type', key: 'boardType', width: 15 },
            { header: 'Academic Year', key: 'academicYear', width: 15 },
            { header: 'Year Joined', key: 'joinedAt', width: 15 }
        ];

        worksheet.addRow({
            name: 'John Doe',
            email: 'john@example.com',
            role: 'member',
            boardType: 'member',
            academicYear: 'SY',
            joinedAt: '2023'
        });
        worksheet.addRow({
            name: 'Jane Smith',
            email: 'jane@example.com',
            role: 'club-secretary',
            boardType: 'core',
            academicYear: 'TY',
            joinedAt: '2022'
        });

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=template.xlsx');

        await workbook.xlsx.write(res);
        res.end();
    } catch (error) {
        console.error('Template error:', error);
        res.status(500).json({ message: 'Failed to download template', error: error.message });
    }
});

export default router;
