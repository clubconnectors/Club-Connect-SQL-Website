/**
 * remove_admin.js — Sequelize/MySQL version
 * Usage: node scripts/remove_admin.js <email>
 */

import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

import { User, sequelize } from '../models/index.js';

const removeAdmin = async () => {
    try {
        const email = process.argv[2];

        if (!email) {
            console.error('Usage: node scripts/remove_admin.js <email>');
            process.exit(1);
        }

        await sequelize.authenticate();
        console.log('Connected to MySQL (club_connect_dev)');

        const user = await User.findOne({ where: { email } });

        if (!user) {
            console.log(`User not found with email: ${email}`);
            await sequelize.close();
            process.exit(0);
        }

        await user.update({ role: 'user' });

        console.log(`Successfully removed admin rights for: ${user.email}`);
        console.log(`New role: ${user.role}`);

        await sequelize.close();
        process.exit(0);
    } catch (error) {
        console.error('Error:', error.message);
        process.exit(1);
    }
};

removeAdmin();
