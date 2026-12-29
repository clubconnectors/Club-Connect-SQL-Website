/**
 * check_users.js — Sequelize/MySQL version
 * Usage: node scripts/check_users.js
 */

import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

import { User, UserRole, sequelize } from '../models/index.js';

const checkUsers = async () => {
    try {
        await sequelize.authenticate();
        console.log('Connected to MySQL (club_connect_dev)');

        const users = await User.findAll({
            include: [{ model: UserRole, as: 'userRoles' }],
            order: [['createdAt', 'DESC']],
        });

        console.log(`\n--- USERS IN DB (${users.length} total) ---`);
        users.forEach(u => {
            console.log(JSON.stringify({
                id: u.id,
                email: u.email,
                name: u.name,
                role: u.role,
                extraRoles: u.userRoles?.map(r => r.role),
                createdAt: u.createdAt,
            }, null, 2));
        });
        console.log('-------------------');

        await sequelize.close();
        process.exit(0);
    } catch (error) {
        console.error('Error:', error.message);
        process.exit(1);
    }
};

checkUsers();
