import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";

export enum PublicRegistrationRole {
  CUSTOMER = "CUSTOMER",
  FREELANCER = "FREELANCER",
}

export class RegisterDto {
  @ApiProperty({ example: "alex@example.com", maxLength: 255 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(255)
  public email!: string;

  @ApiProperty({ example: "Str0ng!Passw0rd", minLength: 8, maxLength: 128 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  public password!: string;

  @ApiPropertyOptional({ example: "Alex Rahman", maxLength: 100 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  public name?: string;

  @ApiPropertyOptional({
    enum: PublicRegistrationRole,
    default: PublicRegistrationRole.CUSTOMER,
    description: "Public registration may only create CUSTOMER or FREELANCER accounts.",
  })
  @IsOptional()
  @IsEnum(PublicRegistrationRole, {
    message: "role must be either CUSTOMER or FREELANCER",
  })
  public role?: PublicRegistrationRole;
}
