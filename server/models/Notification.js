import { DataTypes, Model } from 'sequelize';
import sequelize from '../db/connection.js';

class Notification extends Model {
    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        if (values.userId != null) values.userId = String(values.userId);
        if (values.clubId != null) values.clubId = String(values.clubId);
        if (values.relatedId != null) values.relatedId = String(values.relatedId);

        if (values.readRecords && Array.isArray(values.readRecords)) {
            values.readBy = values.readRecords.map(r => String(r.userId));
        } else {
            if (!values.readBy) values.readBy = [];
        }
        return values;
    }
}

Notification.init({
    id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
    },
    title: {
        type: DataTypes.STRING(512),
        allowNull: false,
    },
    message: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    body: {
        type: DataTypes.VIRTUAL,
        get() {
            return this.getDataValue('message');
        },
        set(val) {
            this.setDataValue('message', val);
        }
    },
    userId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        defaultValue: null,
        field: 'user_id',
    },
    read: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
    },
    type: {
        type: DataTypes.ENUM('info', 'warning', 'success', 'event', 'announcement'),
        allowNull: false,
        defaultValue: 'info',
    },
    clubId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        defaultValue: null,
        field: 'club_id',
    },
    relatedId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        defaultValue: null,
        field: 'related_id',
    },
    createdAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'created_at',
    },
}, {
    sequelize,
    tableName: 'notifications',
    timestamps: false,
    underscored: true,
});

export default Notification;
