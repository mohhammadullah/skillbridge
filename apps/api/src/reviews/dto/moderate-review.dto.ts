import { IsEnum } from "class-validator";
import { ReviewStatus } from "@skillbridge/prisma";

export class ModerateReviewDto {
  @IsEnum(ReviewStatus)
  public status!: ReviewStatus;
}
