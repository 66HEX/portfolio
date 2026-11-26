import cloudflare from "@astrojs/cloudflare";
import { unified } from "@astrojs/markdown-remark";
import mdx from "@astrojs/mdx";
import svelte from "@astrojs/svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import { portfolio } from "./src/portfolio/config.ts";
import { articleFeed } from "./tooling/markdown/feed.ts";
import { articleCodeBlocks } from "./tooling/markdown/highlight.js";
import { taskListFormatter } from "./tooling/markdown/task-lists.js";

export default defineConfig({
  site: portfolio.url,
  publicDir: "./static",
  output: "server",
  session: false,
  adapter: cloudflare({ prerenderEnvironment: "node", imageService: "passthrough" }),
  integrations: [
    mdx(),
    svelte(),
    {
      name: "portfolio-vite-cache",
      hooks: {
        "astro:config:setup": ({ command, config, updateConfig }) => {
          // A live Worker keeps importing its original prebundle while other commands run.
          if (command === "dev") {
            updateConfig({ vite: { cacheDir: `node_modules/.vite-astro-dev-${config.server.port}` } });
          }
        },
      },
    },
  ],
  markdown: {
    processor: unified({ rehypePlugins: [articleFeed, taskListFormatter, articleCodeBlocks] }),
    syntaxHighlight: false,
  },
  devToolbar: { enabled: false },
  vite: {
    plugins: [tailwindcss()],
    // Bundle Astro's runtime dependencies in the standalone Node prerender entry.
    environments: { prerender: { resolve: { noExternal: ["cookie", "devalue"] } } },
  },
});
