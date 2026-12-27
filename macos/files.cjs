const { open, realpath, readFile, stat } = require("node:fs/promises");
const { join, extname, sep } = require("node:path");
const { Readable } = require("node:stream");
const { createHash } = require("node:crypto");

const origin = "kart://offline";
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp",
  ".ogg": "audio/ogg", ".json": "application/json", ".woff2": "font/woff2",
};
const policy = [
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "connect-src 'self' blob: data:",
  "worker-src 'self' blob:", "img-src 'self' blob: data:", "media-src 'self' blob: data:",
  "style-src 'self' 'unsafe-inline'", "font-src 'self' blob: data:", "base-uri 'none'",
  "form-action 'none'", "frame-ancestors 'none'",
].join("; ");

// Expose only the production bundle and the data it actually uses. In
// particular, never serve the mirror's old entry point or server configuration.
function route(request) {
  const url = new URL(request.url);
  if (url.protocol !== "kart:" || url.host !== "offline" || url.username || url.password) return;
  const name = decodeURIComponent(url.pathname.slice(1));
  if (name.split("/").some(s => !s || s === "." || s === ".." || /[\\\0]/.test(s))) return;
  if (/^assets\/(index-mDCnV9Uo\.css|motor-vorbis-B0OpSz3w\.wasm)$/.test(name) ||
      /^__p3553\/(resources|archive-index)$/.test(name) ||
      /^p3553\/[\w.-]+\.(rho5?|pk)$/.test(name) ||
      /^(ui|classic-hud)\/.+\.(png|webp|ogg|bml)$/.test(name)) return ["mirror", name];
  if (name === "index.html" || /^assets\/[\w.-]+\.(js|bin|css|webp|png|woff2)$/.test(name))
    return ["web", name];
}

function serve(roots) {
  return async request => {
    if (request.method !== "GET") return new Response(null, { status: 405 });
    try {
      const target = route(request);
      if (!target) return new Response(null, { status: 404 });
      const [root, name] = target;
      const base = roots[root];
      const file = await realpath(join(base, name));
      if (!file.startsWith(base + sep)) return new Response(null, { status: 403 });
      const headers = {
        "Content-Type": types[extname(name)] ?? "application/octet-stream",
        "Content-Security-Policy": policy,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      };
      if (root === "web") return new Response(await readFile(file), { headers });
      const handle = await open(file, "r");
      try {
        const { size } = await handle.stat();
        const range = request.headers.get("Range");
        const options = {};
        if (range !== null) {
          const match = /^bytes=(\d+)-(\d*)$/.exec(range);
          const start = Number(match?.[1]);
          const end = match?.[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
          if (!Number.isSafeInteger(start) || start > end) {
            await handle.close();
            return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
          }
          Object.assign(options, { start, end });
          headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
          headers["Content-Length"] = String(end - start + 1);
        } else headers["Content-Length"] = String(size);
        headers["Accept-Ranges"] = "bytes";
        const stream = Readable.toWeb(handle.createReadStream(options));
        return new Response(stream, { status: range === null ? 200 : 206, headers });
      } catch (error) {
        await handle.close();
        throw error;
      }
    } catch (error) {
      if (error.code !== "ENOENT" && !(error instanceof URIError)) console.error(error);
      return new Response(null, { status: 404 });
    }
  };
}

// Verify full hashes while building. At launch check sizes only, so missing
// LFS objects are caught without re-reading several GiB every time.
async function checkMirror(folder, hashFiles = false) {
  const { files, revision, version } = JSON.parse(await readFile(join(folder, "__p3553/resources"), "utf8"));
  if (version !== "p3553" || !files?.length) throw Error("Invalid KartSim resource list");
  await stat(join(folder, "__p3553/archive-index"));
  for (const { name, size, sha256 } of files) {
    if (!/^[\w.-]+\.(rho5?|pk)$/.test(name)) throw Error("Invalid resource name");
    const file = join(folder, version, name);
    if ((await stat(file)).size !== size) throw Error(name + " 大小不符，請確認已執行 git lfs pull。");
    if (hashFiles) {
      const hash = createHash("sha256");
      for await (const chunk of require("node:fs").createReadStream(file)) hash.update(chunk);
      if (hash.digest("hex") !== sha256) throw Error(name + " SHA-256 不符。");
    }
  }
  return revision;
}

module.exports = { origin, serve, checkMirror };
