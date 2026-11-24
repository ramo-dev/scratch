/**
 * Detection for bare Mermaid diagrams pasted as plain text (no ``` fences).
 *
 * Mermaid diagrams live in standard fenced code blocks (` ```mermaid `), but
 * people usually copy just the diagram body from docs/tickets. Recognising the
 * diagram-type keyword lets the editor wrap it in a mermaid block instead of
 * inserting it as plain paragraphs.
 */
const DIAGRAM_START =
  /^(?:flowchart|graph|sequenceDiagram|classDiagram(?:-v2)?|stateDiagram(?:-v2)?|erDiagram|journey|gantt|pie|quadrantChart|requirementDiagram|gitGraph|mindmap|timeline|block-beta|packets|architecture-beta|sankey-beta|xychart-beta|C[24](?:Context|Container|Component|Dynamic|Deployment))\b/;

export function isMermaidDiagram(text: string): boolean {
  const firstLine =
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? "";
  if (!firstLine || firstLine.startsWith("```") || firstLine.startsWith("~~~")) {
    return false;
  }
  return DIAGRAM_START.test(firstLine);
}
