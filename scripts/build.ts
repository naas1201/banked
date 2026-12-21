import { build } from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const DIST = join(ROOT, "dist");

async function main(): Promise<void> {
  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });

  await build({
    entryPoints: [join(ROOT, "src/client/main.ts")],
    bundle: true,
    format: "esm",
    target: ["es2020", "safari16"],
    minify: true,
    legalComments: "none",
    outfile: join(DIST, "app.js"),
    logLevel: "warning",
  });

  cpSync(join(ROOT, "src/client/styles.css"), join(DIST, "styles.css"));
  cpSync(join(ROOT, "src/client/index.html"), join(DIST, "index.html"));
  cpSync(join(ROOT, "public"), DIST, { recursive: true });

  const hash = createHash("sha256");
  hash.update(readFileSync(join(DIST, "app.js")));
  hash.update(readFileSync(join(DIST, "styles.css")));
  const version = hash.digest("hex").slice(0, 10);

  const swPath = join(DIST, "sw.js");
  const swSource = readFileSync(swPath, "utf8");
  const swBuilt = swSource.replaceAll("__VERSION__", version);
  if (swBuilt.includes("__VERSION__")) throw new Error("sw.js still contains the version placeholder");
  if (!swBuilt.includes(`const VERSION = "${version}"`)) throw new Error("sw.js version was not injected");
  writeFileSync(swPath, swBuilt);

  const bytes = (file: string): number => readFileSync(join(DIST, file)).length;
  console.log(`build ${version}`);
  console.log(`  app.js     ${(bytes("app.js") / 1024).toFixed(1)} kB`);
  console.log(`  styles.css ${(bytes("styles.css") / 1024).toFixed(1)} kB`);
  console.log(`  index.html ${(bytes("index.html") / 1024).toFixed(1)} kB`);
}

await main();
