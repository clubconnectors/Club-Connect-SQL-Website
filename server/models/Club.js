import { DataTypes, Model } from 'sequelize';
import slugify from 'slugify';
import sequelize from '../db/connection.js';

class Club extends Model {
    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        if (values.clubDepartments) {
            values.departments = values.clubDepartments.map(d => (typeof d === 'string' ? d : d.department));
        } else if (!values.departments) {
            values.departments = [];
        }
        return values;
    }
}

Club.init({
    id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
    },
    name: {
        type: DataTypes.STRING(255),
        allowNull: false,
        unique: true,
    },
    slug: {
        type: DataTypes.STRING(255),
        allowNull: false,
        unique: true,
    },
    description: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: '',
    },
    fullForm: {
        type: DataTypes.STRING(255),
        allowNull: false,
        defaultValue: '',
        field: 'full_form',
    },
    whatsappUrl: {
        type: DataTypes.STRING(512),
        allowNull: false,
        defaultValue: '',
        field: 'whatsapp_url',
    },
    instagramUrl: {
        type: DataTypes.STRING(512),
        allowNull: false,
        defaultValue: '',
        field: 'instagram_url',
    },
    linkedinUrl: {
        type: DataTypes.STRING(512),
        allowNull: false,
        defaultValue: '',
        field: 'linkedin_url',
    },
    websiteUrl: {
        type: DataTypes.STRING(512),
        allowNull: false,
        defaultValue: '',
        field: 'website_url',
    },
    image: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: '',
    },
    category: {
        type: DataTypes.ENUM('technical', 'cultural', 'sports', 'academic', 'other'),
        allowNull: false,
        defaultValue: 'technical',
    },
    secretaryId: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
        field: 'secretary_id',
    },
    secretaryEmail: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
        field: 'secretary_email',
    },
    presidentId: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
        field: 'president_id',
    },
    presidentEmail: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
        field: 'president_email',
    },
    treasurerId: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
        field: 'treasurer_id',
    },
    treasurerEmail: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
        field: 'treasurer_email',
    },
    advisorId: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
        field: 'advisor_id',
    },
    advisorEmail: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
        field: 'advisor_email',
    },
    advisorName: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
        field: 'advisor_name',
    },
    currentTerm: {
        type: DataTypes.STRING(50),
        allowNull: false,
        defaultValue: '2026-2027',
        field: 'current_term',
    },
    members: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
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
    tableName: 'clubs',
    timestamps: true,
    underscored: true,
    hooks: {
        beforeValidate: (club) => {
            if (club.name && !club.slug) {
                club.slug = slugify(club.name, { lower: true, strict: true });
            }
        },
    },
});

export default Club;
