/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('task_assignees', {
        id:      { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        task_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        name:    { type: DataTypes.STRING(255),      allowNull: true,  defaultValue: null },
        email:   { type: DataTypes.STRING(255),      allowNull: false },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addConstraint('task_assignees', {
        fields: ['task_id'], type: 'foreign key', name: 'fk_task_assignees_task',
        references: { table: 'tasks', field: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
    await qi.addIndex('task_assignees', ['task_id'], { name: 'idx_task_assignees_task_id' });
    await qi.addIndex('task_assignees', ['email'],   { name: 'idx_task_assignees_email' });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('task_assignees');
}
