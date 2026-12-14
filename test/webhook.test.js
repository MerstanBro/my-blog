import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hasPendingRebuild } from "../lib/manifest.js";
import {
  allowedContentRef,
  hasPublishableChanges,
  isPublishablePath,
  shouldSkipRebuild,
} from "../lib/webhook.js";

describe("webhook", () => {
  it("skips when every commit asks to skip rebuild", () => {
    assert.equal(
      shouldSkipRebuild({
        commits: [{ message: "like words [skip rebuild]" }],
      }),
      true,
    );
    assert.equal(
      shouldSkipRebuild({
        commits: [
          { message: "like words [skip rebuild]" },
          { message: "real content change" },
        ],
      }),
      false,
    );
    assert.equal(shouldSkipRebuild({ commits: [] }), false);
  });

  it("checks content branch refs", () => {
    assert.equal(allowedContentRef("refs/heads/main", "main").ok, true);
    assert.equal(allowedContentRef("refs/heads/dev", "main").ok, false);
  });

  it("distinguishes published content paths from workspace/draft noise", () => {
    assert.equal(isPublishablePath("Essays/ar/emir-abdelkader.md"), true);
    assert.equal(isPublishablePath("Translations/en/emir-abdelkader.en.md"), true);
    assert.equal(isPublishablePath("content.json"), true);
    assert.equal(isPublishablePath("comments/approved/ali.json"), true);
    assert.equal(isPublishablePath(".obsidian/workspace.json"), false);
    assert.equal(isPublishablePath("Drafts/work-in-progress.md"), false);
    assert.equal(isPublishablePath("Review/Pending/note.md"), false);
    assert.equal(isPublishablePath("likes/ali.json"), false);
    assert.equal(isPublishablePath("README.md"), false);
  });

  it("skips pushes that only change drafts or Obsidian workspace files", () => {
    assert.equal(
      hasPublishableChanges({
        commits: [
          {
            message: "obsidian sync",
            added: ["Drafts/idea.md"],
            modified: [".obsidian/workspace.json"],
            removed: [],
          },
        ],
      }).ok,
      false,
    );

    const real = hasPublishableChanges({
      commits: [
        {
          message: "publish essay",
          added: [],
          modified: [".obsidian/workspace.json", "Essays/ar/ibn_arabi.md"],
          removed: [],
        },
      ],
    });
    assert.equal(real.ok, true);
    assert.deepEqual(real.matched, ["Essays/ar/ibn_arabi.md"]);

    // Fails open when file lists are absent (e.g. GitLab manual test button).
    assert.equal(hasPublishableChanges({ commits: [{ message: "test" }] }).ok, true);
  });

  it("detects when rebuild-manifest has pending changes", () => {
    assert.equal(hasPendingRebuild({ full: false, indexes: false, posts: [], commentPages: [] }), false);
    assert.equal(hasPendingRebuild({ full: true, indexes: false, posts: [], commentPages: [] }), true);
    assert.equal(hasPendingRebuild({ full: false, indexes: false, posts: ["ali.md"], commentPages: [] }), true);
  });
});
