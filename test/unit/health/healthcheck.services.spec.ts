import { test, describe } from 'node:test';
import assert from 'node:assert';
import { HealthCheckService } from '../../../src/services/healthcheck.services';

describe('HealthCheckService (unit)', () => {
  test('checkHealth() returns a healthy status with expected shape', (t) => {
    const service = new HealthCheckService();
    const result = service.checkHealth();

    assert.strictEqual(result.status, 'ok');
    assert.strictEqual(result.message, 'Serverless API is running');
    assert.ok(typeof result.timestamp === 'string');
    assert.ok(new Date(result.timestamp).toISOString() === result.timestamp);
  });

  test('checkHealth() returns a valid ISO 8601 timestamp', (t) => {
    const service = new HealthCheckService();
    const result = service.checkHealth();

    const isoRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
    assert.match(result.timestamp, isoRegex);
  });

  test('checkHealth() returns consistent structure across calls', (t) => {
    const service = new HealthCheckService();
    const first = service.checkHealth();
    const second = service.checkHealth();

    assert.strictEqual(first.status, second.status);
    assert.strictEqual(first.message, second.message);
    assert.ok(typeof first.timestamp === 'string');
    assert.ok(typeof second.timestamp === 'string');
  });
});
