/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('event_interests', {
        id:             { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        event_id:       { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        user_id:        { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        email:          { type: DataTypes.STRING(255),      allowNull: false },
        name:           { type: DataTypes.STRING(255),      allowNull: false },
        interested_at:  { type: DataTypes.DATE,             allowNull: false, defaultValue: DataTypes.NOW },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addConstraint('event_interests', {
        fields: ['event_id'], type: 'foreign key', name: 'fk_event_interests_post',
        references: { table: 'posts', field: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
    await qi.addConstraint('event_interests', {
        fields: ['user_id'], type: 'foreign key', name: 'fk_event_interests_user',
        references: { table: 'users', field: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
    await qi.addIndex('event_interests', ['event_id', 'user_id'], { name: 'uq_event_interests_event_user', unique: true });
    await qi.addIndex('event_interests', ['event_id'],             { name: 'idx_event_interests_event_id' });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('event_interests');
}
