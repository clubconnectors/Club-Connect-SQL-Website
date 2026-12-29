/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('club_departments', {
        id:         { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        club_id:    { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        department: { type: DataTypes.ENUM(
            'Computer Science(CSE)',
            'Information Technology(IT)',
            'Artificial Intelligence and Machine Learning(AIML)',
            'Electronics',
            'Electrical Engineering',
            'Mechanical',
            'Civil',
            'Robotics'
        ), allowNull: false },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addConstraint('club_departments', {
        fields: ['club_id'],
        type: 'foreign key',
        name: 'fk_club_departments_club',
        references: { table: 'clubs', field: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
    });
    await qi.addIndex('club_departments', ['club_id'],                { name: 'idx_club_depts_club_id' });
    await qi.addIndex('club_departments', ['club_id', 'department'], { name: 'uq_club_depts_club_dept', unique: true });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('club_departments');
}
