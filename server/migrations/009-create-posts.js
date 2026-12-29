/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.createTable('posts', {
        id:                        { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
        title:                     { type: DataTypes.STRING(512),  allowNull: false },
        content:                   { type: DataTypes.TEXT,          allowNull: false },
        image:                     { type: DataTypes.TEXT,          allowNull: false, defaultValue: '' },
        cover_image:               { type: DataTypes.TEXT,          allowNull: false, defaultValue: '' },
        type:                      { type: DataTypes.ENUM('event','announcement','post','service'), allowNull: false, defaultValue: 'post' },
        visibility:                { type: DataTypes.ENUM('public','private'), allowNull: false, defaultValue: 'public' },
        status:                    { type: DataTypes.ENUM('draft','published'), allowNull: false, defaultValue: 'published' },
        club_id:                   { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
        club_name:                 { type: DataTypes.STRING(255), allowNull: false },
        club_image:                { type: DataTypes.TEXT,         allowNull: true, defaultValue: null },
        author_id:                 { type: DataTypes.INTEGER.UNSIGNED, allowNull: true, defaultValue: null },
        author_name:               { type: DataTypes.STRING(255), allowNull: true, defaultValue: null },
        // Event-specific
        event_date:                { type: DataTypes.DATEONLY,     allowNull: true, defaultValue: null },
        time:                      { type: DataTypes.STRING(100),  allowNull: true, defaultValue: null },
        time_from:                 { type: DataTypes.STRING(50),   allowNull: true, defaultValue: null },
        time_to:                   { type: DataTypes.STRING(50),   allowNull: true, defaultValue: null },
        location:                  { type: DataTypes.STRING(512),  allowNull: true, defaultValue: null },
        location_type:             { type: DataTypes.ENUM('campus','external'), allowNull: false, defaultValue: 'campus' },
        location_url:              { type: DataTypes.TEXT,         allowNull: true, defaultValue: null },
        // Registration
        registration_start:        { type: DataTypes.DATEONLY,     allowNull: true, defaultValue: null },
        registration_start_time:   { type: DataTypes.STRING(50),   allowNull: true, defaultValue: null },
        registration_end:          { type: DataTypes.DATEONLY,     allowNull: true, defaultValue: null },
        registration_end_time:     { type: DataTypes.STRING(50),   allowNull: true, defaultValue: null },
        registration_link:         { type: DataTypes.TEXT,         allowNull: true, defaultValue: null },
        response_spreadsheet_url:  { type: DataTypes.TEXT,         allowNull: true, defaultValue: null },
        event_whatsapp_link:       { type: DataTypes.TEXT,         allowNull: true, defaultValue: null },
        total_sessions:            { type: DataTypes.TINYINT.UNSIGNED, allowNull: false, defaultValue: 1 },
        // Related event
        related_event_id:          { type: DataTypes.INTEGER.UNSIGNED, allowNull: true, defaultValue: null },
        related_event_title:       { type: DataTypes.STRING(512),  allowNull: true, defaultValue: null },
        // Stats
        likes:                     { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
        rsvps:                     { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
        // Budget
        budget_image:              { type: DataTypes.TEXT,         allowNull: true, defaultValue: null },
        budget_verified:           { type: DataTypes.BOOLEAN,      allowNull: false, defaultValue: false },
        budget_verified_by:        { type: DataTypes.INTEGER.UNSIGNED, allowNull: true, defaultValue: null },
        budget_verified_at:        { type: DataTypes.DATE,         allowNull: true, defaultValue: null },
        // Certificate template (stored as JSON)
        certificate_template:      { type: DataTypes.JSON,         allowNull: true, defaultValue: null },
        // Report
        report_url:                { type: DataTypes.TEXT,         allowNull: true, defaultValue: null },
        report_filename:           { type: DataTypes.STRING(512),  allowNull: true, defaultValue: null },
        report_submitted_by:       { type: DataTypes.INTEGER.UNSIGNED, allowNull: true, defaultValue: null },
        report_submitted_by_name:  { type: DataTypes.STRING(255),  allowNull: true, defaultValue: null },
        report_submitted_at:       { type: DataTypes.DATE,         allowNull: true, defaultValue: null },
        // Event manager
        event_manager_email:       { type: DataTypes.STRING(255),  allowNull: true, defaultValue: null },
        // Approval
        approved_by:               { type: DataTypes.INTEGER.UNSIGNED, allowNull: true, defaultValue: null },
        approved_by_name:          { type: DataTypes.STRING(255),  allowNull: true, defaultValue: null },
        approved_at:               { type: DataTypes.DATE,         allowNull: true, defaultValue: null },
        created_at:                { type: DataTypes.DATE,         allowNull: false, defaultValue: DataTypes.NOW },
        updated_at:                { type: DataTypes.DATE,         allowNull: false, defaultValue: DataTypes.NOW },
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' });

    // Foreign keys
    await qi.addConstraint('posts', {
        fields: ['club_id'], type: 'foreign key', name: 'fk_posts_club',
        references: { table: 'clubs', field: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
    // author_id, budget_verified_by, report_submitted_by, approved_by: nullable FKs to users
    for (const [col, fkName] of [
        ['author_id',           'fk_posts_author'],
        ['budget_verified_by',  'fk_posts_budget_verifier'],
        ['report_submitted_by', 'fk_posts_report_submitter'],
        ['approved_by',         'fk_posts_approver'],
    ]) {
        await qi.addConstraint('posts', {
            fields: [col], type: 'foreign key', name: fkName,
            references: { table: 'users', field: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE',
        });
    }

    await qi.addIndex('posts', ['club_id', 'created_at'], { name: 'idx_posts_club_created' });
    await qi.addIndex('posts', ['type', 'status', 'created_at'], { name: 'idx_posts_type_status_created' });
    await qi.addIndex('posts', ['created_at'], { name: 'idx_posts_created_at' });
    await qi.addIndex('posts', ['status'],     { name: 'idx_posts_status' });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    await qi.dropTable('posts');
}
