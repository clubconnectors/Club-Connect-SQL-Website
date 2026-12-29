/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('users', {
        id:                      { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        email:                   { type: DataTypes.STRING(255),  allowNull: false, unique: true },
        password_hash:           { type: DataTypes.STRING(255),  allowNull: true  },
        name:                    { type: DataTypes.STRING(255),  allowNull: false },
        auth_provider:           { type: DataTypes.ENUM('local','google'), allowNull: false, defaultValue: 'local' },
        role:                    { type: DataTypes.ENUM('user','club-member','admin','secretary','president','treasurer','advisor','club-secretary','student','cabinet-member','teacher'), allowNull: false, defaultValue: 'user' },
        club_id:                 { type: DataTypes.INTEGER.UNSIGNED, allowNull: true, defaultValue: null },
        club_name:               { type: DataTypes.STRING(255),  allowNull: true,  defaultValue: null },
        bio:                     { type: DataTypes.TEXT,         allowNull: false, defaultValue: '' },
        profile_image:           { type: DataTypes.TEXT,         allowNull: false, defaultValue: '' },
        reset_password_token:    { type: DataTypes.STRING(512),  allowNull: true,  defaultValue: null },
        reset_password_expires:  { type: DataTypes.DATE,         allowNull: true,  defaultValue: null },
        reset_password_attempts: { type: DataTypes.TINYINT.UNSIGNED, allowNull: false, defaultValue: 0 },
        created_at:              { type: DataTypes.DATE,         allowNull: false, defaultValue: DataTypes.NOW },
        updated_at:              { type: DataTypes.DATE,         allowNull: false, defaultValue: DataTypes.NOW },
    }, {
        charset: 'utf8mb4',
        collate: 'utf8mb4_unicode_ci',
        engine: 'InnoDB',
    });
    await qi.addIndex('users', ['email'],      { name: 'idx_users_email' });
    await qi.addIndex('users', ['auth_provider'], { name: 'idx_users_auth_provider' });
    await qi.addIndex('users', ['role'],       { name: 'idx_users_role' });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('users');
}
