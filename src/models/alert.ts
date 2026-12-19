import { DataTypes, Model, type Sequelize } from "sequelize";

export class AlertModel extends Model {
  declare id: string;
  declare service: string;
  declare description: string;
  declare severity: string;
  declare status: string;
}

export function initAlertModel(sequelize: Sequelize): typeof AlertModel {
  AlertModel.init(
    {
      id: { type: DataTypes.STRING, primaryKey: true },
      service: { type: DataTypes.STRING, allowNull: false },
      description: { type: DataTypes.STRING, allowNull: false },
      severity: {
        type: DataTypes.ENUM("critical", "high", "medium", "low"),
        allowNull: false,
      },
      status: {
        type: DataTypes.ENUM("firing", "resolved"),
        allowNull: false,
      },
    },
    { sequelize, tableName: "alerts", timestamps: false },
  );
  return AlertModel;
}
