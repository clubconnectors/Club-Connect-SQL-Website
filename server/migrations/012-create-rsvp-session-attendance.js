/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('rsvp_session_attendance', {
        id:             { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        rsvp_id:        { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        session_number: { type: DataTypes.TINYINT.UNSIGNED, allowNull: false, defaultValue: 1 },
        status:         { type: DataTypes.ENUM('present','absent','pending'), allowNull: false, defaultValue: 'pending' },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addConstraint('rsvp_session_attendance', {
        fields: ['rsvp_id'], type: 'foreign key', name: 'fk_rsvp_session_rsvp',
        references: { table: 'event_rsvps', field: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
    await qi.addIndex('rsvp_session_attendance', ['rsvp_id', 'session_number'], { name: 'uq_rsvp_session_rsvp_session', unique: true });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('rsvp_session_attendance');
}
