/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('user_liked_clubs', {
        id:         { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        user_id:    { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        club_id:    { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        liked_at:   { type: DataTypes.DATE,             allowNull: false, defaultValue: DataTypes.NOW },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addConstraint('user_liked_clubs', {
        fields: ['user_id'], type: 'foreign key', name: 'fk_ulc_user',
        references: { table: 'users', field: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
    await qi.addConstraint('user_liked_clubs', {
        fields: ['club_id'], type: 'foreign key', name: 'fk_ulc_club',
        references: { table: 'clubs', field: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
    await qi.addIndex('user_liked_clubs', ['user_id', 'club_id'], { name: 'uq_user_liked_clubs', unique: true });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('user_liked_clubs');
}
