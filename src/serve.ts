import server from "./server";

const port = Number(process.env.PORT) || 3000;

// Make it obvious which DynamoDB table this process is using. A stale test
// table name in the shell otherwise surfaces as confusing 404s ("Conversation
// ... not found") for records that do exist in the dev table.
console.log(`DynamoDB table: ${process.env.DYNAMODB_TABLE ?? "(unset)"}`);

server.serve({ port, host: process.env.HOST });
