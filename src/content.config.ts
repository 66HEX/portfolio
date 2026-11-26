import { resolve } from "node:path";
import { readPosts } from "../scripts/content";
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { postMetadataSchema, postSlugSchema } from "./lib/features/blog/schema";

const postDirectory = "./src/portfolio/posts";
// Astro discovers client islands while compiling MDX. Exclude drafts before that step.
const pattern = import.meta.env.PROD
  ? (await readPosts(resolve(postDirectory))).filter((post) => post.published).map((post) => `${post.slug}.mdx`)
  : "**/*.mdx";

export const collections = {
  posts: defineCollection({
    loader: glob({
      base: postDirectory,
      pattern,
      retainBody: false,
      generateId: ({ entry }) => postSlugSchema.parse(entry.replace(/\.mdx$/, "")),
    }),
    schema: postMetadataSchema,
  }),
};
