/**
 * Scheduled safety-net sync (Vercel Cron → checks GitLab rebuild-manifest.json → Vercel Deploy Hook).
 *
 * Runs daily at 03:00 UTC (06:00 +03:00) via vercel.json `crons`, and only triggers a rebuild
 * when `rebuild-manifest.json` actually has pending unpublished changes. If nothing changed
 * (or the instant webhook already rebuilt and cleared the manifest), this exits with zero builds.
 */
import { createGitlabClient, gitlabConfig } from "../lib/gitlab.js";
import { hasPendingRebuild, parseManifest } from "../lib/manifest.js";

function isAuthorized(request) {
  const cronSecret = process.env.CRON_SECRET;
  const webhookSecret = process.env.GITLAB_WEBHOOK_SECRET;
  const authHeader = String(request.headers.authorization || "");
  const tokenHeader = String(request.headers["x-gitlab-token"] || "");

  if (cronSecret && authHeader === `Bearer ${cronSecret}`) return true;
  if (webhookSecret && (tokenHeader === webhookSecret || authHeader === `Bearer ${webhookSecret}`)) return true;

  // If CRON_SECRET is not set, allow Vercel's internal cron user-agent so the schedule works out of the box.
  const ua = String(request.headers["user-agent"] || "");
  if (!cronSecret && ua.startsWith("vercel-cron/")) return true;

  return false;
}

export default async function handler(request, response) {
  if (request.method !== "GET" && request.method !== "POST") {
    response.setHeader("Allow", "GET, POST");
    return response.status(405).json({ error: "Method not allowed" });
  }

  if (!isAuthorized(request)) {
    return response.status(401).json({ error: "Unauthorized" });
  }

  const deployHook = process.env.VERCEL_DEPLOY_HOOK_URL;
  const { projectId, token, ref } = gitlabConfig();
  if (!deployHook || !projectId || !token) {
    return response.status(503).json({
      error: "Sync cron is not configured",
      missing: [
        !deployHook ? "VERCEL_DEPLOY_HOOK_URL" : null,
        !projectId ? "GITLAB_PROJECT_ID" : null,
        !token ? "GITLAB_TOKEN" : null,
      ].filter(Boolean),
    });
  }

  try {
    const client = createGitlabClient({ projectId, token, ref });
    let manifestRaw = "";
    try {
      const file = await client.getRaw("rebuild-manifest.json");
      manifestRaw = file.content;
    } catch (error) {
      if (error.status !== 404) throw error;
    }

    const manifest = parseManifest(manifestRaw);
    const force = request.query?.force === "1";

    if (!force && !hasPendingRebuild(manifest)) {
      return response.status(200).json({
        ok: true,
        skipped: true,
        reason: "No pending changes in rebuild-manifest.json",
      });
    }

    const result = await fetch(deployHook, { method: "POST" });
    const text = await result.text();
    if (!result.ok) {
      console.error("Cron deploy hook failed:", result.status, text);
      return response.status(502).json({
        error: "Failed to trigger Vercel rebuild",
        status: result.status,
      });
    }

    let deploy = text;
    try {
      deploy = JSON.parse(text);
    } catch {
      // plain text response
    }

    return response.status(200).json({
      ok: true,
      triggered: true,
      forced: force,
      pendingPosts: manifest.posts.length,
      full: manifest.full,
      deploy,
    });
  } catch (error) {
    console.error("Cron sync failed:", error);
    return response.status(500).json({ error: "Internal server error" });
  }
}
