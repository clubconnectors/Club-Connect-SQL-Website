/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('user_roles', {
        id:      { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        user_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        role:    { type: DataTypes.ENUM('user','club-member','admin','secretary','president','treasurer','advisor','club-secretary','student','cabinet-member','teacher'), allowNull: false },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addConstraint('user_roles', {
        fields: ['user_id'],
        type: 'foreign key',
        name: 'fk_user_roles_user',
        references: { table: 'users', field: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
    });
    await qi.addIndex('user_roles', ['user_id'], { name: 'idx_user_roles_user_id' });
    await qi.addIndex('user_roles', ['user_id', 'role'], { name: 'uq_user_roles_user_role', unique: true });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('user_roles');
}
