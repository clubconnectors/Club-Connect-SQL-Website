import jwt from 'jsonwebtoken';
import { Op } from 'sequelize';
import { Club, ClubMember } from '../models/index.js';

export const verifyToken = (req, res, next) => {
    const token = req.header('Authorization')?.split(' ')[1];

    if (!token) {
        return res.status(401).json({ message: 'Access denied. No token provided.' });
    }

    try {
        if (!process.env.JWT_SECRET) {
            throw new Error('JWT_SECRET is not defined');
        }
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = decoded;
        next();
    } catch (err) {
        console.error("Token verification error:", err.message);
        res.status(400).json({ message: 'Invalid token.' });
    }
};

export const verifyTokenOptional = (req, res, next) => {
    const token = req.header('Authorization')?.split(' ')[1];

    if (!token) {
        return next();
    }

    try {
        if (!process.env.JWT_SECRET) {
            throw new Error('JWT_SECRET is not defined');
        }
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = decoded;
        next();
    } catch (err) {
        // Optional token, so if invalid, just proceed as guest
        next();
    }
};

// System-wide Super Admin only
export const verifySuperAdmin = (req, res, next) => {
    verifyToken(req, res, () => {
        if (req.user.role === 'admin') {
            next();
        } else {
            res.status(403).json({ message: 'Access denied. Super Admin privileges required.' });
        }
    });
};

async function resolveClub(clubIdentifier) {
    if (!clubIdentifier) return null;
    const num = Number(clubIdentifier);
    const conditions = [{ slug: String(clubIdentifier) }, { name: String(clubIdentifier) }];
    if (!isNaN(num) && num > 0) {
        conditions.unshift({ id: num });
    }
    return Club.findOne({ where: { [Op.or]: conditions } });
}

function buildUserMatch(reqUser) {
    const emailLower = (reqUser.email || '').toLowerCase().trim();
    const userIdNum = Number(reqUser.id);
    const orConds = [{ email: emailLower }];
    if (!isNaN(userIdNum) && userIdNum > 0) {
        orConds.push({ userId: userIdNum });
    }
    return { [Op.or]: orConds };
}

// Check if user is an officer OF THE SPECIFIC CLUB in the route params OR body
export const verifyClubOfficer = async (req, res, next) => {
    verifyToken(req, res, async () => {
        try {
            if (req.user.role === 'admin') {
                return next();
            }

            const rawClubId = req.params.id || req.params.clubId || req.body.clubId;
            if (!rawClubId) {
                return res.status(400).json({ message: 'Club ID is required for authorization check.' });
            }

            const club = await resolveClub(rawClubId);
            const resolvedClubId = club ? club.id : (!isNaN(Number(rawClubId)) ? Number(rawClubId) : null);

            if (!resolvedClubId) {
                return res.status(404).json({ message: 'Club not found for authorization check.' });
            }

            const emailLower = (req.user.email || '').toLowerCase().trim();
            let isDirectOfficer = false;
            let resolvedDirectRole = null;

            if (club) {
                if (club.presidentEmail?.toLowerCase() === emailLower) {
                    isDirectOfficer = true;
                    resolvedDirectRole = 'President';
                } else if (club.secretaryEmail?.toLowerCase() === emailLower) {
                    isDirectOfficer = true;
                    resolvedDirectRole = 'Secretary';
                } else if (club.treasurerEmail?.toLowerCase() === emailLower) {
                    isDirectOfficer = true;
                    resolvedDirectRole = 'Treasurer';
                } else if (club.advisorEmail?.toLowerCase() === emailLower) {
                    isDirectOfficer = true;
                    resolvedDirectRole = 'Advisor';
                }
            }

            const officerMember = await ClubMember.findOne({
                where: {
                    clubId: resolvedClubId,
                    [Op.and]: [
                        buildUserMatch(req.user),
                        {
                            [Op.or]: [
                                { role: ['Secretary', 'President', 'Treasurer', 'Advisor', 'secretary', 'president', 'treasurer', 'advisor'] },
                                { permissionRole: ['president', 'secretary', 'treasurer', 'advisor'] },
                                { boardType: ['main', 'executive'] },
                            ]
                        }
                    ]
                }
            });

            if (isDirectOfficer || officerMember) {
                if (isDirectOfficer && resolvedDirectRole) {
                    const existingMember = await ClubMember.findOne({
                        where: {
                            clubId: resolvedClubId,
                            ...buildUserMatch(req.user)
                        }
                    });

                    if (existingMember) {
                        let needsSave = false;
                        if (existingMember.role !== resolvedDirectRole) {
                            existingMember.role = resolvedDirectRole;
                            needsSave = true;
                        }
                        if (existingMember.boardType !== 'main') {
                            existingMember.boardType = 'main';
                            needsSave = true;
                        }
                        if (needsSave) {
                            await existingMember.save();
                        }
                    } else {
                        await ClubMember.create({
                            clubId: resolvedClubId,
                            userId: Number(req.user.id) || null,
                            name: req.user.name || resolvedDirectRole,
                            email: emailLower,
                            role: resolvedDirectRole,
                            boardType: 'main'
                        });
                    }
                }

                if (officerMember && !officerMember.userId && req.user.id) {
                    officerMember.userId = Number(req.user.id);
                    await officerMember.save();
                }

                return next();
            }

            res.status(403).json({
                message: 'Access denied. You are not an officer of this club.',
                debugInfo: {
                    clubId: rawClubId,
                    userId: req.user.id,
                    email: req.user.email
                }
            });
        } catch (error) {
            console.error('Club Officer Auth Error:', error);
            res.status(500).json({ message: 'Server authorization error' });
        }
    });
};

// Check if user is a member (or officer) of the club
export const verifyClubMember = async (req, res, next) => {
    verifyToken(req, res, async () => {
        try {
            if (req.user.role === 'admin') {
                return next();
            }

            const rawClubId = req.params.id || req.params.clubId || req.body.clubId;
            if (!rawClubId) {
                return res.status(400).json({ message: 'Club ID is required for authorization check.' });
            }

            const club = await resolveClub(rawClubId);
            const resolvedClubId = club ? club.id : (!isNaN(Number(rawClubId)) ? Number(rawClubId) : null);

            if (!resolvedClubId) {
                return res.status(404).json({ message: 'Club not found for authorization check.' });
            }

            const member = await ClubMember.findOne({
                where: {
                    clubId: resolvedClubId,
                    ...buildUserMatch(req.user)
                }
            });

            if (member) {
                if (!member.userId && req.user.id) {
                    member.userId = Number(req.user.id);
                    await member.save();
                }
                return next();
            }

            res.status(403).json({ message: 'Access denied. You are not a member of this club.' });
        } catch (error) {
            console.error('Club Member Auth Error:', error);
            res.status(500).json({ message: 'Server authorization error' });
        }
    });
};

// Check if user is a member management officer (President, Secretary, Advisor)
export const verifyMemberManagementOfficer = async (req, res, next) => {
    verifyToken(req, res, async () => {
        try {
            if (req.user.role === 'admin') {
                return next();
            }

            const rawClubId = req.params.id || req.params.clubId || req.body.clubId;
            if (!rawClubId) {
                return res.status(400).json({ message: 'Club ID is required for authorization check.' });
            }

            const club = await resolveClub(rawClubId);
            const resolvedClubId = club ? club.id : (!isNaN(Number(rawClubId)) ? Number(rawClubId) : null);

            if (!resolvedClubId) {
                return res.status(404).json({ message: 'Club not found for authorization check.' });
            }

            const emailLower = (req.user.email || '').toLowerCase().trim();
            let isDirectOfficer = false;

            if (club) {
                if (
                    club.presidentEmail?.toLowerCase() === emailLower ||
                    club.secretaryEmail?.toLowerCase() === emailLower ||
                    club.advisorEmail?.toLowerCase() === emailLower
                ) {
                    isDirectOfficer = true;
                }
            }

            const officerMember = await ClubMember.findOne({
                where: {
                    clubId: resolvedClubId,
                    [Op.and]: [
                        buildUserMatch(req.user),
                        {
                            boardType: 'main',
                            [Op.or]: [
                                { role: ['Secretary', 'President', 'Advisor', 'secretary', 'president', 'advisor'] },
                                { permissionRole: ['president', 'secretary'] }
                            ]
                        }
                    ]
                }
            });

            if (isDirectOfficer || officerMember) {
                return next();
            }

            res.status(403).json({
                message: 'Access denied. Only the President, Secretary, or Advisor can manage members.',
                debugInfo: { clubId: rawClubId, userId: req.user.id, email: req.user.email }
            });
        } catch (error) {
            console.error('Member Management Auth Error:', error);
            res.status(500).json({ message: 'Server authorization error' });
        }
    });
};

// Check if user can edit club details
export const verifyClubDetailsOfficer = async (req, res, next) => {
    verifyToken(req, res, async () => {
        try {
            if (req.user.role === 'admin') {
                return next();
            }

            const rawClubId = req.params.id || req.params.clubId || req.body.clubId;
            if (!rawClubId) {
                return res.status(400).json({ message: 'Club ID is required for authorization check.' });
            }

            const club = await resolveClub(rawClubId);
            const resolvedClubId = club ? club.id : (!isNaN(Number(rawClubId)) ? Number(rawClubId) : null);

            if (!resolvedClubId) {
                return res.status(404).json({ message: 'Club not found for authorization check.' });
            }

            const emailLower = (req.user.email || '').toLowerCase().trim();
            let isDirectOfficer = false;

            if (club) {
                if (
                    club.presidentEmail?.toLowerCase() === emailLower ||
                    club.secretaryEmail?.toLowerCase() === emailLower ||
                    club.treasurerEmail?.toLowerCase() === emailLower ||
                    club.advisorEmail?.toLowerCase() === emailLower
                ) {
                    isDirectOfficer = true;
                }
            }

            if (isDirectOfficer) {
                return next();
            }

            const officerMember = await ClubMember.findOne({
                where: {
                    clubId: resolvedClubId,
                    [Op.and]: [
                        buildUserMatch(req.user),
                        {
                            boardType: 'main',
                            [Op.or]: [
                                { role: ['Secretary', 'President', 'Treasurer', 'Advisor', 'secretary', 'president', 'treasurer', 'advisor'] },
                                { permissionRole: ['president', 'secretary', 'treasurer'] }
                            ]
                        }
                    ]
                }
            });

            if (officerMember) {
                return next();
            }

            res.status(403).json({
                message: 'Access denied. Only the President, Secretary, Treasurer, or Advisor can edit club details.',
                debugInfo: { clubId: rawClubId, userId: req.user.id, email: req.user.email }
            });
        } catch (error) {
            console.error('Club Details Officer Auth Error:', error);
            res.status(500).json({ message: 'Server authorization error' });
        }
    });
};

// Check if user is an event officer (President, Secretary, Assistant Secretary)
export const verifyEventOfficer = async (req, res, next) => {
    verifyToken(req, res, async () => {
        try {
            if (req.user.role === 'admin') {
                return next();
            }

            const rawClubId = req.params.id || req.params.clubId || req.body.clubId;
            if (!rawClubId) {
                return res.status(400).json({ message: 'Club ID is required for authorization check.' });
            }

            const club = await resolveClub(rawClubId);
            const resolvedClubId = club ? club.id : (!isNaN(Number(rawClubId)) ? Number(rawClubId) : null);

            if (!resolvedClubId) {
                return res.status(404).json({ message: 'Club not found for authorization check.' });
            }

            const emailLower = (req.user.email || '').toLowerCase().trim();
            let isDirectOfficer = false;

            if (club) {
                if (
                    club.presidentEmail?.toLowerCase() === emailLower ||
                    club.secretaryEmail?.toLowerCase() === emailLower
                ) {
                    isDirectOfficer = true;
                }
            }

            if (isDirectOfficer) {
                req.isTYOfficer = true;
                return next();
            }

            // 1. Check if user is TY Main Board President or Secretary
            const tyOfficer = await ClubMember.findOne({
                where: {
                    clubId: resolvedClubId,
                    [Op.and]: [
                        buildUserMatch(req.user),
                        {
                            boardType: 'main',
                            [Op.or]: [
                                { role: ['Secretary', 'President', 'secretary', 'president'] },
                                { permissionRole: ['president', 'secretary'] }
                            ]
                        }
                    ]
                }
            });

            if (tyOfficer) {
                req.isTYOfficer = true;
                return next();
            }

            // 2. Check if user is SY Executive Board member (or Assistant role)
            const syMember = await ClubMember.findOne({
                where: {
                    clubId: resolvedClubId,
                    [Op.and]: [
                        buildUserMatch(req.user),
                        {
                            [Op.or]: [
                                { boardType: 'executive' },
                                { role: { [Op.like]: '%assistant%' } }
                            ]
                        }
                    ]
                }
            });

            if (syMember) {
                req.isSYMember = true;
                return next();
            }

            res.status(403).json({
                message: 'Access denied. Only club officers or executive board members can create events.',
                debugInfo: { clubId: rawClubId, userId: req.user.id, email: req.user.email }
            });
        } catch (error) {
            console.error('Event Officer Auth Error:', error);
            res.status(500).json({ message: 'Server authorization error' });
        }
    });
};
