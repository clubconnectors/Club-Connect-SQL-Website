/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.changeColumn('event_rsvps', 'source', {
        type: DataTypes.ENUM('rsvp', 'import', 'manual', 'auto-service'),
        allowNull: false,
        defaultValue: 'rsvp',
    });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.changeColumn('event_rsvps', 'source', {
        type: DataTypes.ENUM('rsvp', 'import', 'manual'),
        allowNull: false,
        defaultValue: 'rsvp',
    });
}
