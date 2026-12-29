/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('post_attachments', {
        id:         { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        post_id:    { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        kind:       { type: DataTypes.ENUM('attachment','event_photo'), allowNull: false, defaultValue: 'attachment' },
        url:        { type: DataTypes.TEXT,             allowNull: false },
        public_id:  { type: DataTypes.STRING(512),      allowNull: true,  defaultValue: null },
        type:       { type: DataTypes.ENUM('image','video','pdf','link'), allowNull: false, defaultValue: 'image' },
        label:      { type: DataTypes.STRING(255),      allowNull: true,  defaultValue: null },
        sort_order: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false, defaultValue: 0 },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });
    await qi.addConstraint('post_attachments', {
        fields: ['post_id'], type: 'foreign key', name: 'fk_post_attachments_post',
        references: { table: 'posts', field: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
    await qi.addIndex('post_attachments', ['post_id', 'kind'], { name: 'idx_post_attachments_post_kind' });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('post_attachments');
}
