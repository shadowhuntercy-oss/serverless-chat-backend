import lambdaHandler from '@fastify/aws-lambda';
import server from './server';

const app = server.getApp();

export const handler = lambdaHandler(app);