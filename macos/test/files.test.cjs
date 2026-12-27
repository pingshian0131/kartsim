const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, realpath, mkdir, writeFile, symlink, rm } = require("node:fs/promises");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { createHash } = require("node:crypto");
const { serve, checkMirror, origin } = require("../files.cjs");

async function setup(t) {
  const tmp = await realpath(await mkdtemp(join(tmpdir(), "kart-test-")));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const mirror = join(tmp, "mirror"), web = join(tmp, "web");
  for (const folder of [web, join(mirror, "p3553"), join(mirror, "__p3553")])
    await mkdir(folder, { recursive: true });
  await writeFile(join(web, "index.html"), "home");
  const file = join(mirror, "p3553/a.rho");
  await writeFile(file, "0123456789");
  const handle = serve({ mirror, web });
  return { mirror, web, file, get: (name, headers) => handle(new Request(origin + name, { headers })) };
}

test("exact byte ranges for game archives, including retries at EOF", async t => {
  const { get } = await setup(t);
  for (const [range, result] of [["bytes=2-5", "2345"], ["bytes=8-", "89"], ["bytes=8-20", "89"]]) {
    const response = await get("/p3553/a.rho?v=x", { Range: range });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("Content-Range"), result === "2345" ? "bytes 2-5/10" : "bytes 8-9/10");
    assert.equal(await response.text(), result);
  }
  for (const range of ["bytes=8-2", "bytes=10-", "bytes=1-2,5-6"])
    assert.equal((await get("/p3553/a.rho", { Range: range })).status, 416);
});

test("only known files can be read and the entry point enforces a local CSP", async t => {
  const { mirror, web, get } = await setup(t);
  await symlink(join(web, "index.html"), join(mirror, "p3553/escape.rho"));
  for (const name of ["/p3553/escape.rho", "/multiplayer-config.js", "/api/me",
    "/p3553/%2e%2e%2findex.html", "/%FF", "/editor.html", "/assets/../main.cjs"])
    assert.ok((await get(name)).status >= 400);
  const response = await get("/index.html");
  assert.match(response.headers.get("Content-Security-Policy"), /default-src 'none'/);
  assert.equal(await response.text(), "home");
});

test("detect LFS pointers and wrong same-size contents at build time", async t => {
  const { mirror, file } = await setup(t);
  await writeFile(join(mirror, "__p3553/resources"), JSON.stringify({ version: "p3553", revision: "test",
    files: [{ name: "a.rho", size: 10, sha256: createHash("sha256").update("0123456789").digest("hex") }] }));
  await writeFile(join(mirror, "__p3553/archive-index"), "idx");
  assert.equal(await checkMirror(mirror, true), "test");
  await writeFile(file, "abcdefghij");
  await assert.rejects(checkMirror(mirror, true), /SHA-256/);
  await writeFile(file, "version https://git-lfs.github.com/spec/v1");
  await assert.rejects(checkMirror(mirror), /git lfs pull/);
});
