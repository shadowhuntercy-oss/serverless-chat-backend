import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import type { FastifyInstance } from "fastify";
import { buildTestApp, runId, TestDbCleanup } from "../helpers/http-app";
import { createRequest, type TestRequest } from "../helpers/request";
import { UserRepository } from "../../../src/repositories/user/user.repository";
import { hashPassword, verifyPassword, verifyToken } from "../../../src/services/auth.service";
import { makeUser } from "../../helpers/fixtures";

describe("HTTP /auth (real repositories + test DynamoDB)", () => {
  let app: FastifyInstance;
  let request: TestRequest;
  let repo: UserRepository;
  let cleanup: TestDbCleanup;

  before(async () => {
    app = buildTestApp();
    request = await createRequest(app);
    repo = new UserRepository();
    cleanup = new TestDbCleanup();
  });

  after(async () => {
    await cleanup.cleanup();
    await app.close();
  });

  it("POST /auth/register returns 201 and persists the user", async () => {
    const email = `${runId("register")}@example.com`;
    const response = await request.post("/auth/register").send({
      username: runId("user"),
      email,
      password: "Passw0rd!",
    });

    assert.equal(response.statusCode, 201);
    assert.equal(response.body.user.email, email);
    assert.ok(response.body.token);
    assert.equal("passwordHash" in response.body.user, false);
    assert.equal("passwordSalt" in response.body.user, false);

    const id = response.body.user.PK.replace("USER#", "");
    const stored = await repo.findById(id);
    assert.ok(stored);
    assert.equal(stored.email, email);
    assert.equal(
      verifyPassword("Passw0rd!", stored.passwordHash, stored.passwordSalt),
      true
    );
    cleanup.track(stored);

    const claims = await verifyToken(response.body.token);
    assert.equal(claims.userID, id);
  });

  it("POST /auth/login returns a token for valid credentials", async () => {
    const id = runId("login");
    const email = `${id}@example.com`;
    const stored = await repo.create(
      makeUser(id, {
        username: runId("name"),
        email,
        ...hashPassword("correct-password"),
      })
    );
    cleanup.track(stored);

    const response = await request
      .post("/auth/login")
      .send({ email, password: "correct-password" });

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.user.email, email);
    assert.equal((await verifyToken(response.body.token)).userID, id);
  });

  it("POST /auth/login rejects a wrong password", async () => {
    const id = runId("bad-login");
    const email = `${id}@example.com`;
    const stored = await repo.create(
      makeUser(id, { username: runId("name"), email })
    );
    cleanup.track(stored);

    const response = await request
      .post("/auth/login")
      .send({ email, password: "wrong-password" });

    assert.ok(response.statusCode >= 400);
  });

  it("POST /auth/register rejects an invalid request body", async () => {
    const response = await request.post("/auth/register").send({
      username: "ab",
      email: "not-an-email",
      password: "12345",
    });
    assert.ok(response.statusCode >= 400);
  });
});
