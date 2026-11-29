import server from "./server";

server.serve({ port: Number(process.env.PORT) || 3000, host: process.env.HOST });
