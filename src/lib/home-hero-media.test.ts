import { test } from "node:test";
import assert from "node:assert/strict";
import { storefrontHeroSources } from "./home-hero-media.ts";

function project(id: string, overrides = {}) {
  return {
    published: {
      coverId: id,
      title: "Hat",
      consent: true,
      archived: false,
      family: "112",
      featured: false,
      ...overrides,
    },
    media: [{ id, alt: "Hat", version: 2 }],
  };
}
const preferences = { heroMediaId: null, focalX: 48, focalY: 62 };

test("only promotes photos in the consented, non-archived gallery", () => {
  assert.deepEqual(
    storefrontHeroSources(
      [project("hidden", { archived: true }), project("no-consent", { consent: false })],
      { ...preferences, heroMediaId: "no-consent" },
    ),
    [],
  );
});

test("preserves approved owner choice and mobile rendition, then ranks and deduplicates covers", () => {
  const sources = storefrontHeroSources(
    [
      project("other"),
      project("featured", { featured: true }),
      project("owner", { family: "256" }),
      project("featured"),
    ],
    { ...preferences, heroMediaId: "owner" },
  );
  assert.deepEqual(
    sources.map((source) => source.url),
    ["/api/media/owner?v=2", "/api/media/featured?v=2", "/api/media/other?v=2"],
  );
  assert.equal(sources[0].position, "48% 62%");
  assert.equal(sources[0].thumbnail, "/api/media/owner?v=2&thumbnail=1");
});

test("unverified owner choice and invalid covers do not enter the fallback chain", () => {
  const sources = storefrontHeroSources(
    [project("invalid", { coverId: "missing" }), project("approved")],
    { ...preferences, heroMediaId: "untracked" },
  );
  assert.deepEqual(
    sources.map((source) => source.url),
    ["/api/media/approved?v=2"],
  );
});
