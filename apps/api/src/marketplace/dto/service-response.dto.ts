import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { DeliveryMode, ServiceStatus, ServiceType, UserRole } from "@skillbridge/prisma";

export class ServiceImageResponseDto {
  @ApiProperty()
  public id!: string;

  @ApiProperty()
  public url!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  public altText!: string | null;

  @ApiProperty()
  public sortOrder!: number;
}

export class ServiceAreaResponseDto {
  @ApiProperty() public id!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) public city!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) public district!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) public division!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) public country!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) public label!: string | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) public latitude!: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) public longitude!: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) public radiusKm!: number | null;
}

export class ServiceCategoryCountDto {
  @ApiProperty()
  public services!: number;
}

export class ServiceCategoryResponseDto {
  @ApiProperty()
  public id!: string;

  @ApiProperty()
  public name!: string;

  @ApiProperty()
  public slug!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  public description!: string | null;

  @ApiPropertyOptional({ type: () => ServiceCategoryCountDto })
  public _count?: { services: number };
}

export class ServiceOwnerResponseDto {
  @ApiProperty()
  public id!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  public name!: string | null;

  @ApiProperty({ enum: UserRole })
  public role!: UserRole;
}

export class ServiceResponseDto {
  @ApiProperty()
  public id!: string;

  @ApiProperty()
  public title!: string;

  @ApiProperty()
  public slug!: string;

  @ApiProperty()
  public description!: string;

  @ApiProperty({ enum: ServiceType })
  public type!: ServiceType;

  @ApiProperty({ enum: DeliveryMode })
  public deliveryMode!: DeliveryMode;

  @ApiProperty({ enum: ServiceStatus })
  public status!: ServiceStatus;

  @ApiProperty()
  public isActive!: boolean;

  @ApiProperty()
  public priceCents!: number;

  @ApiProperty()
  public currency!: string;

  @ApiProperty()
  public deliveryTimeDays!: number;

  @ApiPropertyOptional({ type: String, nullable: true })
  public locationCity!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  public locationCountry!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  public locationNotes!: string | null;

  @ApiProperty()
  public createdAt!: string;

  @ApiProperty()
  public updatedAt!: string;

  @ApiProperty({ type: () => ServiceCategoryResponseDto })
  public category!: ServiceCategoryResponseDto;

  @ApiProperty({ type: () => ServiceOwnerResponseDto })
  public owner!: ServiceOwnerResponseDto;

  @ApiProperty({ type: () => [ServiceImageResponseDto] })
  public images!: ServiceImageResponseDto[];

  @ApiProperty({ type: () => [ServiceAreaResponseDto] })
  public areas!: ServiceAreaResponseDto[];
}

export class PaginationMetaDto {
  @ApiProperty()
  public page!: number;

  @ApiProperty()
  public limit!: number;

  @ApiProperty()
  public total!: number;

  @ApiProperty()
  public totalPages!: number;
}

export class PaginatedServicesResponseDto {
  @ApiProperty({ type: () => [ServiceResponseDto] })
  public items!: ServiceResponseDto[];

  @ApiProperty({ type: () => PaginationMetaDto })
  public meta!: PaginationMetaDto;
}
