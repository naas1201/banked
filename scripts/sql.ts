/** Split a migration file into executable statements, dropping `--` comment lines. */
export function splitStatements(sql: string): string[] {
  const lines = sql
    .split("\n")
    .map((l) => l.replace(/--.*$/, ""))
    .join("\n");
  return lines
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
