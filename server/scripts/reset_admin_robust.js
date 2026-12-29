/**
 * reset_admin_robust.js — Sequelize/MySQL version
 * Usage: node scripts/reset_admin_robust.js <email> [password]
 */

import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

import { User, sequelize } from '../models/index.js';

const resetAdmin = async () => {
    try {
        const email = process.argv[2];
        const password = process.argv[3] || 'admin';

        if (!email) {
            console.error('Usage: node scripts/reset_admin_robust.js <email> [password]');
            process.exit(1);
        }

        await sequelize.authenticate();
        console.log('Connected to MySQL (club_connect_dev)');

        const hashedPassword = await bcrypt.hash(password, 10);

        const [user, created] = await User.upsert({
            email,
            password: hashedPassword,
            name: 'Super Admin',
            role: 'admin',
        });

        console.log('SUCCESS: Admin user', created ? 'created.' : 'updated.');
        console.log('Email:', email);
        console.log('Password set to:', password);

        await sequelize.close();
        process.exit(0);
    } catch (error) {
        console.error('FATAL ERROR:', error.message);
        process.exit(1);
    }
};

resetAdmin();
