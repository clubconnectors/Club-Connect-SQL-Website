import { DataTypes, Model } from 'sequelize';
import sequelize from '../db/connection.js';

class Post extends Model {
    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        if (values.clubId != null) values.clubId = String(values.clubId);
        if (values.authorId != null) values.authorId = String(values.authorId);
        if (values.relatedEventId != null) values.relatedEventId = String(values.relatedEventId);

        if (values.attachmentsList && Array.isArray(values.attachmentsList)) {
            values.attachments = values.attachmentsList
                .filter(a => a.kind === 'attachment')
                .map(a => ({ url: a.url, publicId: a.publicId, type: a.type, label: a.label }));

            values.eventPhotos = values.attachmentsList
                .filter(a => a.kind === 'eventPhoto')
                .map(a => ({ url: a.url, publicId: a.publicId, type: a.type, label: a.label }));

            values.descriptionImages = values.attachmentsList
                .filter(a => a.kind === 'descriptionImage')
                .map(a => a.url);
        } else {
            if (!values.attachments) values.attachments = [];
            if (!values.eventPhotos) values.eventPhotos = [];
            if (!values.descriptionImages) values.descriptionImages = [];
        }

        return values;
    }
}

Post.init({
    id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
    },
    title: {
        type: DataTypes.STRING(512),
        allowNull: false,
    },
    content: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    image: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: '',
    },
    coverImage: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: '',
        field: 'cover_image',
    },
    type: {
        type: DataTypes.ENUM('event', 'announcement', 'post', 'service'),
        allowNull: false,
        defaultValue: 'post',
    },
    visibility: {
        type: DataTypes.ENUM('public', 'private'),
        allowNull: false,
        defaultValue: 'public',
    },
    status: {
        type: DataTypes.ENUM('draft', 'published'),
        allowNull: false,
        defaultValue: 'published',
    },
    clubId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        field: 'club_id',
    },
    clubName: {
        type: DataTypes.STRING(255),
        allowNull: false,
        defaultValue: '',
        field: 'club_name',
    },
    clubImage: {
        type: DataTypes.TEXT,
        allowNull: true,
        defaultValue: '',
        field: 'club_image',
    },
    authorId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        defaultValue: null,
        field: 'author_id',
    },
    authorName: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: '',
        field: 'author_name',
    },
    date: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        defaultValue: null,
        field: 'event_date',
        set(val) {
            this.setDataValue('date', (!val || val === '') ? null : val);
        }
    },
    time: {
        type: DataTypes.STRING(100),
        allowNull: true,
        defaultValue: '',
    },
    timeFrom: {
        type: DataTypes.STRING(100),
        allowNull: true,
        defaultValue: '',
        field: 'time_from',
    },
    timeTo: {
        type: DataTypes.STRING(100),
        allowNull: true,
        defaultValue: '',
        field: 'time_to',
    },
    location: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: '',
    },
    locationType: {
        type: DataTypes.ENUM('campus', 'external'),
        allowNull: false,
        defaultValue: 'campus',
        field: 'location_type',
    },
    locationUrl: {
        type: DataTypes.TEXT,
        allowNull: true,
        defaultValue: '',
        field: 'location_url',
    },
    registrationStart: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        defaultValue: null,
        field: 'registration_start',
        set(val) {
            this.setDataValue('registrationStart', (!val || val === '') ? null : val);
        }
    },
    registrationStartTime: {
        type: DataTypes.STRING(100),
        allowNull: true,
        defaultValue: '',
        field: 'registration_start_time',
    },
    registrationEnd: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        defaultValue: null,
        field: 'registration_end',
        set(val) {
            this.setDataValue('registrationEnd', (!val || val === '') ? null : val);
        }
    },
    registrationEndTime: {
        type: DataTypes.STRING(100),
        allowNull: true,
        defaultValue: '',
        field: 'registration_end_time',
    },
    registrationLink: {
        type: DataTypes.TEXT,
        allowNull: true,
        defaultValue: '',
        field: 'registration_link',
    },
    responseSpreadsheetUrl: {
        type: DataTypes.TEXT,
        allowNull: true,
        defaultValue: '',
        field: 'response_spreadsheet_url',
    },
    eventWhatsappLink: {
        type: DataTypes.TEXT,
        allowNull: true,
        defaultValue: '',
        field: 'event_whatsapp_link',
    },
    totalSessions: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 1,
        field: 'total_sessions',
    },
    relatedEventId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        defaultValue: null,
        field: 'related_event_id',
    },
    relatedEventTitle: {
        type: DataTypes.STRING(512),
        allowNull: true,
        defaultValue: '',
        field: 'related_event_title',
    },
    likes: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
    },
    rsvps: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
    },
    budgetImage: {
        type: DataTypes.TEXT,
        allowNull: true,
        defaultValue: null,
        field: 'budget_image',
    },
    budgetVerified: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        field: 'budget_verified',
    },
    budgetVerifiedBy: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        defaultValue: null,
        field: 'budget_verified_by',
    },
    budgetVerifiedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        defaultValue: null,
        field: 'budget_verified_at',
    },
    certificateTemplate: {
        type: DataTypes.JSON,
        allowNull: true,
        defaultValue: null,
        field: 'certificate_template',
    },
    reportUrl: {
        type: DataTypes.TEXT,
        allowNull: true,
        defaultValue: null,
        field: 'report_url',
    },
    reportFilename: {
        type: DataTypes.STRING(512),
        allowNull: true,
        defaultValue: null,
        field: 'report_filename',
    },
    reportSubmittedBy: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        defaultValue: null,
        field: 'report_submitted_by',
    },
    reportSubmittedByName: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
        field: 'report_submitted_by_name',
    },
    reportSubmittedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        defaultValue: null,
        field: 'report_submitted_at',
    },
    eventManagerEmail: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
        field: 'event_manager_email',
    },
    approvedBy: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        defaultValue: null,
        field: 'approved_by',
    },
    approvedByName: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
        field: 'approved_by_name',
    },
    approvedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        defaultValue: null,
        field: 'approved_at',
    },
    createdAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'created_at',
    },
    updatedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'updated_at',
    },
}, {
    sequelize,
    tableName: 'posts',
    timestamps: true,
    underscored: true,
});

export default Post;
