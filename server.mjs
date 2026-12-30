import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "dist");
const port = Number(process.env.PORT) || 4173;
const host = process.env.HOST || "127.0.0.1";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".glb": "model/gltf-binary",
  ".wasm": "application/wasm",
  ".pf_fragment": "application/octet-stream",
  ".pf_index": "application/octet-stream",
  ".pf_meta": "application/octet-stream",
  ".pagefind": "application/octet-stream",
};

function resolveFile(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const target = path.normalize(path.join(root, decoded));
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  if (existsSync(target)) {
    const stat = statSync(target);
    if (stat.isDirectory()) {
      const index = path.join(target, "index.html");
      return existsSync(index) ? index : null;
    }
    return target;
  }
  // Extensionless URLs (e.g. /pagefind/pagefind.js style handled by file check; /about -> /about/)
  if (!path.extname(target) && existsSync(path.join(target, "index.html"))) {
    return path.join(target, "index.html");
  }
  return null;
}

function handleRequest(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }

  const { pathname } = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  let file = resolveFile(pathname);

  if (!file && !path.extname(pathname) && !pathname.endsWith("/")) {
    res.writeHead(301, { Location: `${pathname}/${new URL(req.url, "http://x").search}` }).end();
    return;
  }

  const status = file ? 200 : 404;
  if (!file) file = path.join(root, "404.html");

  // The build replaces dist/ wholesale, so a file can vanish between resolve and stat.
  let stat;
  try {
    stat = statSync(file);
  } catch {
    if (status === 200) {
      res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "1" }).end("Site is rebuilding, try again shortly.");
    } else {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found");
    }
    return;
  }

  const type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
  const headers = {
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Cache-Control": file.includes(`${path.sep}assets${path.sep}`) ? "public, max-age=3600" : "no-cache",
  };

  const range = req.headers.range;
  if (range && status === 200) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match) {
      let start = match[1] === "" ? Math.max(0, stat.size - Number(match[2])) : Number(match[1]);
      let end = match[1] === "" || match[2] === "" ? stat.size - 1 : Math.min(Number(match[2]), stat.size - 1);
      if (start <= end && end < stat.size) {
        res.writeHead(206, {
          ...headers,
          "Content-Range": `bytes ${start}-${end}/${stat.size}`,
          "Content-Length": end - start + 1,
        });
        if (req.method === "HEAD") return res.end();
        const stream = createReadStream(file, { start, end });
        stream.on("error", () => res.destroy());
        stream.pipe(res);
        return;
      }
      res.writeHead(416, { "Content-Range": `bytes */${stat.size}` }).end();
      return;
    }
  }

  res.writeHead(status, { ...headers, "Content-Length": stat.size });
  if (req.method === "HEAD") return res.end();
  const stream = createReadStream(file);
  stream.on("error", () => res.destroy());
  stream.pipe(res);
}

const server = createServer((req, res) => {
  try {
    handleRequest(req, res);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Internal server error");
  }
});

server.listen(port, host, () => {
  console.log(`Serving dist/ at http://${host}:${port}/`);
});
