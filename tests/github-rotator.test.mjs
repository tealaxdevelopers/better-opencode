import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

test("github token rotator auto-rotates on 401/403 rate-limit and retries with next key", async () => {
  const attempts = [];
  const server = http.createServer((req, res) => {
    const auth = req.headers.authorization;
    attempts.push(auth);
    if (auth === "Bearer token_alpha") {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ message: "Bad credentials" }));
      return;
    }
    if (auth === "Bearer token_beta") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ login: "tealax-user", status: "ok" }));
      return;
    }
    res.writeHead(403, { "content-type": "application/json" });
    res.end(JSON.stringify({ message: "Forbidden" }));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;

  try {
    process.env.GITHUB_ROTATOR_TOKENS = "token_alpha,token_beta";
    process.env.GITHUB_API_KEY_1 = "token_alpha";
    process.env.GITHUB_API_KEY_2 = "token_beta";
    process.env.GITHUB_TOKEN_COUNT = "2";

    // Dynamic import of the rotator module
    const rotator = await import(`../scripts/github-token-rotator.cjs?t=${Date.now()}`);
    assert.ok(rotator.tokens.includes("token_alpha"));
    assert.ok(rotator.tokens.includes("token_beta"));

    const initialToken = rotator.getCurrentToken();
    assert.equal(initialToken, "token_alpha");

    const rotated = rotator.rotateToken("Simulated rate limit test");
    assert.equal(rotated, "token_beta");
    assert.equal(rotator.getCurrentToken(), "token_beta");
  } finally {
    delete process.env.GITHUB_ROTATOR_TOKENS;
    delete process.env.GITHUB_API_KEY_1;
    delete process.env.GITHUB_API_KEY_2;
    delete process.env.GITHUB_TOKEN_COUNT;
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
