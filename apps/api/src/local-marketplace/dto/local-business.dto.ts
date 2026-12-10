import { Type } from "class-transformer";
import { IsBoolean, IsEmail, IsEnum, IsInt, IsNumber, IsOptional, IsString, IsUUID, IsUrl, Max, MaxLength, Min, MinLength, Matches } from "class-validator";
import { LocalBusinessInquiryStatus } from "@skillbridge/prisma";

export class CreateLocalBusinessDto {
  @IsString() @MinLength(2) @MaxLength(160) public name!: string;
  @IsString() @MinLength(10) @MaxLength(5000) public description!: string;
  @IsOptional() @IsUUID() public categoryId?: string;
  @IsOptional() @IsString() @MaxLength(120) public subcategory?: string;
  @IsOptional() @IsUrl({ require_protocol: true, protocols: ["http", "https"] }) @MaxLength(500) public logoUrl?: string;
  @IsOptional() @IsUrl({ require_protocol: true, protocols: ["http", "https"] }) @MaxLength(500) public coverImageUrl?: string;
  @IsOptional() @IsString() @MaxLength(40) public phone?: string;
  @IsOptional() @IsEmail() @MaxLength(200) public publicEmail?: string;
  @IsOptional() @IsString() @MaxLength(500) public websiteUrl?: string;
  @IsString() @MinLength(3) @MaxLength(200) public addressLine1!: string;
  @IsOptional() @IsString() @MaxLength(200) public addressLine2?: string;
  @IsOptional() @IsString() @MaxLength(2) public country?: string;
  @IsOptional() @IsString() @MaxLength(120) public division?: string;
  @IsOptional() @IsString() @MaxLength(120) public district?: string;
  @IsOptional() @IsString() @MaxLength(120) public upazila?: string;
  @IsOptional() @IsString() @MaxLength(120) public area?: string;
  @IsOptional() @IsString() @MaxLength(20) public postalCode?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) public latitude?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) public longitude?: number;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(64) public timezone?: string;
  @IsOptional() @IsUUID() public sellerProfileId?: string;
  @IsOptional() @IsUUID() public appointmentProviderProfileId?: string;
}
export class UpdateLocalBusinessDto extends CreateLocalBusinessDto {}
export class UpsertBusinessHourDto {
  @Type(() => Number) @IsInt() @Min(0) @Max(6) public dayOfWeek!: number;
  @IsString() @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/) public openTime!: string;
  @IsString() @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/) public closeTime!: string;
  @IsOptional() @IsBoolean() public isClosed?: boolean;
}
export class BusinessHourOverrideDto {
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) public date!: string;
  @IsBoolean() public isClosed!: boolean;
  @IsOptional() @IsString() @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/) public openTime?: string;
  @IsOptional() @IsString() @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/) public closeTime?: string;
  @IsOptional() @IsString() @MaxLength(300) public reason?: string;
}
export class CreateBusinessInquiryDto {
  @IsString() @MinLength(3) @MaxLength(160) public subject!: string;
  @IsString() @MinLength(10) @MaxLength(4000) public message!: string;
  @IsOptional() @IsString() @MaxLength(40) public contactPhone?: string;
}
export class UpdateInquiryStatusDto {
  @IsEnum(LocalBusinessInquiryStatus) public status!: LocalBusinessInquiryStatus;
  @IsOptional() @IsString() @MaxLength(1000) public ownerNote?: string;
}
export class ModerateBusinessDto {
  @IsOptional() @IsString() @MaxLength(1000) public reason?: string;
  @IsOptional() @IsString() @MaxLength(1000) public note?: string;
}
