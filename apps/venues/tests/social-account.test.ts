import test from "node:test";
import assert from "node:assert/strict";
import { isSocialOnly, needsSignupDetails } from "../lib/social-account";

const u = (...providers: string[]) => ({ app_metadata: { provider: providers[0], providers } });

test("existing email accounts are never asked for details, even with Google/Apple joined on", () => {
  assert.equal(needsSignupDetails(u("email"), null), false);
  assert.equal(needsSignupDetails(u("email", "google"), null), false);
  assert.equal(needsSignupDetails(u("email", "apple"), ""), false);
  assert.equal(needsSignupDetails(u("phone", "google"), null), false);
});
test("a new Google/Apple account finishes its details once", () => {
  assert.equal(needsSignupDetails(u("google"), null), true);
  assert.equal(needsSignupDetails(u("apple"), "  "), true);
  assert.equal(needsSignupDetails(u("apple"), "(555) 555-0100"), false);
});
test("unknown providers count as an existing account", () => {
  assert.equal(isSocialOnly({ app_metadata: {} }), false);
  assert.equal(isSocialOnly({ app_metadata: { provider: "google" } }), true);
});
