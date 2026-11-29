import dotenv from "dotenv";
import { resolve } from "path";

// Load local dev env before any module that reads process.env at import time.
// In deployed environments the real process env wins.
dotenv.config({ path: resolve(__dirname, ".env.dev") });
