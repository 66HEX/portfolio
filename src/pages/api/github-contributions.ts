import { methodNotAllowed } from "$lib/http";
import { getSecret } from "astro:env/server";
import { GITHUB_USERNAME, getGitHubContributions } from "$lib/features/github/server/contributions";
import type { APIRoute } from "astro";

export const prerender = false;

export const GET: APIRoute = async () => {
  const githubToken = getSecret("GITHUB_TOKEN");
  const githubContributions = githubToken ? await getGitHubContributions(fetch, githubToken) : null;
  return Response.json(
    { apiConfigured: Boolean(githubToken), githubContributions, githubUsername: GITHUB_USERNAME },
    { headers: { "cache-control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" } },
  );
};

export const HEAD = GET;

export const ALL = methodNotAllowed("GET, HEAD");
