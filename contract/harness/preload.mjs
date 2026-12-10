// Test only. Loaded into the Next.js server with `node --import` by the contract
// suite, before any app code. Sends every request the server makes to another host
// to the fake upstream server, as `<CONTRACT_UPSTREAM_URL>/<host>/<path>`.
import http from "node:http";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";

const upstream = new URL(process.env.CONTRACT_UPSTREAM_URL);
const direct = new Set([
  upstream.host,
  `127.0.0.1:${process.env.PORT}`,
  `localhost:${process.env.PORT}`,
]);

/** Where to send a request instead, or null to leave it alone. */
function redirect(url) {
  if (!/^https?:$/.test(url.protocol) || direct.has(url.host)) return null;
  return new URL(`/${url.host}${url.pathname}${url.search}`, upstream);
}

const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const isRequest = input instanceof Request;
  const target = redirect(new URL(isRequest ? input.url : input));
  if (!target) return realFetch(input, init);
  return realFetch(isRequest ? new Request(target, input) : target, init);
};

const realRequest = http.request;
for (const [module, protocol] of [
  [http, "http:"],
  [https, "https:"],
]) {
  const original = module.request;

  // Accepts (url, options?, callback?) and (options, callback?), like the original.
  module.request = (...args) => {
    const hasUrl = typeof args[0] === "string" || args[0] instanceof URL;
    const base = hasUrl ? new URL(args[0]) : undefined;
    const options = (hasUrl ? args[1] : args[0]) ?? {};
    const callback = args.find((arg) => typeof arg === "function");
    const given = typeof options === "function" ? {} : options;
    if (given.socketPath) return original(...args);

    const scheme = given.protocol ?? base?.protocol ?? protocol;
    const host = given.hostname ?? given.host ?? base?.hostname ?? "localhost";
    const port = given.port ?? base?.port ?? "";
    const path = given.path ?? (base ? `${base.pathname}${base.search}` : "/");
    const target = redirect(new URL(path, `${scheme}//${host}${port ? `:${port}` : ""}`));
    if (!target) return original(...args);

    return realRequest(
      {
        ...given,
        protocol: "http:",
        host: target.hostname,
        hostname: target.hostname,
        port: target.port,
        path: `${target.pathname}${target.search}`,
        agent: undefined,
      },
      callback,
    );
  };
  module.get = (...args) => {
    const request = module.request(...args);
    request.end();
    return request;
  };
}
// Makes `import { request } from "node:https"` see the replacements too.
syncBuiltinESMExports();
