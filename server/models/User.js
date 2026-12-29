import { DataTypes, Model } from 'sequelize';
import sequelize from '../db/connection.js';

class User extends Model {
    get password() {
        return this.getDataValue('passwordHash');
    }

    set password(val) {
        this.setDataValue('passwordHash', val);
    }

    hasRole(roleName) {
        if (this.roles && Array.isArray(this.roles) && this.roles.length > 0) {
            return this.roles.some(r => (typeof r === 'string' ? r : r.role) === roleName);
        }
        if (this.userRoles && Array.isArray(this.userRoles) && this.userRoles.length > 0) {
            return this.userRoles.some(r => (typeof r === 'string' ? r : r.role) === roleName);
        }
        return this.role === roleName;
    }

    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        values.password = values.passwordHash;
        if (values.userRoles) {
            values.roles = values.userRoles.map(r => (typeof r === 'string' ? r : r.role));
        } else if (!values.roles) {
            values.roles = [values.role].filter(Boolean);
        }
        if (values.likedClubsList) {
            values.likedClubs = values.likedClubsList.map(c => String(c.id || c.clubId || c));
        }
        if (values.managedClubsList) {
            values.managedClubs = values.managedClubsList.map(c => String(c.id || c.clubId || c));
        }
        if (values.userFcmTokens) {
            values.fcmTokens = values.userFcmTokens.map(t => (typeof t === 'string' ? t : t.token));
        }
        return values;
    }
}

User.init({
    id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
    },
    email: {
        type: DataTypes.STRING(255),
        allowNull: false,
        unique: true,
        validate: { isEmail: true },
        set(val) {
            this.setDataValue('email', (val || '').toLowerCase().trim());
        },
    },
    passwordHash: {
        type: DataTypes.STRING(255),
        allowNull: true,
        field: 'password_hash',
    },
    name: {
        type: DataTypes.STRING(255),
        allowNull: false,
    },
    authProvider: {
        type: DataTypes.ENUM('local', 'google'),
        allowNull: false,
        defaultValue: 'local',
        field: 'auth_provider',
    },
    role: {
        type: DataTypes.ENUM(
            'user', 'club-member', 'admin', 'secretary', 'president',
            'treasurer', 'advisor', 'club-secretary', 'student',
            'cabinet-member', 'teacher'
        ),
        allowNull: false,
        defaultValue: 'user',
    },
    clubId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        defaultValue: null,
        field: 'club_id',
    },
    clubName: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
        field: 'club_name',
    },
    bio: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: '',
    },
    profileImage: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: '',
        field: 'profile_image',
    },
    resetPasswordToken: {
        type: DataTypes.STRING(512),
        allowNull: true,
        defaultValue: null,
        field: 'reset_password_token',
    },
    resetPasswordExpires: {
        type: DataTypes.DATE,
        allowNull: true,
        defaultValue: null,
        field: 'reset_password_expires',
    },
    resetPasswordAttempts: {
        type: DataTypes.TINYINT.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
        field: 'reset_password_attempts',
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
    tableName: 'users',
    timestamps: true,
    underscored: true,
});

export default User;
