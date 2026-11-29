// Test setup: loads the separate test environment (.env.test) so that
// unit/integration tests use a dedicated DynamoDB table (serverless-test-items)
// and a distinct JWT secret, without any risk of hitting the app's dev table.
import dotenv from 'dotenv';
import { resolve } from 'path';

dotenv.config({ path: resolve(__dirname, '.env.test') });