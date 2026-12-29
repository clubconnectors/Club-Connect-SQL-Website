/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('notification_read_by', {
        id:              { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        notification_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        user_id:         { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        read_at:         { type: DataTypes.DATE,             allowNull: false, defaultValue: DataTypes.NOW },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addConstraint('notification_read_by', {
        fields: ['notification_id'], type: 'foreign key', name: 'fk_nrb_notification',
        references: { table: 'notifications', field: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
    await qi.addConstraint('notification_read_by', {
        fields: ['user_id'], type: 'foreign key', name: 'fk_nrb_user',
        references: { table: 'users', field: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
    await qi.addIndex('notification_read_by', ['notification_id', 'user_id'], { name: 'uq_nrb_notif_user', unique: true });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('notification_read_by');
}
