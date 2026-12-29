/** @param {import('sequelize').QueryInterface} qi */
export async function up(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.changeColumn('otps', 'otp', {
        type: DataTypes.STRING(255),
        allowNull: false,
    });
}

/** @param {import('sequelize').QueryInterface} qi */
export async function down(qi) {
    const { DataTypes } = await import('sequelize');
    await qi.changeColumn('otps', 'otp', {
        type: DataTypes.STRING(10),
        allowNull: false,
    });
}
