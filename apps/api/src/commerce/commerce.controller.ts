import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@skillbridge/prisma";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CommerceService } from "./commerce.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { RegisterSellerDto } from "./dto/seller.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CreateProductDto, UpdateProductDto } from "./dto/product.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AddCartItemDto, UpdateCartItemDto } from "./dto/cart.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CheckoutDto } from "./dto/checkout.dto";
import type { ProductOrderStatus } from "@skillbridge/prisma";

@ApiTags("commerce")
@Controller()
export class CommerceController {
  public constructor(private readonly commerce: CommerceService, private readonly auth: AuthService) {}

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.FREELANCER, UserRole.ADMIN)
  @Post("sellers/register") @ApiOperation({ summary: "Register/get seller profile for current user (freelancer capability)" })
  public async registerSeller(@CurrentUser() user: AuthenticatedUser, @Body() dto: RegisterSellerDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.registerSeller(u, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("sellers/me")
  public async mySeller(@CurrentUser() user: AuthenticatedUser) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.getMySeller(u); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("seller/products")
  public async createProduct(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateProductDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.createProduct(u, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("seller/products")
  public async myProducts(@CurrentUser() user: AuthenticatedUser) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.listMyProducts(u); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("seller/products/:id")
  public async myProduct(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.getMyProduct(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch("seller/products/:id")
  public async updateProduct(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: UpdateProductDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.updateProduct(u, id, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("seller/products/:id/publish")
  public async publishProduct(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.publishProduct(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("seller/products/:id/archive")
  public async archiveProduct(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.archiveProduct(u, id); }

  @Get("products")
  public listProducts(@Query("q") q?: string, @Query("category") category?: string, @Query("sellerId") sellerId?: string, @Query("minPrice") minPrice?: string, @Query("maxPrice") maxPrice?: string, @Query("inStock") inStock?: string, @Query("sort") sort?: string, @Query("page") page?: string, @Query("limit") limit?: string) {
    return this.commerce.listPublic({ q, category, sellerId, minPrice: minPrice ? Number(minPrice) : undefined, maxPrice: maxPrice ? Number(maxPrice) : undefined, inStock, sort, page: page ? Number(page) : undefined, limit: limit ? Number(limit) : undefined });
  }

  @Get("products/:id")
  public getProduct(@Param("id", new ParseUUIDPipe()) id: string) { return this.commerce.getPublic(id); }

  @Get("products/:id/related")
  public listRelatedProducts(@Param("id", new ParseUUIDPipe()) id: string, @Query("limit") limit?: string) { return this.commerce.listRelatedProducts(id, limit ? Number(limit) : 6); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("cart")
  public async getCart(@CurrentUser() user: AuthenticatedUser) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.getCart(u); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("cart/items")
  public async addCartItem(@CurrentUser() user: AuthenticatedUser, @Body() dto: AddCartItemDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.addToCart(u, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch("cart/items/:id")
  public async updateCartItem(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: UpdateCartItemDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.updateCartItem(u, id, dto.quantity); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Delete("cart/items/:id")
  public async removeCartItem(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.removeCartItem(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("cart/clear")
  public async clearCart(@CurrentUser() user: AuthenticatedUser) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.clearCart(u); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("product-orders/checkout")
  public async checkout(@CurrentUser() user: AuthenticatedUser, @Body() dto: CheckoutDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.checkout(u, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("product-orders/me")
  public async myOrders(@CurrentUser() user: AuthenticatedUser) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.listMyProductOrders(u); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("seller/orders")
  public async sellerOrders(@CurrentUser() user: AuthenticatedUser) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.listSellerOrders(u); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("seller/analytics/me")
  public async sellerAnalytics(@CurrentUser() user: AuthenticatedUser) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.getSellerAnalytics(u); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("product-orders/:id")
  public async getOrder(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.getProductOrder(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("seller/orders/:id/status")
  public async sellerUpdateStatus(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: { status: ProductOrderStatus; trackingCarrier?: string; trackingNumber?: string }) {
    const u = await this.auth.getAuthenticatedUser(user.id);
    return this.commerce.sellerUpdateOrderStatus(u, id, body.status, body.trackingCarrier, body.trackingNumber);
  }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("product-orders/:id/cancel")
  public async cancelOrder(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.commerce.customerCancelOrder(u, id); }
}
