// 関門の検出器そのものの検査：迂回を仕込んだ一時フォルダで赤になること（検出器が黙って緑にならない）
import { mkdtempSync, mkdirSync, writeFileSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkChoke, checkDynamic, checkExceptions } from "./choke.mjs";

const root = mkdtempSync(join(tmpdir(), "kaname-choke-"));
mkdirSync(join(root, "03_architecture"), { recursive: true });
cpSync("03_architecture/choke-points.json", join(root, "03_architecture/choke-points.json"));
cpSync("03_architecture/choke-point-exceptions.md", join(root, "03_architecture/choke-point-exceptions.md"));
mkdirSync(join(root, "packages/bad/src"), { recursive: true });
mkdirSync(join(root, "packages/actions/src"), { recursive: true });
writeFileSync(join(root, "packages/bad/src/a.ts"), 'import axios from "axios";\nexport const f = () => fetch("http://x");\nexport const e = () => eval("1");\n');
writeFileSync(join(root, "packages/actions/src/ok.ts"), 'export const g = () => fetch("http://x");\n');
// 通しの試験の置き場 apps/e2e は試験として見ない。名前が似た別の置き場（apps/e2e-x）は見る（K-65）
mkdirSync(join(root, "apps/e2e/staging/_lib"), { recursive: true });
mkdirSync(join(root, "apps/e2e-x/src"), { recursive: true });
writeFileSync(join(root, "apps/e2e/staging/_lib/t.ts"), 'import { readFileSync } from "node:fs";\nexport const t = () => fetch("http://x");\n');
writeFileSync(join(root, "apps/e2e-x/src/b.ts"), 'export const b = () => fetch("http://x");\n');
// 作り手の置き場 apps/<app>/build は道具として見ない。名前が似た製品の置き場（apps/<app>/src/build）は見る（K-1519）
mkdirSync(join(root, "apps/ui/build"), { recursive: true });
mkdirSync(join(root, "apps/ui/src/build"), { recursive: true });
writeFileSync(join(root, "apps/ui/build/build.mjs"), 'import { readFileSync } from "node:fs";\nexport const r = readFileSync;\n');
writeFileSync(join(root, "apps/ui/src/build/c.ts"), 'import { readFileSync } from "node:fs";\nexport const r = readFileSync;\n');
const c1 = checkChoke("C1", root);
const dyn = checkDynamic(root);
const ex = checkExceptions(root);
const c4 = checkChoke("C4", root);
const ok =
  c1.violations.length === 3 &&
  c1.violations.filter((v) => v.startsWith("packages/bad/")).length === 2 &&
  c1.violations.some((v) => v.startsWith("apps/e2e-x/src/b.ts:1")) &&
  !c1.violations.some((v) => v.startsWith("apps/e2e/")) &&
  !c4.violations.some((v) => v.startsWith("apps/e2e/")) &&
  !c4.violations.some((v) => v.startsWith("apps/ui/build/")) &&
  c4.violations.some((v) => v.startsWith("apps/ui/src/build/c.ts:1")) &&
  dyn.length === 1 &&
  ex.length === 0;
console.log(ok ? "[choke self-test] OK（迂回 3・動的 1 を検出、関門の中と通しの試験の置き場は許可）" : `[choke self-test] NG ${JSON.stringify({ c1: c1.violations, c4: c4.violations, dyn, ex })}`);
process.exit(ok ? 0 : 1);
