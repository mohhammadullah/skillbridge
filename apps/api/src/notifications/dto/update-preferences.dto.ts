import { ApiPropertyOptional } from "@nestjs/swagger";
import { NotificationType } from "@skillbridge/prisma";
import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsOptional } from "class-validator";

export class UpdateNotificationPreferencesDto {
  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  public emailEnabled?: boolean;

  @ApiPropertyOptional({ enum: NotificationType, isArray: true, example: ["NEW_MESSAGE"] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsEnum(NotificationType, { each: true })
  public disabledEmailTypes?: NotificationType[];
}
