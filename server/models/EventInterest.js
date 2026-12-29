import { DataTypes, Model } from 'sequelize';
import sequelize from '../db/connection.js';

class EventInterest extends Model {
    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        if (values.eventId != null) values.eventId = String(values.eventId);
        if (values.userId != null) values.userId = String(values.userId);
        return values;
    }
}

EventInterest.init({
    id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
    },
    eventId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        field: 'event_id',
    },
    userId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        field: 'user_id',
    },
    email: {
        type: DataTypes.STRING(255),
        allowNull: false,
        set(val) {
            this.setDataValue('email', (val || '').toLowerCase().trim());
        },
    },
    name: {
        type: DataTypes.STRING(255),
        allowNull: false,
    },
    interestedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'interested_at',
    },
}, {
    sequelize,
    tableName: 'event_interests',
    timestamps: false,
    underscored: true,
});

export default EventInterest;
