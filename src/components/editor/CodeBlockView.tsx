import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { NodeViewWrapper, NodeViewContent } from "@tiptap/react";
import type { ReactNodeViewProps } from "@tiptap/react";
import { SUPPORTED_LANGUAGES } from "./lowlight";
import { MermaidRenderer } from "./MermaidRenderer";
import { ChevronDownIcon, PencilIcon, EyeIcon, TrashIcon } from "../icons";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  CodeCopyButton,
} from "../ui";
import type { DrawingLanguage } from "../../lib/drawings";

const CanvasSurface = lazy(() =>
  import("./CanvasSurface").then((module) => ({
    default: module.CanvasSurface,
  })),
);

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
  const [showSource, setShowSource] = useState(!node.textContent.trim());
  const userToggledRef = useRef(false);
  const drawingHostRef = useRef<HTMLDivElement>(null);
  const [canvasMounted, setCanvasMounted] = useState(false);
  const codeContent = node.textContent;
  const saveTimerRef = useRef<number | null>(null);
  const deletedRef = useRef(false);
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);

  /** Debounced write-back of the live scene into this code block. */
  const handleCanvasChange = useCallback(
    (json: string) => {
      if (deletedRef.current) return;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        const pos = getPos();
        if (typeof pos !== "number") return;
        const nodeType = editor.state.schema.nodes.codeBlock;
        if (!nodeType) return;
        const current = editor.state.doc.nodeAt(pos);
        if (!current || current.textContent === json) return;
        const content = json ? editor.state.schema.text(json) : null;
        const next = nodeType.create({ ...current.attrs }, content);
        editor.view.dispatch(
          editor.state.tr.replaceWith(pos, pos + current.nodeSize, next),
        );
      }, 500);
    },
    [editor, getPos],
  );

  useEffect(
    () => () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    },
    [],
  );

  const removeCanvasBlock = useCallback(() => {
    deletedRef.current = true;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const pos = getPos();
    if (typeof pos !== "number") return;
    const current = editor.state.doc.nodeAt(pos);
    if (!current) return;
    editor.view.dispatch(
      editor.state.tr.delete(pos, pos + current.nodeSize),
    );
    editor.chain().focus().run();
  }, [editor, getPos]);

  // Inline canvases are heavy; mount only when they approach the viewport.
  useEffect(() => {
    if (!isDrawing || canvasMounted) return;
    const host = drawingHostRef.current;
    if (!host) return;
    if (typeof IntersectionObserver === "undefined") {
      setCanvasMounted(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setCanvasMounted(true);
          observer.disconnect();
        }
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(host);
    return () => observer.disconnect();
  }, [isDrawing, canvasMounted]);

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
          aria-label="Code block language"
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
      <NodeViewWrapper
        className="code-block-wrapper drawing-wrapper"
        as="div"
        contentEditable={false}
      >
        <div
          ref={drawingHostRef}
          className="drawing-live group relative my-1 overflow-hidden rounded-lg border border-border bg-bg"
          style={{ height: language === "excalidraw" ? 420 : 360 }}
        >
          <div className="pointer-events-none absolute right-1.5 top-1.5 z-20">
            <button
              type="button"
              aria-label={
                language === "excalidraw"
                  ? "Remove drawing"
                  : "Remove diagram"
              }
              title={
                language === "excalidraw"
                  ? "Remove drawing from note"
                  : "Remove diagram from note"
              }
              onClick={() => setRemoveDialogOpen(true)}
              className="pointer-events-auto flex h-7 items-center gap-1 rounded-md border border-border bg-bg-secondary/95 px-2 text-2xs font-medium text-text-muted shadow-sm backdrop-blur transition-colors hover:border-danger/40 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <TrashIcon className="h-3.5 w-3.5 stroke-[1.7]" />
              Remove
            </button>
          </div>
          {canvasMounted ? (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-xs text-text-muted">
                  Loading canvas…
                </div>
              }
            >
              <CanvasSurface
                kind={language as DrawingLanguage}
                initialJson={codeContent}
                onChange={handleCanvasChange}
                className="h-full"
              />
            </Suspense>
          ) : (
            <div className="scratch-canvas-placeholder h-full w-full" aria-hidden />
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
        <AlertDialog open={removeDialogOpen} onOpenChange={setRemoveDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Remove {language === "excalidraw" ? "drawing" : "diagram"}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                The whole {language === "excalidraw" ? "drawing" : "diagram"}{" "}
                block will be deleted from this note. You can still undo with
                the editor’s undo shortcut.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-red-600 text-white hover:bg-red-700"
                onClick={removeCanvasBlock}
              >
                Remove
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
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
