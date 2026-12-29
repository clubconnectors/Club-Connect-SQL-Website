/**
 * check_admin_status.js — Sequelize/MySQL version
 * Usage: node scripts/check_admin_status.js
 */

import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

import { User, UserRole, Op, sequelize } from '../models/index.js';

const checkAdmin = async () => {
    try {
        await sequelize.authenticate();
        console.log('Connected to MySQL (club_connect_dev)');

        const admins = await User.findAll({
            where: { role: 'admin' },
        });

        const superAdmins = await User.findAll({
            include: [{
                model: UserRole,
                as: 'userRoles',
                where: { role: 'super_admin' },
                required: true,
            }],
        });

        if (admins.length > 0 || superAdmins.length > 0) {
            console.log(`\nFound ${admins.length} admin(s) and ${superAdmins.length} super_admin role(s):\n`);
            admins.forEach(user => {
                console.log('- Email:', user.email);
                console.log('  Role:', user.role);
                console.log('  Password Hash:', user.password ? user.password.substring(0, 10) + '...' : 'N/A');
            });
        } else {
            console.log('No Admins FOUND');
        }

        await sequelize.close();
        process.exit(0);
    } catch (error) {
        console.error('Error:', error.message);
        process.exit(1);
    }
};

checkAdmin();
