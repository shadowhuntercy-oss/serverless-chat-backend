import Fastify, {FastifyInstance } from "fastify";
import { createServer } from "http";
import dotenv from 'dotenv';
import { resolve } from 'path';
// Load the app (dev) environment explicitly so the app never accidentally
// picks up test env vars.
dotenv.config({ path: resolve(__dirname, ".env.dev") });

class Server {
    private app: FastifyInstance

    constructor() {
        this.app = Fastify({ logger: true});
    }

    public getApp(): FastifyInstance {
        return this.app;
    }

    public getHttpServer() {
        return createServer(this.app.routing);
    }

    public serve({port, host = "0.0.0.0"}: {port: number, host?: string}) {
        this.app.listen({ port, host }, () => {
            console.log(`Server is running on port http://${host}:${port}`);
        });
    }
}

const server = new Server();
export default server