import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { UserRole } from "@skillbridge/prisma";

export class UserResponseDto {
  @ApiProperty({ example: "3fa85f64-5717-4562-b3fc-2c963f66afa6" })
  public id!: string;

  @ApiProperty({ example: "alex@example.com" })
  public email!: string;

  @ApiPropertyOptional({ example: "Alex Rahman", nullable: true, type: String })
  public name!: string | null;

  @ApiProperty({ enum: UserRole, example: UserRole.CUSTOMER })
  public role!: UserRole;

  @ApiProperty({ example: "2026-01-01T00:00:00.000Z" })
  public createdAt!: string;

  @ApiProperty({ example: "2026-01-01T00:00:00.000Z" })
  public updatedAt!: string;
}
