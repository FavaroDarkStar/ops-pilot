import { DataTypes, Model, type Sequelize } from "sequelize";

export class IncidentModel extends Model {
  declare id: string;
  declare title: string;
  declare service: string;
  declare severity: string;
  declare status: string;
  declare createdAt: Date;
  declare resolvedAt: Date | null;
}

export function initIncidentModel(sequelize: Sequelize): typeof IncidentModel {
  IncidentModel.init(
    {
      id: { type: DataTypes.STRING, primaryKey: true },
      title: { type: DataTypes.STRING, allowNull: false },
      service: { type: DataTypes.STRING, allowNull: false },
      severity: {
        type: DataTypes.ENUM("critical", "high", "medium", "low"),
        allowNull: false,
      },
      status: {
        type: DataTypes.ENUM("open", "resolved"),
        allowNull: false,
        defaultValue: "open",
      },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      resolvedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { sequelize, tableName: "incidents", timestamps: false },
  );
  return IncidentModel;
}
