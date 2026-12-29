import { DataTypes, Model } from 'sequelize';
import sequelize from '../db/connection.js';

class RsvpSessionAttendance extends Model {
    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        return values;
    }
}

RsvpSessionAttendance.init({
    id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
    },
    rsvpId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        field: 'rsvp_id',
    },
    sessionNumber: {
        type: DataTypes.STRING(50),
        allowNull: false,
        field: 'session_number',
    },
    status: {
        type: DataTypes.ENUM('present', 'absent', 'pending'),
        allowNull: false,
        defaultValue: 'pending',
    },
}, {
    sequelize,
    tableName: 'rsvp_session_attendance',
    timestamps: false,
    underscored: true,
});

export default RsvpSessionAttendance;
