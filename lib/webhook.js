export function shouldSkipRebuild(payload = {}, headers = {}) {
  const commits = Array.isArray(payload.commits) ? payload.commits : [];
  if (!commits.length) return false;

  const messages = commits.map((commit) => String(commit.message || ""));
  // Skip only when every commit in the push asks to skip rebuild.
  return messages.every((message) => message.includes("[skip rebuild]"));
}

export function allowedContentRef(payloadRef, expectedBranch = "main") {
  const allowed = `refs/heads/${expectedBranch}`;
  if (!payloadRef) return { ok: true, allowed };
  return { ok: payloadRef === allowed, allowed };
}

/**
 * True if a file in the content vault affects the rendered static site.
 * Ignores Obsidian UI state, drafts, review inbox notes, likes, and tooling scripts.
 */
export function isPublishablePath(filePath = "") {
  const p = String(filePath || "").replace(/^\/+/, "");
  if (!p) return false;
  if (
    p.startsWith(".obsidian/") ||
    p.startsWith(".husky/") ||
    p.startsWith("Drafts/") ||
    p.startsWith("Writing/") ||
    p.startsWith("Review/") ||
    p.startsWith("likes/") ||
    p.startsWith("tests/")
  ) {
    return false;
  }
  if (
    p.startsWith("Essays/") ||
    p.startsWith("Translations/") ||
    p.startsWith("pages/") ||
    p.startsWith("tags/") ||
    p.startsWith("comments/approved/")
  ) {
    return true;
  }
  if (
    p === "content.json" ||
    p === "details.json" ||
    p === "leaderboard.json" ||
    p === "rebuild-manifest.json"
  ) {
    return true;
  }
  // Legacy root-level markdown posts (exclude README.md).
  return /^[^/]+\.md$/i.test(p) && p.toLowerCase() !== "readme.md";
}

/** Collect all added/modified/removed file paths from non-skipped GitLab push commits. */
export function changedFilesFromPayload(payload = {}) {
  const commits = Array.isArray(payload.commits) ? payload.commits : [];
  const files = [];
  let hasFileLists = false;
  for (const commit of commits) {
    const message = String(commit?.message || "");
    if (message.includes("[skip rebuild]")) continue;
    for (const key of ["added", "modified", "removed"]) {
      if (Array.isArray(commit?.[key])) {
        hasFileLists = true;
        for (const file of commit[key]) {
          if (file) files.push(String(file));
        }
      }
    }
  }
  return { files: [...new Set(files)], hasFileLists };
}

/**
 * Returns whether a GitLab push touched any published site file.
 * Fails open when the payload omits file lists (e.g., manual webhook tests).
 */
export function hasPublishableChanges(payload = {}) {
  const { files, hasFileLists } = changedFilesFromPayload(payload);
  if (!hasFileLists) return { ok: true, matched: [] };
  const matched = files.filter(isPublishablePath);
  return { ok: matched.length > 0, matched };
}
