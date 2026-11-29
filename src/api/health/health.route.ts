import { FastifyInstance } from "fastify";
import { healthCheckHandler } from "./health.controller";

export function healthRoutes(app: FastifyInstance): void {
  app.get("/health", healthCheckHandler);
}
