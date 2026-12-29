/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('tasks', {
        id:                  { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        title:               { type: DataTypes.STRING(512),      allowNull: false },
        description:         { type: DataTypes.TEXT,             allowNull: false, defaultValue: '' },
        club_id:             { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        status:              { type: DataTypes.ENUM('pending','in-progress','completed'), allowNull: false, defaultValue: 'pending' },
        deadline:            { type: DataTypes.DATE,             allowNull: true,  defaultValue: null },
        related_event_id:    { type: DataTypes.INTEGER.UNSIGNED, allowNull: true,  defaultValue: null },
        related_event_title: { type: DataTypes.STRING(512),      allowNull: false, defaultValue: '' },
        created_by:          { type: DataTypes.STRING(255),      allowNull: false },
        created_by_id:       { type: DataTypes.INTEGER.UNSIGNED, allowNull: true,  defaultValue: null },
        created_at:          { type: DataTypes.DATE,             allowNull: false, defaultValue: DataTypes.NOW },
        updated_at:          { type: DataTypes.DATE,             allowNull: false, defaultValue: DataTypes.NOW },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addConstraint('tasks', {
        fields: ['club_id'], type: 'foreign key', name: 'fk_tasks_club',
        references: { table: 'clubs', field: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
    await qi.addConstraint('tasks', {
        fields: ['related_event_id'], type: 'foreign key', name: 'fk_tasks_event',
        references: { table: 'posts', field: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE',
    });
    await qi.addConstraint('tasks', {
        fields: ['created_by_id'], type: 'foreign key', name: 'fk_tasks_creator',
        references: { table: 'users', field: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE',
    });
    await qi.addIndex('tasks', ['club_id'],  { name: 'idx_tasks_club_id' });
    await qi.addIndex('tasks', ['status'],   { name: 'idx_tasks_status' });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('tasks');
}
