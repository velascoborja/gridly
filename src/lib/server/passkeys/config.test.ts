import test from "node:test";
import assert from "node:assert/strict";
import { resolveWebAuthnConfig } from "./config.ts";

test("resolveWebAuthnConfig prefers explicit WEBAUTHN_* env overrides", () => {
  const config = resolveWebAuthnConfig("https://preview.example.com/api/user/passkeys", {
    WEBAUTHN_RP_ID: "appgridly.com",
    WEBAUTHN_ORIGIN: "https://appgridly.com",
  });

  assert.deepEqual(config, {
    rpName: "Gridly",
    rpID: "appgridly.com",
    expectedOrigin: "https://appgridly.com",
  });
});

test("resolveWebAuthnConfig uses localhost origin from request during local development", () => {
  const config = resolveWebAuthnConfig("http://localhost:3001/api/user/passkeys", {
    NEXT_PUBLIC_APP_URL: "https://appgridly.com",
  });

  assert.deepEqual(config, {
    rpName: "Gridly",
    rpID: "localhost",
    expectedOrigin: "http://localhost:3001",
  });
});

test("resolveWebAuthnConfig falls back to NEXT_PUBLIC_APP_URL in production", () => {
  const config = resolveWebAuthnConfig("https://internal.vercel.app/api/user/passkeys", {
    NEXT_PUBLIC_APP_URL: "https://appgridly.com",
  });

  assert.deepEqual(config, {
    rpName: "Gridly",
    rpID: "appgridly.com",
    expectedOrigin: "https://appgridly.com",
  });
});
