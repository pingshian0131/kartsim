import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { packager } from "@electron/packager";
import checksums from "electron/checksums.json" with { type: "json" };
import { checkMirror } from "./files.cjs";
import pkg from "./package.json" with { type: "json" };

if (process.platform !== "darwin") throw Error("Run this build on macOS.");
const root = resolve(import.meta.dirname, "..");
const client = join(root, "client");
const work = join(import.meta.dirname, "dist");
const stage = join(work, "app");
const out = join(root, "dist");
const run = (tool, args, cwd = import.meta.dirname) => execFileSync(tool, args, { cwd, stdio: "inherit" });

console.log("Checking local KartSim archives…");
const revision = await checkMirror(join(root, "mirror"), true);
await mkdir(stage, { recursive: true });
await mkdir(out, { recursive: true });
for (const name of ["main.cjs", "files.cjs"]) await copyFile(join(import.meta.dirname, name), join(stage, name));
await writeFile(join(stage, "package.json"), JSON.stringify({
  name: pkg.name, version: pkg.version, productName: pkg.productName, main: pkg.main, revision,
}));
const web = join(stage, "web");
run(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--mode", "macos",
  "--outDir", web, "--emptyOutDir"], client);
const index = join(web, "index.html");
await writeFile(index, (await readFile(index, "utf8")).replace(/<title>.*?<\/title>/, "<title>KartSim 單機版</title>"));

const icons = join(work, "KartSim.iconset");
await mkdir(icons, { recursive: true });
run("xcrun", ["swift", "icon.swift", icons]);
run("iconutil", ["-c", "icns", icons]);
const [built] = await packager({
  name: pkg.productName, appBundleId: "io.github.pingshian0131.kartsim.offline",
  electronVersion: pkg.devDependencies.electron, download: { checksums },
  platform: "darwin", arch: process.arch, icon: join(work, "KartSim.icns"),
  dir: stage, out: work, overwrite: true, asar: true, prune: false,
});
const bundle = join(built, "KartSim.app");
// Local ad-hoc signature, no developer account, keychain or notarization required.
run("codesign", ["--force", "--deep", "--sign", "-", bundle]);
run("codesign", ["--verify", "--deep", "--strict", bundle]);
const target = join(out, "KartSim.app");
const previous = await readFile(join(target, "Contents/Info.plist"), "utf8").catch(error => {
  if (error.code !== "ENOENT") throw error;
});
if (previous !== undefined) {
  if (!previous.includes("io.github.pingshian0131.kartsim.offline")) throw Error("Unexpected app at " + target);
  await rm(target, { recursive: true });
}
await rename(bundle, target);
console.log(target);
