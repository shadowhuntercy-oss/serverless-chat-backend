import type { Server } from "http";
import type { FastifyInstance } from "fastify";
import supertest from "supertest";

export type TestRequest = ReturnType<typeof supertest>;

/** Prepare a Fastify app and return a supertest client bound to its server. */
export async function createRequest(app: FastifyInstance): Promise<TestRequest> {
  await app.ready();
  return supertest(app.server as Server);
}
