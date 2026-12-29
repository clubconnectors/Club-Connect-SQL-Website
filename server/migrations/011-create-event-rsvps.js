/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('event_rsvps', {
        id:              { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        event_id:        { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        user_id:         { type: DataTypes.INTEGER.UNSIGNED, allowNull: true,  defaultValue: null },
        name:            { type: DataTypes.STRING(255),      allowNull: false },
        email:           { type: DataTypes.STRING(255),      allowNull: false },
        certificate_url: { type: DataTypes.TEXT,             allowNull: true,  defaultValue: null },
        rsvped_at:       { type: DataTypes.DATE,             allowNull: false, defaultValue: DataTypes.NOW },
        source:          { type: DataTypes.ENUM('rsvp','import','manual'), allowNull: false, defaultValue: 'rsvp' },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addConstraint('event_rsvps', {
        fields: ['event_id'], type: 'foreign key', name: 'fk_event_rsvps_post',
        references: { table: 'posts', field: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
    await qi.addConstraint('event_rsvps', {
        fields: ['user_id'], type: 'foreign key', name: 'fk_event_rsvps_user',
        references: { table: 'users', field: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE',
    });
    // Prevent duplicate RSVPs for same email on same event
    await qi.addIndex('event_rsvps', ['event_id', 'email'], { name: 'uq_event_rsvps_event_email', unique: true });
    await qi.addIndex('event_rsvps', ['event_id'],           { name: 'idx_event_rsvps_event_id' });
    await qi.addIndex('event_rsvps', ['user_id'],            { name: 'idx_event_rsvps_user_id' });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('event_rsvps');
}
