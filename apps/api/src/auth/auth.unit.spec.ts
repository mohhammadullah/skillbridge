import { strict as assert } from "node:assert";
import test from "node:test";
import * as argon2 from "argon2";
import { validateSync } from "class-validator";
import { plainToInstance } from "class-transformer";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";
import { RefreshTokenDto } from "./dto/refresh-token.dto";

void test("RegisterDto accepts valid CUSTOMER registration payload", () => {
  const dto = plainToInstance(RegisterDto, {
    email: "  Alice@Example.com ",
    password: "Str0ng!Passw0rd",
    name: " Alice ",
    role: "CUSTOMER",
  });

  const errors = validateSync(dto);
  assert.equal(errors.length, 0);
  assert.equal(dto.email, "alice@example.com");
  assert.equal(dto.name, "Alice");
});

void test("RegisterDto accepts FREELANCER but rejects ADMIN", () => {
  const freelancer = plainToInstance(RegisterDto, {
    email: "freelancer@example.com",
    password: "Str0ng!Passw0rd",
    role: "FREELANCER",
  });
  assert.equal(validateSync(freelancer).length, 0);

  const admin = plainToInstance(RegisterDto, {
    email: "admin@example.com",
    password: "Str0ng!Passw0rd",
    role: "ADMIN",
  });
  const errors = validateSync(admin);
  assert.ok(errors.length > 0);
  const roleError = errors.find((error) => error.property === "role");
  assert.ok(roleError);
});

void test("RegisterDto rejects invalid email and short password", () => {
  const dto = plainToInstance(RegisterDto, {
    email: "not-an-email",
    password: "short",
  });

  const errors = validateSync(dto);
  const properties = errors.map((error) => error.property);
  assert.ok(properties.includes("email"));
  assert.ok(properties.includes("password"));
});

void test("LoginDto normalizes email and validates payload", () => {
  const dto = plainToInstance(LoginDto, {
    email: "  USER@Example.COM  ",
    password: "Str0ng!Passw0rd",
  });

  const errors = validateSync(dto);
  assert.equal(errors.length, 0);
  assert.equal(dto.email, "user@example.com");
});

void test("RefreshTokenDto requires a refresh token", () => {
  const dto = plainToInstance(RefreshTokenDto, { refreshToken: "" });
  const errors = validateSync(dto);
  assert.ok(errors.some((error) => error.property === "refreshToken"));
});

void test("Argon2id hashes and verifies passwords without storing plaintext", async () => {
  const password = "Str0ng!Passw0rd";
  const hash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  assert.ok(hash.startsWith("$argon2id$"));
  assert.notEqual(hash, password);
  assert.equal(await argon2.verify(hash, password), true);
  assert.equal(await argon2.verify(hash, "wrong-password"), false);
});
