import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SignJWT } from "jose";
import {
  hashPassword,
  signToken,
  userIdFromPk,
  verifyPassword,
  verifyToken,
} from "../../../src/services/auth.service";

describe("auth service helpers (unit)", () => {
  it("userIdFromPk extracts the id from a USER partition key", () => {
    assert.equal(userIdFromPk("USER#abc-123"), "abc-123");
  });

  it("userIdFromPk leaves keys without the USER prefix unchanged", () => {
    assert.equal(userIdFromPk("CONVERSATION#abc"), "CONVERSATION#abc");
  });

  it("signToken/verifyToken round-trip the auth claims", async () => {
    const token = await signToken({
      username: "alice",
      userID: "u1",
      channelID: "c1",
      role: "admin",
    });
    assert.equal(typeof token, "string");
    assert.deepEqual(await verifyToken(token), {
      username: "alice",
      userID: "u1",
      channelID: "c1",
      role: "admin",
    });
  });

  it("verifyToken defaults a missing role to user", async () => {
    const token = await new SignJWT({ username: "bob", userID: "u2", channelID: "" })
      .setProtectedHeader({ alg: "HS256" })
      .sign(new TextEncoder().encode(process.env.JWT_SECRET!));
    assert.equal((await verifyToken(token)).role, "user");
  });

  it("verifyToken rejects an invalid token", async () => {
    await assert.rejects(verifyToken("not-a-jwt"));
  });

  it("verifyToken rejects a token with missing claims", async () => {
    const token = await new SignJWT({ username: "bob" })
      .setProtectedHeader({ alg: "HS256" })
      .sign(new TextEncoder().encode(process.env.JWT_SECRET!));
    await assert.rejects(verifyToken(token));
  });

  it("signToken fails when JWT_SECRET is not configured", async () => {
    const original = process.env.JWT_SECRET;
    delete process.env.JWT_SECRET;
    try {
      assert.throws(
        () => signToken({ username: "bob", userID: "u2", channelID: "" }),
        /JWT_SECRET is not set/
      );
    } finally {
      process.env.JWT_SECRET = original;
    }
  });

  it("hashPassword uses a fresh salt for each call", () => {
    const first = hashPassword("same-password");
    const second = hashPassword("same-password");
    assert.notEqual(first.passwordSalt, second.passwordSalt);
    assert.notEqual(first.passwordHash, second.passwordHash);
  });

  it("verifyPassword returns false for a malformed stored hash", () => {
    const { passwordSalt } = hashPassword("password");
    assert.equal(verifyPassword("password", "not-hex", passwordSalt), false);
  });
});
