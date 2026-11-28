import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { NodeViewWrapper, NodeViewContent } from "@tiptap/react";
import type { ReactNodeViewProps } from "@tiptap/react";
import { SUPPORTED_LANGUAGES } from "./lowlight";
import { MermaidRenderer } from "./MermaidRenderer";
import { ChevronDownIcon, PencilIcon, EyeIcon, WorkflowIcon } from "../icons";
import { CodeCopyButton } from "../ui";
import {
  excalidrawPreviewUri,
  flowPreviewUri,
  parseDrawingJson,
} from "../../lib/drawings";

const DrawingEditor = lazy(() => import("./DrawingEditor"));

const btnClass =
  "code-block-mermaid-btn inline-flex items-center gap-1 text-xs h-6 px-1.5 text-text-muted rounded cursor-pointer transition-colors hover:text-text hover:bg-bg-emphasis";

export function CodeBlockView({
  node,
  updateAttributes,
  editor,
  getPos,
}: ReactNodeViewProps) {
  const language: string = node.attrs.language || "";
  const isMermaid = language === "mermaid";
  const isDrawing = language === "excalidraw" || language === "flow";
  const [drawingOpen, setDrawingOpen] = useState(false);
  const [showSource, setShowSource] = useState(!node.textContent.trim());
  const userToggledRef = useRef(false);
  const codeContent = node.textContent;
  const drawing = useMemo(
    () => (isDrawing ? parseDrawingJson(codeContent) : null),
    [codeContent, isDrawing],
  );
  const isEmptyDrawing = useMemo(() => {
    if (!drawing) return false;
    if (language === "excalidraw") {
      return !Array.isArray(drawing.elements) || drawing.elements.length === 0;
    }
    return !Array.isArray(drawing.nodes) || drawing.nodes.length === 0;
  }, [drawing, language]);
  const previewUri = useMemo(() => {
    if (!drawing || isEmptyDrawing) return null;
    if (language === "excalidraw") {
      return excalidrawPreviewUri(
        typeof drawing.scratchPreview === "string"
          ? drawing.scratchPreview
          : null,
      );
    }
    return flowPreviewUri(drawing);
  }, [drawing, language, isEmptyDrawing]);

  // Writing the scene back replaces this code block atomically; the markdown
  // stays a plain ```excalidraw/```flow fence with readable JSON.
  const saveDrawing = useCallback(
    (json: string) => {
      const pos = getPos();
      if (typeof pos !== "number") return;
      const nodeType = editor.state.schema.nodes.codeBlock;
      if (!nodeType) return;
      const content = json ? editor.state.schema.text(json) : null;
      const next = nodeType.create({ ...node.attrs }, content);
      editor.view.dispatch(
        editor.state.tr.replaceWith(pos, pos + node.nodeSize, next),
      );
      setDrawingOpen(false);
    },
    [editor, getPos, node.attrs, node.nodeSize],
  );

  // A diagram pasted/typed into an empty mermaid block should render without
  // the user having to hit "Preview" (which is only shown when source mode is on).
  useEffect(() => {
    if (isMermaid && codeContent.trim() && !userToggledRef.current) {
      setShowSource(false);
    }
  }, [codeContent, isMermaid]);

  const handleLanguageChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      updateAttributes({ language: e.target.value });
    },
    [updateAttributes],
  );

  const toolbar = (
    <div className="code-block-language-selector" contentEditable={false}>
      <CodeCopyButton text={codeContent} className={btnClass} />
      {isDrawing && (
        <button
          contentEditable={false}
          onClick={() => setDrawingOpen(true)}
          className={btnClass}
          type="button"
        >
          {language === "excalidraw" ? (
            <>
              <PencilIcon className="w-4 h-4 stroke-[1.6]" /> Edit drawing
            </>
          ) : (
            <>
              <WorkflowIcon className="w-4 h-4 stroke-[1.6]" /> Edit diagram
            </>
          )}
        </button>
      )}
      {isMermaid && (
        <button
          contentEditable={false}
          onClick={() => {
            userToggledRef.current = true;
            setShowSource(!showSource);
          }}
          className={btnClass}
          type="button"
        >
          {showSource ? (
            <>
              <EyeIcon className="w-3.5 h-3.5 stroke-[1.7]" />
              Preview
            </>
          ) : (
            <>
              <PencilIcon className="w-4 h-4 stroke-[1.6]" />
              Edit
            </>
          )}
        </button>
      )}
      <div className="relative flex items-center h-6">
        <select
          value={language}
          onChange={handleLanguageChange}
          className="appearance-none bg-transparent text-text-muted text-xs h-6 cursor-pointer outline-none pr-4 pl-1.5 rounded hover:bg-bg-emphasis transition-colors"
        >
          {SUPPORTED_LANGUAGES.map((lang) => (
            <option key={lang.value} value={lang.value}>
              {lang.label}
            </option>
          ))}
        </select>
        <ChevronDownIcon className="w-3.25 h-3.25 stroke-[1.7] absolute right-1.25 top-1/2 -translate-y-1/2 pointer-events-none text-text-muted" />
      </div>
    </div>
  );

  if (isDrawing) {
    return (
      <NodeViewWrapper className="code-block-wrapper drawing-wrapper" as="div">
        {toolbar}
        <div
          contentEditable={false}
          className="drawing-preview my-1 rounded-lg border border-border bg-bg-muted p-3"
        >
          {previewUri ? (
            <img
              src={previewUri}
              alt={
                language === "excalidraw"
                  ? "Excalidraw drawing preview"
                  : "Architecture diagram preview"
              }
              className="mx-auto max-h-[420px] w-auto max-w-full"
            />
          ) : (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <p className="text-sm text-text-muted">
                {!drawing
                  ? "This fence is not valid drawing JSON yet."
                  : isEmptyDrawing
                    ? language === "excalidraw"
                      ? "Empty drawing — open the canvas to start sketching."
                      : "Empty diagram — open the editor to add nodes."
                    : "Open the editor once to generate a preview thumbnail."}
              </p>
              <button
                type="button"
                onClick={() => setDrawingOpen(true)}
                className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-text-inverse hover:bg-accent/90"
              >
                {language === "excalidraw" ? "Open drawing" : "Open diagram"}
              </button>
            </div>
          )}
        </div>
        {/* Hidden but present for TipTap content tracking */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            overflow: "hidden",
            height: 0,
            opacity: 0,
          }}
        >
          <pre>
            {/* @ts-expect-error - "code" is a valid intrinsic element for NodeViewContent */}
            <NodeViewContent as="code" />
          </pre>
        </div>
        {drawingOpen && (
          <Suspense fallback={null}>
            <DrawingEditor
              kind={language}
              initialJson={codeContent}
              onSave={saveDrawing}
              onClose={() => setDrawingOpen(false)}
            />
          </Suspense>
        )}
      </NodeViewWrapper>
    );
  }

  if (isMermaid && !showSource) {
    return (
      <NodeViewWrapper className="code-block-wrapper mermaid-wrapper" as="div">
        {toolbar}
        <div
          contentEditable={false}
          className="mermaid-preview rounded-lg bg-bg-muted p-4 my-1"
        >
          <MermaidRenderer code={codeContent} />
        </div>
        {/* Hidden but present for TipTap content tracking */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            overflow: "hidden",
            height: 0,
            opacity: 0,
          }}
        >
          <pre>
            {/* @ts-expect-error - "code" is a valid intrinsic element for NodeViewContent */}
            <NodeViewContent as="code" />
          </pre>
        </div>
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper className="code-block-wrapper" as="div">
      {toolbar}
      <pre>
        {/* @ts-expect-error - "code" is a valid intrinsic element for NodeViewContent */}
        <NodeViewContent as="code" />
      </pre>
    </NodeViewWrapper>
  );
}
