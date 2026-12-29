import { DataTypes, Model } from 'sequelize';
import sequelize from '../db/connection.js';

class ClubMember extends Model {
    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        if (values.clubId != null) values.clubId = String(values.clubId);
        if (values.userId != null) values.userId = String(values.userId);
        return values;
    }
}

ClubMember.init({
    id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
    },
    clubId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        field: 'club_id',
    },
    userId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        defaultValue: null,
        field: 'user_id',
    },
    name: {
        type: DataTypes.STRING(255),
        allowNull: false,
    },
    email: {
        type: DataTypes.STRING(255),
        allowNull: false,
        set(val) {
            this.setDataValue('email', (val || '').toLowerCase().trim());
        },
    },
    role: {
        type: DataTypes.STRING(255),
        allowNull: false,
        defaultValue: 'Member',
    },
    permissionRole: {
        type: DataTypes.STRING(100),
        allowNull: true,
        defaultValue: null,
        field: 'permission_role',
    },
    boardType: {
        type: DataTypes.ENUM('main', 'executive', 'member'),
        allowNull: false,
        defaultValue: 'member',
        field: 'board_type',
    },
    academicYear: {
        type: DataTypes.STRING(100),
        allowNull: false,
        defaultValue: '',
        field: 'academic_year',
    },
    profileImage: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: '',
        field: 'profile_image',
    },
    joinedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'joined_at',
    },
    termYear: {
        type: DataTypes.STRING(50),
        allowNull: false,
        defaultValue: '2026-2027',
        field: 'term_year',
    },
    isCurrent: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
        field: 'is_current',
    },
}, {
    sequelize,
    tableName: 'club_members',
    timestamps: false,
    underscored: true,
});

export default ClubMember;
