import { DataTypes, Model } from 'sequelize';
import sequelize from '../db/connection.js';

class TaskAssignee extends Model {
    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        return values;
    }
}

TaskAssignee.init({
    id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
    },
    taskId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        field: 'task_id',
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
        defaultValue: '',
    },
}, {
    sequelize,
    tableName: 'task_assignees',
    timestamps: false,
    underscored: true,
});

export default TaskAssignee;
