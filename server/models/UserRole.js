import { DataTypes, Model } from 'sequelize';
import sequelize from '../db/connection.js';

class UserRole extends Model {
    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        return values;
    }
}

UserRole.init({
    id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
    },
    userId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        field: 'user_id',
    },
    role: {
        type: DataTypes.ENUM(
            'user', 'club-member', 'admin', 'secretary', 'president',
            'treasurer', 'advisor', 'club-secretary', 'student',
            'cabinet-member', 'teacher'
        ),
        allowNull: false,
    },
}, {
    sequelize,
    tableName: 'user_roles',
    timestamps: false,
    underscored: true,
});

export default UserRole;
