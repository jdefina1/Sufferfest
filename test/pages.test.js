import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const dir = fileURLToPath(new URL("../public/", import.meta.url));
for (const f of readdirSync(dir)) {
  if (f.endsWith(".js")) test(`${f} is valid code`, () => { execFileSync(process.execPath, ["--check", dir + f], { stdio: "pipe" }); });
  if (f.endsWith(".html")) test(`${f} loads files that exist`, () => {
    for (const [, src] of readFileSync(dir + f, "utf8").matchAll(/(?:src|href)="\/([\w.-]+\.\w+)"/g)) assert.ok(existsSync(dir + src), src);
  });
}
