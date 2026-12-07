import { Type } from "class-transformer";
import { IsInt, IsUUID, Max, Min } from "class-validator";
export class AddCartItemDto {
  @IsUUID() public productId!: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) public quantity!: number;
}
export class UpdateCartItemDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(100) public quantity!: number;
}
