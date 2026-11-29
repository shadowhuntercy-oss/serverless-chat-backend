import { FastifyRequest, FastifyReply} from 'fastify';
import healthCheckService, { HealthCheckService } from "../../services/healthcheck.services";

export const healthCheckHandler = async (
    _request: FastifyRequest, 
    reply: FastifyReply,
    service: HealthCheckService = healthCheckService
) => {
    return reply.send(service.checkHealth());    
}