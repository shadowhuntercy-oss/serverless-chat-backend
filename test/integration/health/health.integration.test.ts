import { test, describe } from 'node:test';
import assert from 'node:assert';
import Fastify from 'fastify';
import '../helpers/http-app';
import { createRequest } from '../helpers/request';
import { healthCheckHandler } from '../../../src/api/health/health.controller';

describe('GET /health (integration)', () => {
  test('returns 200 with healthy status', async (t) => {
    const app = Fastify({ logger: false });

    app.get('/health', healthCheckHandler);

    const request = await createRequest(app);

    const response = await request.get('/health');

    assert.strictEqual(response.statusCode, 200);
    assert.strictEqual(response.body.status, 'ok');
    assert.strictEqual(response.body.message, 'Serverless API is running');
    assert.ok(typeof response.body.timestamp === 'string');

    await app.close();
  });

  test('returns JSON content type', async (t) => {
    const app = Fastify({ logger: false });

    app.get('/health', healthCheckHandler);

    const request = await createRequest(app);

    const response = await request.get('/health');

    assert.strictEqual(response.statusCode, 200);
    assert.ok(response.headers['content-type']?.includes('application/json'));

    await app.close();
  });

  test('Lambda handler exposes GET /health', async () => {
    const { handler } = await import('../../../src/handler');

    const response = await handler(
      {
        resource: '/{proxy+}',
        path: '/health',
        httpMethod: 'GET',
        headers: { host: 'localhost' },
        multiValueHeaders: {},
        queryStringParameters: null,
        multiValueQueryStringParameters: null,
        requestContext: { stage: 'dev' },
        pathParameters: { proxy: 'health' },
        stageVariables: null,
        body: null,
        isBase64Encoded: false,
      } as any,
      {} as any
    );

    assert.strictEqual(response.statusCode, 200);
    assert.strictEqual(JSON.parse(response.body).status, 'ok');
  });
});
