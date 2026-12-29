import { DataTypes, Model } from 'sequelize';
import sequelize from '../db/connection.js';

class Task extends Model {
    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        if (values.clubId != null) values.clubId = String(values.clubId);
        if (values.createdById != null) values.createdById = String(values.createdById);
        if (values.relatedEventId != null) values.relatedEventId = String(values.relatedEventId);

        if (values.assignees && Array.isArray(values.assignees)) {
            values.assignedTo = values.assignees.map(a => a.name || a.email);
            values.assignedToEmails = values.assignees.map(a => a.email);
        } else {
            if (!values.assignedTo) values.assignedTo = [];
            if (!values.assignedToEmails) values.assignedToEmails = [];
        }
        return values;
    }
}

Task.init({
    id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
    },
    title: {
        type: DataTypes.STRING(512),
        allowNull: false,
    },
    description: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: '',
    },
    clubId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        field: 'club_id',
    },
    status: {
        type: DataTypes.ENUM('pending', 'in-progress', 'completed'),
        allowNull: false,
        defaultValue: 'pending',
    },
    deadline: {
        type: DataTypes.DATE,
        allowNull: true,
        defaultValue: null,
    },
    relatedEventId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        defaultValue: null,
        field: 'related_event_id',
    },
    relatedEventTitle: {
        type: DataTypes.STRING(512),
        allowNull: true,
        defaultValue: '',
        field: 'related_event_title',
    },
    createdBy: {
        type: DataTypes.STRING(255),
        allowNull: false,
        field: 'created_by',
    },
    createdById: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        defaultValue: null,
        field: 'created_by_id',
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
    tableName: 'tasks',
    timestamps: true,
    underscored: true,
});

export default Task;
