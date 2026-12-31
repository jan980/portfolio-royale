import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/league.js";

test("a growing league reads the strong origin version through the real Blob SDK", async (t) => {
  process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_localtest_fake";
  const data = JSON.stringify({ players: [], padding: "A".repeat(4096) });
  let forceWeak = false;
  const fetch = t.mock.method(globalThis, "fetch", async (url, init) => {
    const identity =
      new Headers(init.headers).get("accept-encoding") === "identity";
    return new Response(data, {
      headers: {
        etag: identity && !forceWeak ? '"version"' : 'W/"version"',
      },
    });
  });
  const read = async () => {
    const res = {
      code: 200,
      setHeader() {},
      status(code) {
        this.code = code;
        return this;
      },
      json() {
        return this.code;
      },
    };
    return handler(
      {
        method: "POST",
        headers: {
          host: "test.local",
          origin: "https://test.local",
          "content-type": "application/json",
          cookie: "other=1",
        },
        body: { action: "read" },
      },
      res,
    );
  };
  assert.equal(await read(), 200);
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(new URL(url).searchParams.get("cache"), "0");
  assert.equal(new Headers(options.headers).get("accept-encoding"), "identity");
  // Never reinterpret a transformed response as a strong storage version.
  forceWeak = true;
  t.mock.method(console, "error", () => {});
  assert.equal(await read(), 503);
  assert.equal(fetch.mock.callCount(), 2);
});
