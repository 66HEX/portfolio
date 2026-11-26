import { methodNotAllowed } from "$lib/http";
import { getFeedPosts } from "$lib/features/blog/server/posts";
import { portfolio } from "$portfolio/config";
import { externalPosts, publicationSources } from "$portfolio/publications";
import { buildRssFeed, createRssResponse } from "$lib/features/writing/server/rss";
import type { APIRoute } from "astro";

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const posts = await getFeedPosts();
  const xml = buildRssFeed(
    {
      title: `${portfolio.name} — Writing`,
      description: `Articles by ${portfolio.name} on software development, design and personal projects.`,
      url: new URL("/", portfolio.url).href,
      feedUrl: new URL("/rss.xml", portfolio.url).href,
      language: portfolio.language,
      author: portfolio.name,
    },
    [
      ...posts.map((post) => ({
        title: post.title,
        description: post.description,
        date: post.date,
        href: new URL(`/blog/${post.slug}`, portfolio.url).href,
        published: post.published,
        categories: post.tags,
        html: post.feedHtml,
      })),
      ...externalPosts.map((post) => ({
        title: post.title,
        description: `Published on ${publicationSources[post.source]}. ${post.description}`,
        date: post.date,
        href: post.href,
        published: post.published,
      })),
    ],
  );

  return createRssResponse(request, xml);
};

export const HEAD = GET;

export const ALL = methodNotAllowed("GET, HEAD");
