import { DataTypes, Model } from 'sequelize';
import sequelize from '../db/connection.js';

class Otp extends Model {
    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        return values;
    }
}

Otp.init({
    id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
    },
    email: {
        type: DataTypes.STRING(255),
        allowNull: false,
        set(val) {
            this.setDataValue('email', (val || '').toLowerCase().trim());
        },
    },
    purpose: {
        type: DataTypes.ENUM('signup', 'delete_account', 'change_password'),
        allowNull: false,
    },
    otp: {
        type: DataTypes.STRING(255),
        allowNull: false,
    },
    attempts: {
        type: DataTypes.TINYINT.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
    },
    createdAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'created_at',
    },
    expiresAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: () => new Date(Date.now() + 10 * 60 * 1000), // 10 minutes default
        field: 'expires_at',
    },
}, {
    sequelize,
    tableName: 'otps',
    timestamps: false,
    underscored: true,
});

export default Otp;
