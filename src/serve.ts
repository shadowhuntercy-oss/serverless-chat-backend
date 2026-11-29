import server from './server';
import dotenv from 'dotenv';
import { resolve } from 'path';
// Load the app (dev) environment explicitly so the app never accidentally
// picks up test env vars.
dotenv.config({ path: resolve(__dirname, '.env.dev') });

server.serve({ port: Number(process.env.PORT) || 3000, host: process.env.HOST })