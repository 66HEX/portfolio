import { visit } from "unist-util-visit";

export const taskListFormatter = () => (/** @type {import("hast").Root} */ tree) => {
  visit(tree, "element", (node) => {
    if (node.tagName !== "li" || !node.properties.className?.includes("task-list-item")) return;

    const firstContent = node.children.find((child) => child.type === "element");
    const container = firstContent?.tagName === "p" ? firstContent : node;
    const index = container.children.findIndex(
      (child) => child.type === "element" && child.tagName === "input" && child.properties.type === "checkbox",
    );
    const checkbox = container.children[index];
    if (checkbox?.type !== "element") return;
    container.children.splice(index, 1);
    node.properties["data-task-checked"] = String(Boolean(checkbox.properties.checked));
    const followingText = container.children[index];
    if (followingText?.type === "text") followingText.value = followingText.value.replace(/^ /, "");
  });
};
