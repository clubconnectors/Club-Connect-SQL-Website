import { DataTypes, Model } from 'sequelize';
import sequelize from '../db/connection.js';

class EventRSVP extends Model {
    get attendance() {
        if (!this.sessionAttendances || this.sessionAttendances.length === 0) return 'pending';
        const statuses = this.sessionAttendances.map(s => s.status);
        if (statuses.every(s => s === 'present')) return 'present';
        if (statuses.some(s => s === 'absent')) return 'absent';
        return 'pending';
    }

    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        if (values.eventId != null) values.eventId = String(values.eventId);
        if (values.userId != null) values.userId = String(values.userId);

        const sessionMap = {};
        if (values.sessionAttendances && Array.isArray(values.sessionAttendances)) {
            values.sessionAttendances.forEach(s => {
                sessionMap[s.sessionNumber] = s.status;
            });
            values.sessionAttendance = sessionMap;
        } else if (!values.sessionAttendance) {
            values.sessionAttendance = { '1': 'pending' };
        }

        values.attendance = this.attendance;
        return values;
    }
}

EventRSVP.init({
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
    certificateUrl: {
        type: DataTypes.TEXT,
        allowNull: true,
        defaultValue: null,
        field: 'certificate_url',
    },
    rsvpedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'rsvped_at',
    },
    source: {
        type: DataTypes.ENUM('rsvp', 'import', 'manual', 'auto-service'),
        allowNull: false,
        defaultValue: 'rsvp',
    },
}, {
    sequelize,
    tableName: 'event_rsvps',
    timestamps: false,
    underscored: true,
});

export default EventRSVP;
