import "server-only";

/** Server-only entry point to the database for application code (pages, Server Actions, Route Handlers). */
export { getDatabase, schema, type Database } from "./client";
