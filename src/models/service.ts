import { DataTypes, Model, type Sequelize } from "sequelize";

export class ServiceModel extends Model {
  declare name: string;
}

export function initServiceModel(sequelize: Sequelize): typeof ServiceModel {
  ServiceModel.init(
    {
      name: { type: DataTypes.STRING, primaryKey: true },
    },
    { sequelize, tableName: "services", timestamps: false },
  );
  return ServiceModel;
}
