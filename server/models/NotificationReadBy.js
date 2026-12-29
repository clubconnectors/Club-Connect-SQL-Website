import { DataTypes, Model } from 'sequelize';
import sequelize from '../db/connection.js';

class NotificationReadBy extends Model {
    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        return values;
    }
}

NotificationReadBy.init({
    id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
    },
    notificationId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        field: 'notification_id',
    },
    userId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        field: 'user_id',
    },
    readAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'read_at',
    },
}, {
    sequelize,
    tableName: 'notification_read_by',
    timestamps: false,
    underscored: true,
});

export default NotificationReadBy;
