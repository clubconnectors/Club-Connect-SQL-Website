/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('user_fcm_tokens', {
        id:         { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        user_id:    { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        token:      { type: DataTypes.TEXT,             allowNull: false },
        created_at: { type: DataTypes.DATE,             allowNull: false, defaultValue: DataTypes.NOW },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addConstraint('user_fcm_tokens', {
        fields: ['user_id'],
        type: 'foreign key',
        name: 'fk_user_fcm_tokens_user',
        references: { table: 'users', field: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
    });
    await qi.addIndex('user_fcm_tokens', ['user_id'], { name: 'idx_user_fcm_tokens_user_id' });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('user_fcm_tokens');
}
