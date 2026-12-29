/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('notifications', {
        id:         { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        title:      { type: DataTypes.STRING(512),      allowNull: false },
        message:    { type: DataTypes.TEXT,             allowNull: false },
        user_id:    { type: DataTypes.INTEGER.UNSIGNED, allowNull: true,  defaultValue: null },
        read:       { type: DataTypes.BOOLEAN,          allowNull: false, defaultValue: false },
        type:       { type: DataTypes.STRING(50),       allowNull: false, defaultValue: 'info' },
        club_id:    { type: DataTypes.INTEGER.UNSIGNED, allowNull: true,  defaultValue: null },
        related_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true,  defaultValue: null },
        created_at: { type: DataTypes.DATE,             allowNull: false, defaultValue: DataTypes.NOW },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addConstraint('notifications', {
        fields: ['user_id'], type: 'foreign key', name: 'fk_notifications_user',
        references: { table: 'users', field: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
    await qi.addConstraint('notifications', {
        fields: ['club_id'], type: 'foreign key', name: 'fk_notifications_club',
        references: { table: 'clubs', field: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
    await qi.addIndex('notifications', ['user_id', 'created_at'], { name: 'idx_notifications_user_created' });
    await qi.addIndex('notifications', ['club_id', 'created_at'], { name: 'idx_notifications_club_created' });
    await qi.addIndex('notifications', ['created_at'],             { name: 'idx_notifications_created_at' });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('notifications');
}
