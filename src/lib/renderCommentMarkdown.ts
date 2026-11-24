import { marked } from "marked";

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "strong",
  "em",
  "u",
  "s",
  "del",
  "code",
  "pre",
  "blockquote",
  "ul",
  "ol",
  "li",
  "a",
  "hr",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
]);

const ALLOWED_ATTRIBUTES = new Set(["href", "title"]);

function sanitize(root: HTMLElement): void {
  const elements = Array.from(root.querySelectorAll("*"));
  for (const element of elements) {
    const tag = element.tagName.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) {
      element.replaceWith(...Array.from(element.childNodes));
      continue;
    }
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase();
      if (!ALLOWED_ATTRIBUTES.has(name)) {
        element.removeAttribute(attribute.name);
        continue;
      }
      if (name === "href" && /^\s*(javascript|data|vbscript):/i.test(attribute.value)) {
        element.removeAttribute(attribute.name);
      }
    }
    if (tag === "a") {
      element.setAttribute("target", "_blank");
      element.setAttribute("rel", "noopener noreferrer");
    }
  }
}

/**
 * Render the markdown body of a comment to sanitized HTML for the comment
 * popover. Comments are user-authored, but sanitising keeps pasted HTML inert.
 */
export function renderCommentMarkdown(markdown: string): string {
  const source = markdown.trim();
  if (!source || typeof document === "undefined") return "";
  const raw = marked.parse(source, {
    async: false,
    gfm: true,
    breaks: true,
  }) as string;
  const parsed = new DOMParser().parseFromString(raw, "text/html");
  sanitize(parsed.body);
  return parsed.body.innerHTML;
}
