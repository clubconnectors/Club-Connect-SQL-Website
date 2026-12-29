/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('clubs', {
        id:               { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        name:             { type: DataTypes.STRING(255), allowNull: false, unique: true },
        slug:             { type: DataTypes.STRING(255), allowNull: true,  unique: true },
        description:      { type: DataTypes.TEXT,        allowNull: false, defaultValue: '' },
        full_form:        { type: DataTypes.STRING(512), allowNull: false, defaultValue: '' },
        whatsapp_url:     { type: DataTypes.TEXT,        allowNull: false, defaultValue: '' },
        instagram_url:    { type: DataTypes.TEXT,        allowNull: false, defaultValue: '' },
        linkedin_url:     { type: DataTypes.TEXT,        allowNull: false, defaultValue: '' },
        website_url:      { type: DataTypes.TEXT,        allowNull: false, defaultValue: '' },
        image:            { type: DataTypes.TEXT,        allowNull: false, defaultValue: '' },
        category:         { type: DataTypes.ENUM('technical','cultural','sports','academic','other'), allowNull: false, defaultValue: 'technical' },
        secretary_id:     { type: DataTypes.INTEGER.UNSIGNED, allowNull: true, defaultValue: null },
        secretary_email:  { type: DataTypes.STRING(255), allowNull: true, defaultValue: null },
        president_id:     { type: DataTypes.INTEGER.UNSIGNED, allowNull: true, defaultValue: null },
        president_email:  { type: DataTypes.STRING(255), allowNull: true, defaultValue: null },
        treasurer_id:     { type: DataTypes.INTEGER.UNSIGNED, allowNull: true, defaultValue: null },
        treasurer_email:  { type: DataTypes.STRING(255), allowNull: true, defaultValue: null },
        advisor_id:       { type: DataTypes.INTEGER.UNSIGNED, allowNull: true, defaultValue: null },
        advisor_email:    { type: DataTypes.STRING(255), allowNull: true, defaultValue: null },
        advisor_name:     { type: DataTypes.STRING(255), allowNull: true, defaultValue: null },
        current_term:     { type: DataTypes.STRING(20),  allowNull: false, defaultValue: '2026-2027' },
        members:          { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
        created_at:       { type: DataTypes.DATE,        allowNull: false, defaultValue: DataTypes.NOW },
        updated_at:       { type: DataTypes.DATE,        allowNull: false, defaultValue: DataTypes.NOW },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addIndex('clubs', ['slug'],     { name: 'idx_clubs_slug' });
    await qi.addIndex('clubs', ['category'], { name: 'idx_clubs_category' });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('clubs');
}
