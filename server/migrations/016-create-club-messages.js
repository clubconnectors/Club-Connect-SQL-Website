/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('club_messages', {
        id:          { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        club_id:     { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        club_name:   { type: DataTypes.STRING(255),      allowNull: false },
        sender_id:   { type: DataTypes.INTEGER.UNSIGNED, allowNull: true,  defaultValue: null },
        sender_name: { type: DataTypes.STRING(255),      allowNull: false },
        sender_role: { type: DataTypes.STRING(100),      allowNull: false },
        title:       { type: DataTypes.STRING(512),      allowNull: false },
        body:        { type: DataTypes.TEXT,             allowNull: false },
        created_at:  { type: DataTypes.DATE,             allowNull: false, defaultValue: DataTypes.NOW },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addConstraint('club_messages', {
        fields: ['club_id'], type: 'foreign key', name: 'fk_club_messages_club',
        references: { table: 'clubs', field: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
    await qi.addConstraint('club_messages', {
        fields: ['sender_id'], type: 'foreign key', name: 'fk_club_messages_sender',
        references: { table: 'users', field: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE',
    });
    await qi.addIndex('club_messages', ['club_id', 'created_at'], { name: 'idx_club_messages_club_created' });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('club_messages');
}
