import { DataTypes, Model } from 'sequelize';
import sequelize from '../db/connection.js';

class PostAttachment extends Model {
    toJSON() {
        const values = { ...this.get() };
        values._id = values.id != null ? String(values.id) : null;
        return values;
    }
}

PostAttachment.init({
    id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
    },
    postId: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        field: 'post_id',
    },
    url: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    publicId: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
        field: 'public_id',
    },
    type: {
        type: DataTypes.ENUM('image', 'video', 'pdf', 'link'),
        allowNull: false,
        defaultValue: 'image',
    },
    label: {
        type: DataTypes.STRING(255),
        allowNull: true,
        defaultValue: null,
    },
    kind: {
        type: DataTypes.ENUM('attachment', 'eventPhoto', 'descriptionImage'),
        allowNull: false,
        defaultValue: 'attachment',
    },
    sortOrder: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
        field: 'sort_order',
    },
}, {
    sequelize,
    tableName: 'post_attachments',
    timestamps: false,
    underscored: true,
});

export default PostAttachment;
