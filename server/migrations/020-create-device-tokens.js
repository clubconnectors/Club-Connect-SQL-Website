/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('device_tokens', {
        id:         { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        token:      { type: DataTypes.TEXT,             allowNull: false },
        user_id:    { type: DataTypes.INTEGER.UNSIGNED, allowNull: true,  defaultValue: null },
        created_at: { type: DataTypes.DATE,             allowNull: false, defaultValue: DataTypes.NOW },
        updated_at: { type: DataTypes.DATE,             allowNull: false, defaultValue: DataTypes.NOW },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addConstraint('device_tokens', {
        fields: ['user_id'], type: 'foreign key', name: 'fk_device_tokens_user',
        references: { table: 'users', field: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE',
    });
    await qi.addIndex('device_tokens', ['user_id'], { name: 'idx_device_tokens_user_id' });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('device_tokens');
}
