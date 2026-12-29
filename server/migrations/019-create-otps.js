/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('otps', {
        id:         { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        email:      { type: DataTypes.STRING(255),      allowNull: false },
        purpose:    { type: DataTypes.ENUM('signup','delete_account','change_password'), allowNull: false },
        otp:        { type: DataTypes.STRING(10),       allowNull: false },
        attempts:   { type: DataTypes.TINYINT.UNSIGNED, allowNull: false, defaultValue: 0 },
        created_at: { type: DataTypes.DATE,             allowNull: false, defaultValue: DataTypes.NOW },
        expires_at: { type: DataTypes.DATE,             allowNull: false },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addIndex('otps', ['email', 'purpose'], { name: 'idx_otps_email_purpose' });
    await qi.addIndex('otps', ['expires_at'],        { name: 'idx_otps_expires_at' });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('otps');
}
