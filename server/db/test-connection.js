// Run: node db/test-connection.js
// Verifies that Sequelize can reach the local MySQL database.
import 'dotenv/config';
import sequelize from './connection.js';

try {
    await sequelize.authenticate();
    console.log('[OK] MySQL connection established.');
    const [rows] = await sequelize.query(
        'SHOW DATABASES LIKE ?;',
        { replacements: [process.env.MYSQL_DATABASE] }
    );
    if (rows.length > 0) {
        console.log('[OK] Database exists:', process.env.MYSQL_DATABASE);
    } else {
        console.warn('[WARN] Database NOT found:', process.env.MYSQL_DATABASE);
    }
    const [tables] = await sequelize.query('SHOW TABLES;');
    if (tables.length === 0) {
        console.log('Tables: (empty — ready for migration)');
    } else {
        console.log('Tables:', tables.map(t => Object.values(t)[0]).join(', '));
    }
} catch (err) {
    console.error('[FAIL] Connection error:', err.message);
    process.exit(1);
} finally {
    await sequelize.close();
}
