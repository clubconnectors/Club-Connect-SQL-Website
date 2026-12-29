import { DataTypes, Model } from 'sequelize';
import sequelize from '../db/connection.js';

class UserManagedClub extends Model {
    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        return values;
    }
}

UserManagedClub.init({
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
    clubId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        field: 'club_id',
    },
}, {
    sequelize,
    tableName: 'user_managed_clubs',
    timestamps: false,
    underscored: true,
});

export default UserManagedClub;
