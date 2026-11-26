import { bundledLanguages, bundledLanguagesAlias, createHighlighter } from "shiki";
import { visit } from "unist-util-visit";

/** @type {import('shiki').ShikiTransformer} */
const lineNumbers = {
  name: "line-numbers",
  code(node) {
    node.properties.style = `--line-number-width: ${String(this.lines.length).length}ch`;
  },
  line(node, line) {
    node.children.unshift({
      type: "element",
      tagName: "span",
      properties: { className: ["line-number"], "data-line": line, "aria-hidden": "true" },
      children: [],
    });
  },
};

let highlighter;

/** @param {string} code @param {string} [language] */
export async function highlightCode(code, language = "text") {
  highlighter ??= createHighlighter({ themes: ["github-light", "github-dark"], langs: [] });
  const engine = await highlighter;
  let lang = language;
  if (!["text", "plaintext", "ansi"].includes(lang)) {
    if (Object.hasOwn(bundledLanguages, lang) || Object.hasOwn(bundledLanguagesAlias, lang)) {
      await engine.loadLanguage(/** @type {import("shiki").BundledLanguage} */ (lang));
    } else {
      console.warn(`[markdown] Unknown code language "${lang}"; rendering as plain text.`);
      lang = "text";
    }
  }
  return engine.codeToHtml(code, {
    lang,
    themes: { light: "github-light", dark: "github-dark" },
    defaultColor: false,
    tabindex: false,
    transformers: [lineNumbers],
  });
}

/** Prepare MDX props at build time so the browser receives no syntax highlighter. */
export const articleCodeBlocks = () => async (/** @type {import('hast').Root} */ tree) => {
  /** @type {Promise<void>[]} */
  const blocks = [];
  visit(tree, "element", (node) => {
    if (/^h[1-6]$/.test(node.tagName)) node.properties.as = node.tagName;
    if (node.tagName !== "pre") return;
    const code = node.children[0];
    if (code?.type !== "element" || code.tagName !== "code" || code.children[0]?.type !== "text") return;
    const raw = code.children[0].value.replace(/\n$/, "");
    const language = code.properties.className?.find((name) => name.startsWith("language-"))?.slice(9) || "text";
    blocks.push(
      highlightCode(raw, language).then((html) => {
        node.properties = { raw, html, language };
        node.children = [];
      }),
    );
  });
  await Promise.all(blocks);
};
