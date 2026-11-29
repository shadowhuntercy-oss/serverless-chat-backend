import lambdaHandler from '@fastify/aws-lambda';
import server from './server';

export const handler = lambdaHandler(server.getServer());