import { IsEnum, IsUUID } from "class-validator";
import { FavoriteTargetType } from "@skillbridge/prisma";

export class ToggleFavoriteDto {
  @IsEnum(FavoriteTargetType)
  public targetType!: FavoriteTargetType;

  @IsUUID()
  public targetId!: string;
}

export { FavoriteTargetType };
