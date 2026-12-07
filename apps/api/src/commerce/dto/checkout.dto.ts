import { IsOptional, IsString, MaxLength, MinLength } from "class-validator";
export class CheckoutDto {
  @IsString() @MinLength(2) @MaxLength(120) public shippingName!: string;
  @IsString() @MinLength(5) @MaxLength(40) public shippingPhone!: string;
  @IsString() @MinLength(5) @MaxLength(200) public shippingAddressLine1!: string;
  @IsOptional() @IsString() @MaxLength(200) public shippingAddressLine2?: string;
  @IsString() @MinLength(2) @MaxLength(120) public shippingCity!: string;
  @IsOptional() @IsString() @MaxLength(120) public shippingRegion?: string;
  @IsOptional() @IsString() @MaxLength(20) public shippingPostalCode?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(2) public shippingCountry?: string;
  @IsOptional() @IsString() @MaxLength(1000) public notes?: string;
  @IsOptional() @IsString() @MaxLength(120) public idempotencyKey?: string;
}
