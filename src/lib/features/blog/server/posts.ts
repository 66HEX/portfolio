import { getCollection, render, type CollectionEntry } from "astro:content";

export type BlogPostMeta = CollectionEntry<"posts">["data"] & { slug: string };

function metadata(entry: CollectionEntry<"posts">): BlogPostMeta {
  return { ...entry.data, slug: entry.id };
}

export async function getAllBlogPosts(): Promise<BlogPostMeta[]> {
  const posts = await getCollection("posts", ({ data }) => data.published);
  return posts.map(metadata).sort((a, b) => b.date.localeCompare(a.date));
}

export async function getFeedPosts() {
  const posts = await getCollection("posts", ({ data }) => data.published);
  return Promise.all(
    posts.map(async (entry) => {
      const { remarkPluginFrontmatter } = await render(entry);
      return { ...metadata(entry), feedHtml: remarkPluginFrontmatter.feedHtml as string };
    }),
  );
}
