import { createClient } from "@libsql/client/web";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { splitStatements } from "./sql.ts";

const url = process.env.TURSO_URL;
const token = process.env.TURSO_TOKEN;
if (!url || !token) {
  console.error("TURSO_URL and TURSO_TOKEN are required");
  process.exit(1);
}

const dir = new URL("../migrations", import.meta.url).pathname;
const db = createClient({ url, authToken: token });

await db.execute("create table if not exists schema_migrations (name text primary key not null, applied_at integer not null)");

const applied = new Set((await db.execute("select name from schema_migrations")).rows.map((r) => String(r.name)));
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

let ran = 0;
for (const file of files) {
  if (applied.has(file)) {
    console.log(`skip   ${file}`);
    continue;
  }
  const statements = splitStatements(readFileSync(join(dir, file), "utf8"));
  for (const statement of statements) await db.execute(statement);
  await db.execute({ sql: "insert into schema_migrations (name, applied_at) values (?, ?)", args: [file, Date.now()] });
  console.log(`applied ${file} (${statements.length} statements)`);
  ran += 1;
}
const tables = await db.execute("select name from sqlite_master where type = 'table' order by name");
console.log(`tables: ${tables.rows.map((r) => String(r.name)).join(", ")}`);
console.log(ran === 0 ? "schema already current" : `applied ${ran} migration(s)`);
