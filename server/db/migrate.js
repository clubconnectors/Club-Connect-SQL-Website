import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { Umzug, SequelizeStorage } from 'umzug';
import sequelize from './connection.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const umzug = new Umzug({
    migrations: {
        glob: path.resolve(__dirname, '../migrations/*.js').replace(/\\/g, '/'),
        resolve: ({ name, path: migPath }) => ({
            name,
            up:   async ({ context }) => {
                const fileUrl = pathToFileURL(migPath).href;
                const { up }   = await import(fileUrl);
                return up(context);
            },
            down: async ({ context }) => {
                const fileUrl = pathToFileURL(migPath).href;
                const { down } = await import(fileUrl);
                return down(context);
            },
        }),
    },
    context:  sequelize.getQueryInterface(),
    storage:  new SequelizeStorage({ sequelize, tableName: 'schema_migrations' }),
    logger:   console,
});

export { umzug, sequelize };
