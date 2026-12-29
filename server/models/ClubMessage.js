import { DataTypes, Model } from 'sequelize';
import sequelize from '../db/connection.js';

class ClubMessage extends Model {
    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        if (values.clubId != null) values.clubId = String(values.clubId);
        if (values.senderId != null) values.senderId = String(values.senderId);
        return values;
    }
}

ClubMessage.init({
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
    clubName: {
        type: DataTypes.STRING(255),
        allowNull: false,
        field: 'club_name',
    },
    senderId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        defaultValue: null,
        field: 'sender_id',
    },
    senderName: {
        type: DataTypes.STRING(255),
        allowNull: false,
        field: 'sender_name',
    },
    senderRole: {
        type: DataTypes.STRING(100),
        allowNull: false,
        field: 'sender_role',
    },
    title: {
        type: DataTypes.STRING(512),
        allowNull: false,
    },
    body: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    createdAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'created_at',
    },
}, {
    sequelize,
    tableName: 'club_messages',
    timestamps: false,
    underscored: true,
});

export default ClubMessage;
