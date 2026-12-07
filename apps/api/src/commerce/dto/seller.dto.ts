import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
export class RegisterSellerDto {
  @IsString() @MinLength(2) @MaxLength(120) public displayName!: string;
  @IsOptional() @IsString() @MaxLength(2000) public description?: string;
  @IsOptional() @IsString() @MaxLength(40) public phone?: string;
  @IsOptional() @IsEmail() @MaxLength(200) public email?: string;
}
