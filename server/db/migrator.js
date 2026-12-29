import { umzug, sequelize } from './migrate.js';

const cmd = process.argv[2];

try {
    if (cmd === 'up')          { await umzug.up();            console.log('All migrations applied.'); }
    else if (cmd === 'down')        { await umzug.down();          console.log('Last migration reverted.'); }
    else if (cmd === 'down:all' || cmd === 'reset') { await umzug.down({ to: 0 }); console.log('All migrations reverted.'); }
    else if (cmd === 'status') {
        const pending  = await umzug.pending();
        const executed = await umzug.executed();
        console.log('Executed:', executed.map(m => m.name));
        console.log('Pending:',  pending.map(m  => m.name));
    } else {
        console.error('Usage: node db/migrator.js <up|down|down:all|status>');
        process.exit(1);
    }
} catch (err) {
    console.error('Migration error:', err.message);
    process.exit(1);
} finally {
    await sequelize.close();
}
