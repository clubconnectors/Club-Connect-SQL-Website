/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('club_members', {
        id:               { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        club_id:          { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        user_id:          { type: DataTypes.INTEGER.UNSIGNED, allowNull: true, defaultValue: null },
        name:             { type: DataTypes.STRING(255),      allowNull: false },
        email:            { type: DataTypes.STRING(255),      allowNull: false },
        role:             { type: DataTypes.STRING(100),      allowNull: false, defaultValue: 'Member' },
        permission_role:  { type: DataTypes.STRING(50),       allowNull: true,  defaultValue: null },
        board_type:       { type: DataTypes.ENUM('main','executive','member'), allowNull: false, defaultValue: 'member' },
        academic_year:    { type: DataTypes.STRING(20),       allowNull: false, defaultValue: '' },
        profile_image:    { type: DataTypes.TEXT,             allowNull: false, defaultValue: '' },
        joined_at:        { type: DataTypes.DATE,             allowNull: false, defaultValue: DataTypes.NOW },
        term_year:        { type: DataTypes.STRING(20),       allowNull: false, defaultValue: '2026-2027' },
        is_current:       { type: DataTypes.BOOLEAN,          allowNull: false, defaultValue: true },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addConstraint('club_members', {
        fields: ['club_id'], type: 'foreign key', name: 'fk_club_members_club',
        references: { table: 'clubs', field: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
    await qi.addConstraint('club_members', {
        fields: ['user_id'], type: 'foreign key', name: 'fk_club_members_user',
        references: { table: 'users', field: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE',
    });
    // Unique: one member entry per club+email+term
    await qi.addIndex('club_members', ['club_id', 'email', 'term_year'], { name: 'uq_club_members_club_email_term', unique: true });
    await qi.addIndex('club_members', ['user_id'],    { name: 'idx_club_members_user_id' });
    await qi.addIndex('club_members', ['email'],      { name: 'idx_club_members_email' });
    await qi.addIndex('club_members', ['is_current'], { name: 'idx_club_members_is_current' });
    await qi.addIndex('club_members', ['term_year'],  { name: 'idx_club_members_term_year' });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('club_members');
}
