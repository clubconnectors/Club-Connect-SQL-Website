import { Sequelize } from 'sequelize';
import 'dotenv/config';

const sequelize = new Sequelize(
    process.env.MYSQL_DATABASE || 'club_connect_dev',
    process.env.MYSQL_USER     || 'clubconnect_dev',
    process.env.MYSQL_PASSWORD || '',
    {
        host:    process.env.MYSQL_HOST || '127.0.0.1',
        port:    parseInt(process.env.MYSQL_PORT || '3306', 10),
        dialect: 'mysql',
        dialectOptions: { charset: 'utf8mb4' },
        define: {
            charset:   'utf8mb4',
            collate:   'utf8mb4_unicode_ci',
            underscored: false,
            timestamps: false,
        },
        logging: process.env.NODE_ENV === 'development'
            ? (msg) => console.log('[SQL]', msg)
            : false,
        pool: { max: 10, min: 0, acquire: 30000, idle: 10000 },
    }
);

export default sequelize;
