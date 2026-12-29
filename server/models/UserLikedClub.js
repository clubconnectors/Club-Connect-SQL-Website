import { DataTypes, Model } from 'sequelize';
import sequelize from '../db/connection.js';

class UserLikedClub extends Model {
    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        return values;
    }
}

UserLikedClub.init({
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
    likedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'liked_at',
    },
}, {
    sequelize,
    tableName: 'user_liked_clubs',
    timestamps: false,
    underscored: true,
});

export default UserLikedClub;
