import { Type } from "class-transformer";
import { IsArray, ArrayMaxSize, IsBoolean, IsDateString, IsEmail, IsEnum, IsInt, IsNumber, IsOptional, IsString, IsUUID, IsUrl, Max, MaxLength, Min, MinLength, Matches, ValidateNested } from "class-validator";
import { AppointmentMode } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ServiceAreaInputDto } from "../../marketplace/dto/service-area.dto";

export class RegisterAppointmentProviderDto {
  @IsString() @MinLength(2) @MaxLength(120) public displayName!: string;
  @IsOptional() @IsString() @MaxLength(2000) public description?: string;
  @IsOptional() @IsEmail() @MaxLength(200) public contactEmail?: string;
  @IsOptional() @IsString() @MaxLength(40) public phone?: string;
  @IsString() @MinLength(2) @MaxLength(64) public timezone!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(10080) public bookingNoticeMins?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) public maxAdvanceDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(5) @Max(480) public defaultDurationMin?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(240) public bufferMin?: number;
  @IsOptional() @IsString() @MaxLength(2000) public cancellationPolicy?: string;
  @IsOptional() @IsBoolean() public acceptsOnline?: boolean;
  @IsOptional() @IsBoolean() public acceptsInPerson?: boolean;
  @IsOptional() @IsString() @MaxLength(300) public locationLabel?: string;
  @IsOptional() @IsString() @MaxLength(2000) public meetingInstructions?: string;
}

export class CreateAppointmentServiceDto {
  @IsString() @MinLength(3) @MaxLength(160) public title!: string;
  @IsString() @MinLength(10) @MaxLength(5000) public description!: string;
  @IsOptional() @IsString() @MaxLength(120) public category?: string;
  @Type(() => Number) @IsInt() @Min(5) @Max(480) public durationMin!: number;
  @Type(() => Number) @IsInt() @Min(0) @Max(1000000000) public priceMinor!: number;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(3) public currency?: string;
  @IsOptional() @IsUrl({ require_protocol: true, protocols: ["http", "https"] }) @MaxLength(500) public imageUrl?: string;
  @IsOptional() @IsEnum(AppointmentMode) public mode?: AppointmentMode;
  @IsOptional() @IsString() @MaxLength(300) public locationLabel?: string;
  @IsOptional() @IsString() @MaxLength(2000) public preparationNotes?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ServiceAreaInputDto) public areas?: ServiceAreaInputDto[];
}

export class UpdateAppointmentServiceDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(160) public title?: string;
  @IsOptional() @IsString() @MinLength(10) @MaxLength(5000) public description?: string;
  @IsOptional() @IsString() @MaxLength(120) public category?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(5) @Max(480) public durationMin?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1000000000) public priceMinor?: number;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(3) public currency?: string;
  @IsOptional() @IsUrl({ require_protocol: true, protocols: ["http", "https"] }) @MaxLength(500) public imageUrl?: string;
  @IsOptional() @IsEnum(AppointmentMode) public mode?: AppointmentMode;
  @IsOptional() @IsString() @MaxLength(300) public locationLabel?: string;
  @IsOptional() @IsString() @MaxLength(2000) public preparationNotes?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ServiceAreaInputDto) public areas?: ServiceAreaInputDto[];
}

export class UpsertAvailabilityRuleDto {
  @Type(() => Number) @IsInt() @Min(0) @Max(6) public dayOfWeek!: number;
  @IsString() @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/) public startTime!: string;
  @IsString() @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/) public endTime!: string;
  @IsOptional() @IsBoolean() public isActive?: boolean;
}

export class AvailabilityOverrideDto {
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) public date!: string;
  @IsBoolean() public isAvailable!: boolean;
  @IsOptional() @IsString() @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/) public startTime?: string;
  @IsOptional() @IsString() @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/) public endTime?: string;
  @IsOptional() @IsString() @MaxLength(300) public reason?: string;
}

export class BlockedPeriodDto {
  @IsDateString() public startAt!: string;
  @IsDateString() public endAt!: string;
  @IsOptional() @IsString() @MaxLength(300) public reason?: string;
}

export class BookAppointmentDto {
  @IsUUID() public serviceId!: string;
  @IsDateString() public startAt!: string;
  @IsOptional() @IsEnum(AppointmentMode) public mode?: AppointmentMode;
  @IsOptional() @IsString() @MaxLength(2000) public customerNotes?: string;
  @IsOptional() @IsString() @MaxLength(120) public customerCity?: string;
  @IsOptional() @IsString() @MaxLength(120) public customerDistrict?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) public customerLatitude?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) public customerLongitude?: number;
  @IsOptional() @IsString() @MaxLength(120) public idempotencyKey?: string;
}

export class RescheduleAppointmentDto {
  @IsDateString() public startAt!: string;
  @IsOptional() @IsString() @MaxLength(1000) public note?: string;
}

export class CancelAppointmentDto {
  @IsOptional() @IsString() @MaxLength(1000) public reason?: string;
}
