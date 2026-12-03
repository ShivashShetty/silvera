import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import CodeMirror from "@uiw/react-codemirror";
import { sql } from "@codemirror/lang-sql";
import { oneDark } from "@codemirror/theme-one-dark";
import { Document as PdfDocument, Page as PdfPage, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import {
  createInitialAdmin,
  changePassword,
  getAuthSetupStatus,
  getCurrentUser,
  getSilveraStatus,
  login as loginUser,
  logout as logoutUser,
  setCsrfToken,
  uploadDocument,
  askSilvera,
  getDocuments,
  deleteDocument,
  getDocumentPage,
  getDocumentDownloadUrl,
  getOriginalDocumentUrl,
  getConversations,
  getConversation,
  deleteConversation,
  type ConversationSummary,
  type ConversationMessage,
  type DocumentUploadResult,
  type AskResponse,
  type AskSource,
  type StructuredQueryResult,
  type StoredDocument,
  type AuthUser,
} from "./services/api";
import SecurityWorkspace from "./SecurityWorkspace";
import DataWorkspace from "./DataWorkspace";
import "./App.css";

// Use the PDF.js worker bundled with the installed react-pdf dependency.
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

type Page = "intelligence" | "documents" | "security" | "data";
function getDocumentSectionLabel(filename: string): string {
  const extension = filename.split(".").pop()?.toLowerCase();
  if (extension === "pptm" || extension === "pptx") return "Slide";
  if (extension === "xlsm" || extension === "xlsx") return "Sheet";
  return "Section";
}

function normalizeMarkdown(text: string) {
  // Ollama sometimes escapes Markdown punctuation even when it intends
  // to return Markdown. Normalize only common formatting characters.
  return text.replace(/\\([|*`_])/g, "$1");
}

function renderHighlightedText(text: string, passage: string): ReactNode {
  const normalizeWithPositions = (value: string) => {
    let normalized = "";
    const positions: number[] = [];
    let previousWasWhitespace = false;

    for (let index = 0; index < value.length; index += 1) {
      const character = value[index];
      if (/\s/.test(character)) {
        if (!previousWasWhitespace) {
          normalized += " ";
          positions.push(index);
        }
        previousWasWhitespace = true;
      } else {
        normalized += character.toLocaleLowerCase();
        positions.push(index);
        previousWasWhitespace = false;
      }
    }

    while (normalized.startsWith(" ")) {
      normalized = normalized.slice(1);
      positions.shift();
    }
    while (normalized.endsWith(" ")) {
      normalized = normalized.slice(0, -1);
      positions.pop();
    }
    return { normalized, positions };
  };

  const source = normalizeWithPositions(text);
  const target = normalizeWithPositions(passage.trim());
  if (!target.normalized) return text;

  let start = source.normalized.indexOf(target.normalized);
  let matchLength = target.normalized.length;
  if (start < 0) {
    const passageWords = target.normalized.split(" ").filter(Boolean);
    for (let size = Math.min(18, passageWords.length); size >= 7 && start < 0; size -= 1) {
      for (let offset = 0; offset <= passageWords.length - size; offset += 1) {
        const candidate = passageWords.slice(offset, offset + size).join(" ");
        const candidateStart = source.normalized.indexOf(candidate);
        if (candidateStart >= 0) {
          start = candidateStart;
          matchLength = candidate.length;
          break;
        }
      }
    }
  }
  if (start < 0) return text;

  const originalStart = source.positions[start];
  const originalEnd = source.positions[start + matchLength - 1] + 1;
  return (
    <>
      {text.slice(0, originalStart)}
      <mark
        style={{
          background: "rgba(105, 190, 169, 0.28)",
          color: "#d9fff3",
          border: "1px solid rgba(105, 190, 169, 0.55)",
          borderRadius: "4px",
          padding: "1px 2px",
        }}
      >
        {text.slice(originalStart, originalEnd)}
      </mark>
      {text.slice(originalEnd)}
    </>
  );
}

function renderInlineMarkdown(
  text: string,
  keyPrefix: string,
  sources: AskSource[] = [],
  onEvidenceClick?: (source: AskSource) => void
): ReactNode {
  const normalized = normalizeMarkdown(text);
  const pattern = /(\[Evidence\s+\d+\]|\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*]+\*|_[^_]+_)/gi;
  const parts = normalized.split(pattern);

  return parts.map((part, index) => {
    if (!part) return null;
    const key = `${keyPrefix}-${index}`;

    const evidenceMatch = part.match(/^\[Evidence\s+(\d+)\]$/i);
    if (evidenceMatch) {
      const source = sources[Number(evidenceMatch[1]) - 1];
      return (
        <button
          key={key}
          type="button"
          onClick={() => source && onEvidenceClick?.(source)}
          disabled={!source || !onEvidenceClick}
          title={source ? `Open ${source.filename}` : "Source details unavailable"}
          aria-label={source ? `Open source ${source.filename}` : part}
          style={{
            display: "inline-flex",
            alignItems: "center",
            verticalAlign: "baseline",
            margin: "0 2px",
            padding: "2px 7px",
            borderRadius: "6px",
            border: "1px solid rgba(105, 190, 169, 0.28)",
            background: "rgba(105, 190, 169, 0.10)",
            color: "#9bd6c5",
            fontSize: "0.78em",
            fontWeight: 650,
            lineHeight: 1.5,
            cursor: source && onEvidenceClick ? "pointer" : "default",
          }}
        >
          {`Evidence ${evidenceMatch[1]}`}
          <span aria-hidden="true" style={{ marginLeft: "4px", fontSize: "0.9em" }}>↗</span>
        </button>
      );
    }

    if (
      (part.startsWith("**") && part.endsWith("**")) ||
      (part.startsWith("__") && part.endsWith("__"))
    ) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={key}>{part.slice(1, -1)}</code>;
    }
    if (
      (part.startsWith("*") && part.endsWith("*")) ||
      (part.startsWith("_") && part.endsWith("_"))
    ) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }
    return <Fragment key={key}>{part}</Fragment>;
  });
}

function splitMarkdownTableRow(line: string): string[] {
  const normalized = normalizeMarkdown(line.trim());
  const withoutOuterPipes = normalized.replace(/^\|/, "").replace(/\|$/, "");
  return withoutOuterPipes.split("|").map((cell) => cell.trim());
}

function isMarkdownTableDivider(line: string): boolean {
  const cells = splitMarkdownTableRow(line);
  return (
    cells.length > 0 &&
    cells.every((cell) => /^:?-{3,}:?$/.test(cell.replace(/\s/g, "")))
  );
}

function renderAnswerContent(
  text: string,
  sources: AskSource[] = [],
  onEvidenceClick?: (source: AskSource) => void
) {
  const lines = normalizeMarkdown(text).replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const trimmed = lines[index].trim();

    if (!trimmed) {
      index += 1;
      continue;
    }

    // Render evidence references as compact citation cards instead of plain bullets.
    if (/^(?:#{1,3}\s*)?(?:references|sources)\s*:?$/i.test(trimmed)) {
      index += 1;
      const references: string[] = [];
      while (index < lines.length) {
        const referenceLine = lines[index].trim();
        if (!referenceLine) {
          if (references.length > 0) {
            index += 1;
            break;
          }
          index += 1;
          continue;
        }
        const bullet = referenceLine.match(/^(?:[-*•]|\d+[.)])\s+(.+)$/);
        if (bullet) {
          references.push(bullet[1]);
          index += 1;
          continue;
        }
        // Some model responses wrap a citation onto a second line.
        if (references.length > 0 && !/^(?:#{1,3}\s|\|)/.test(referenceLine)) {
          references[references.length - 1] += ` ${referenceLine}`;
          index += 1;
          continue;
        }
        break;
      }

      blocks.push(
        <section
          className="answer-reference-list"
          key={`references-${index}`}
          style={{
            display: "grid",
            gap: "9px",
            margin: "12px 0 16px",
          }}
        >
          {references.map((reference, referenceIndex) => {
            const match = reference.match(/^\\[?Evidence\\s+(\\d+)\\]?\\s*(?:\\(PDF page\\s+\\d+\\))?\\s*:?\\s*(.*)$/i);
            const evidenceNumber = match?.[1] ?? String(referenceIndex + 1);
            const sourceIndex = Math.max(0, Number(evidenceNumber) - 1);
            const source = sources[sourceIndex] as
              | (AskSource & { page_number?: number | null })
              | undefined;
            // The page and filename come from backend source metadata, never model prose.
            const metadataFilename = source?.filename?.trim();
            const modelDescription = (match?.[2] || reference)
              .replace(/\\s*\\(PDF page\\s+\\d+\\)/gi, "")
              .trim();
            const description = metadataFilename || modelDescription || "Source document";
            const pageNumber = source?.page_number;
            return (
              <button
                type="button"
                className="answer-reference-card"
                key={`reference-${referenceIndex}`}
                onClick={() => source && onEvidenceClick?.(source)}
                disabled={!source || !onEvidenceClick}
                title={source ? `Open ${source.filename}` : "Source details unavailable"}
                style={{
                  width: "100%",
                  textAlign: "left",
                  color: "inherit",
                  cursor: source && onEvidenceClick ? "pointer" : "default",
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  padding: "11px 13px",
                  border: "1px solid rgba(126, 159, 166, 0.19)",
                  borderRadius: "10px",
                  background: "linear-gradient(110deg, rgba(19, 39, 43, 0.72), rgba(15, 22, 31, 0.92))",
                  boxShadow: "inset 3px 0 0 rgba(105, 190, 169, 0.72)",
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    display: "grid",
                    placeItems: "center",
                    flex: "0 0 34px",
                    width: "34px",
                    height: "34px",
                    borderRadius: "9px",
                    color: "#9bd6c5",
                    background: "rgba(105, 190, 169, 0.12)",
                    border: "1px solid rgba(105, 190, 169, 0.2)",
                    fontSize: "15px",
                  }}
                >
                  ▤
                </span>
                <span style={{ display: "grid", gap: "3px", minWidth: 0, flex: 1 }}>
                  <span style={{ color: "#dce6e9", fontSize: "0.88em", lineHeight: 1.45, overflowWrap: "anywhere" }}>
                    {metadataFilename || renderInlineMarkdown(description, `reference-description-${referenceIndex}`, sources, onEvidenceClick)}
                  </span>
                  <span style={{ color: "#82969e", fontSize: "0.72em", letterSpacing: "0.035em" }}>
                    EVIDENCE {evidenceNumber}
                  </span>
                </span>
                {pageNumber != null && (
                  <span
                    style={{
                      flex: "0 0 auto",
                      padding: "5px 8px",
                      borderRadius: "6px",
                      color: "#a9cfc6",
                      background: "rgba(105, 190, 169, 0.09)",
                      border: "1px solid rgba(105, 190, 169, 0.16)",
                      fontSize: "0.72em",
                      whiteSpace: "nowrap",
                    }}
                  >
                    PAGE {pageNumber}
                  </span>
                )}
              </button>
            );
          })}
        </section>
      );
      continue;
    }

    // Markdown table: a header row followed by a separator row.
    if (
      trimmed.includes("|") &&
      index + 1 < lines.length &&
      isMarkdownTableDivider(lines[index + 1])
    ) {
      const headers = splitMarkdownTableRow(lines[index]);
      index += 2;
      const rows: string[][] = [];

      while (index < lines.length && lines[index].trim().includes("|")) {
        const row = splitMarkdownTableRow(lines[index]);
        if (row.length > 0) rows.push(row);
        index += 1;
      }

      blocks.push(
        <div
          className="answer-table-wrap"
          key={`table-${index}`}
          style={{
            width: "100%",
            overflowX: "auto",
            margin: "16px 0",
            border: "1px solid rgba(133, 153, 176, 0.18)",
            borderRadius: "11px",
            background: "#0d131b",
            boxShadow: "0 8px 24px rgba(0, 0, 0, 0.14)",
          }}
        >
          <table
            className="answer-table"
            style={{
              width: "100%",
              minWidth: "520px",
              borderCollapse: "separate",
              borderSpacing: 0,
              fontSize: "0.9em",
              lineHeight: 1.55,
              textAlign: "left",
              color: "#d4dce6",
            }}
          >
            <thead>
              <tr>
                {headers.map((header, headerIndex) => (
                  <th
                    key={`head-${headerIndex}`}
                    style={{
                      padding: "12px 14px",
                      borderBottom: "1px solid rgba(133, 153, 176, 0.22)",
                      borderRight: headerIndex < headers.length - 1
                        ? "1px solid rgba(133, 153, 176, 0.14)"
                        : "none",
                      fontWeight: 650,
                      fontSize: "0.82em",
                      letterSpacing: "0.025em",
                      color: "#9eafc2",
                      background: "#18232f",
                      whiteSpace: "normal",
                    }}
                  >
                    {renderInlineMarkdown(header, `table-head-${index}-${headerIndex}`, sources, onEvidenceClick)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={`row-${rowIndex}`}>
                  {headers.map((_, cellIndex) => (
                    <td
                      key={`cell-${rowIndex}-${cellIndex}`}
                      style={{
                        padding: "12px 14px",
                        borderBottom: rowIndex < rows.length - 1
                          ? "1px solid rgba(133, 153, 176, 0.13)"
                          : "none",
                        borderRight: cellIndex < headers.length - 1
                          ? "1px solid rgba(133, 153, 176, 0.11)"
                          : "none",
                        verticalAlign: "top",
                        background: rowIndex % 2 === 0 ? "#101821" : "#0d151e",
                        color: cellIndex === 0 ? "#dce7ef" : "#c3ceda",
                        fontWeight: cellIndex === 0 ? 600 : 400,
                      }}
                    >
                      {renderInlineMarkdown(
                        row[cellIndex] ?? "",
                        `table-cell-${index}-${rowIndex}-${cellIndex}`
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Headings.
    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const content = renderInlineMarkdown(heading[2], `heading-${index}`, sources, onEvidenceClick);
      blocks.push(
        level === 1 ? <h3 key={index}>{content}</h3> :
        level === 2 ? <h4 key={index}>{content}</h4> :
        <h5 key={index}>{content}</h5>
      );
      index += 1;
      continue;
    }

    // Consecutive bullet or numbered-list items.
    const listMatch = trimmed.match(/^(?:[-*•]|\d+[.)])\s+(.+)$/);
    if (listMatch) {
      const items: { marker: string; content: string }[] = [];
      while (index < lines.length) {
        const match = lines[index].trim().match(/^(?:([-*•])|(\d+[.)]))\s+(.+)$/);
        if (!match) break;
        items.push({
          marker: match[2] ?? "•",
          content: match[3],
        });
        index += 1;
      }

      const ordered = /^\d/.test(items[0]?.marker ?? "");
      const ListTag = ordered ? "ol" : "ul";
      blocks.push(
        <ListTag className="answer-markdown-list" key={`list-${index}`}>
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>
              {renderInlineMarkdown(item.content, `list-${index}-${itemIndex}`, sources, onEvidenceClick)}
            </li>
          ))}
        </ListTag>
      );
      continue;
    }

    // Join wrapped plain-text lines into a single paragraph.
    const paragraphLines = [trimmed];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,3})\s+/.test(lines[index].trim()) &&
      !/^(?:[-*•]|\d+[.)])\s+/.test(lines[index].trim()) &&
      !(
        lines[index].trim().includes("|") &&
        index + 1 < lines.length &&
        isMarkdownTableDivider(lines[index + 1])
      )
    ) {
      paragraphLines.push(lines[index].trim());
      index += 1;
    }

    blocks.push(
      <p key={`paragraph-${index}`}>
        {renderInlineMarkdown(paragraphLines.join(" "), `paragraph-${index}`, sources, onEvidenceClick)}
      </p>
    );
  }

  return blocks;
}

/* --------------------------------------------------
   Animated answer
   The completion callback stops the three dots.
\-------------------------------------------------- */
function AnimatedAnswer({
  content,
  sources,
  onEvidenceClick,
  animate,
  onTypingComplete,
}: {
  content: string;
  sources: AskSource[];
  onEvidenceClick: (source: AskSource) => void;
  animate: boolean;
  onTypingComplete: () => void;
}) {
  const [visibleLength, setVisibleLength] = useState(
    animate ? 0 : content.length
  );
  useEffect(() => {
    let resetFrame = 0;
    if (!animate) {
      resetFrame = requestAnimationFrame(() => setVisibleLength(content.length));
      return () => cancelAnimationFrame(resetFrame);
    }
    let currentLength = 0;
    let lastTime = 0;
    let frameId = 0;
    let cancelled = false;
    resetFrame = requestAnimationFrame(() => setVisibleLength(0));
    if (content.length === 0) {
      onTypingComplete();
      return;
    }
    const revealText = (time: number) => {
      if (cancelled) return;
      if (time - lastTime >= 18) {
        currentLength = Math.min(
          currentLength + Math.max(1, Math.ceil(content.length / 250)),
          content.length
        );
        setVisibleLength(currentLength);
        lastTime = time;
        if (currentLength >= content.length) {
          onTypingComplete();
          return;
        }
      }
      frameId = requestAnimationFrame(revealText);
    };
    frameId = requestAnimationFrame(revealText);
    return () => {
      cancelled = true;
      cancelAnimationFrame(resetFrame);
      cancelAnimationFrame(frameId);
    };
  }, [content, animate, onTypingComplete]);
  const visibleText = content.slice(0, visibleLength);
  return (
    <div className={`answer-content ${animate ? "answer-animated" : ""}`}>
      {renderAnswerContent(visibleText, sources, onEvidenceClick)}
    </div>
  );
}
function App() {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [setupRequired, setSetupRequired] = useState(false);
  const [authName, setAuthName] = useState("");
  const [authUsername, setAuthUsername] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [conversationMessages, setConversationMessages] =
    useState<ConversationMessage[]>([]);
  const [backendStatus, setBackendStatus] = useState("checking");
  const [maxUploadMb, setMaxUploadMb] = useState(100);
  const [activePage, setActivePage] = useState<Page>("intelligence");
  const [dataMode, setDataMode] = useState(false);
  const [conversations, setConversations] =
    useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] =
    useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [openingConversationId, setOpeningConversationId] =
    useState<string | null>(null);
  const [deletingConversationId, setDeletingConversationId] =
    useState<string | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadResults, setUploadResults] = useState<DocumentUploadResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchResult, setSearchResult] =
    useState<AskResponse | null>(null);
  const [structuredQueryResult, setStructuredQueryResult] =
    useState<StructuredQueryResult | null>(null);
  const [sqlDraft, setSqlDraft] = useState("");
  const [structuredQuestion, setStructuredQuestion] = useState("");
  const [typingMessageId, setTypingMessageId] =
    useState<string | null>(null);
  const [selectedSource, setSelectedSource] =
    useState<AskSource | null>(null);
  const [sourcePageCount, setSourcePageCount] = useState<number | null>(null);
  const [sourcePageText, setSourcePageText] = useState("");
  const [sourcePageError, setSourcePageError] = useState("");
  const [sourcePageLoading, setSourcePageLoading] = useState(false);
  const [pdfPageCount, setPdfPageCount] = useState<number | null>(null);
  const [pdfLoading, setPdfLoading] = useState(true);
  const [pdfError, setPdfError] = useState("");
  const pdfViewerRef = useRef<HTMLDivElement>(null);
  const sourceHighlightRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const [documents, setDocuments] = useState<StoredDocument[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [documentsError, setDocumentsError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const hasProcessingDocuments = documents.some(
    (document) => document.index_status === "processing"
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const conversationPanelRef = useRef<HTMLDivElement>(null);
  const pendingPromptRef = useRef<string | null>(null);
  const isPdfSource = selectedSource?.filename.toLocaleLowerCase().endsWith(".pdf") ?? false;
  // Stable callback: the animation effect won't restart on each render.
  const handleTypingComplete = useCallback(() => {
    setTypingMessageId(null);
  }, []);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const silveraStatus = await getSilveraStatus();
        if (active) {
          setBackendStatus("online");
          setMaxUploadMb(silveraStatus.max_upload_mb);
        }
        const status = await getAuthSetupStatus();
        if (!active) return;
        setSetupRequired(status.setup_required);
        if (!status.setup_required) {
          try {
            const state = await getCurrentUser();
            if (active) setAuthUser(state.user);
          } catch {
            if (active) setAuthUser(null);
          }
        }
      } catch {
        if (active) {
          setBackendStatus("offline");
          setAuthError("Could not connect to Silvera. Start the backend and refresh this page.");
        }
      } finally {
        if (active) setAuthReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (authUser) void loadConversationHistory();
  }, [authUser]);
  useEffect(() => {
    if (activePage !== "documents" || !authUser || !hasProcessingDocuments) {
      return;
    }

    let active = true;
    let timeout: number;
    async function refreshIndexingStatus() {
      try {
        const latestDocuments = await getDocuments();
        if (active) setDocuments(latestDocuments);
      } catch (error) {
        if (active) {
          setDocumentsError(
            error instanceof Error ? error.message : "Could not refresh document status."
          );
        }
      } finally {
        if (active && hasProcessingDocuments) {
          timeout = window.setTimeout(() => {
            void refreshIndexingStatus();
          }, 1500);
        }
      }
    }

    timeout = window.setTimeout(() => {
      void refreshIndexingStatus();
    }, 750);
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [activePage, authUser, hasProcessingDocuments]);
  useEffect(() => {
    const handleUnauthorized = () => {
      setCsrfToken("");
      setAuthUser(null);
      setConversations([]);
      setConversationMessages([]);
      setSelectedSource(null);
      setActiveConversationId(null);
    };
    window.addEventListener("silvera:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("silvera:unauthorized", handleUnauthorized);
  }, []);
  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSelectedSource(null);
        setUserMenuOpen(false);
      }
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, []);
  useEffect(() => {
    function handleOutsideClick(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !userMenuRef.current?.contains(event.target)
      ) {
        setUserMenuOpen(false);
      }
    }
    document.addEventListener("pointerdown", handleOutsideClick);
    return () => document.removeEventListener("pointerdown", handleOutsideClick);
  }, []);
  useEffect(() => {
    if (!selectedSource) {
      const frame = requestAnimationFrame(() => setSourcePageCount(null));
      return () => cancelAnimationFrame(frame);
    }
    let cancelled = false;
    getDocuments()
      .then((items) => {
        if (cancelled) return;
        const document = items.find(
          (item) => item.document_id === selectedSource.document_id
        );
        setSourcePageCount(
          typeof document?.pages === "number" ? document.pages : null
        );
      })
      .catch(() => {
        if (!cancelled) setSourcePageCount(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSource]);
  useEffect(() => {
    const isPdf = selectedSource?.filename.toLocaleLowerCase().endsWith(".pdf") ?? false;
    let resetFrame = requestAnimationFrame(() => {
      setPdfLoading(Boolean(isPdf));
      setPdfError("");
      setPdfPageCount(null);
      setSourcePageText("");
      setSourcePageError("");
      setSourcePageLoading(false);
    });
    if (!selectedSource || isPdf) return () => cancelAnimationFrame(resetFrame);
    let cancelled = false;
    const pageNumber =
      (selectedSource as AskSource & { page_number?: number | null }).page_number ?? 1;
    resetFrame = requestAnimationFrame(() => setSourcePageLoading(true));
    getDocumentPage(selectedSource.document_id, pageNumber)
      .then((page) => {
        if (cancelled) return;
        setSourcePageText(page.text);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setSourcePageError(
          error instanceof Error ? error.message : "Could not load extracted document content."
        );
      })
      .finally(() => {
        if (!cancelled) setSourcePageLoading(false);
      });
    return () => {
      cancelled = true;
      cancelAnimationFrame(resetFrame);
    };
  }, [
    selectedSource,
  ]);

  // Draw highlight rectangles from the real PDF text geometry. CSS Custom
  // Highlight can misalign across PDF.js transformed spans, so use Range rects.
  useEffect(() => {
    const viewer = pdfViewerRef.current;
    if (
      !viewer ||
      !selectedSource?.passage ||
      !selectedSource.filename.toLowerCase().endsWith(".pdf") ||
      pdfLoading
    ) return;

    const overlayElements: HTMLDivElement[] = [];
    const timer = window.setTimeout(() => {
      const pageElement = viewer.querySelector<HTMLElement>(".react-pdf__Page");
      const textLayer = viewer.querySelector<HTMLElement>(".react-pdf__Page__textContent");
      if (!pageElement || !textLayer) return;

      const walker = document.createTreeWalker(textLayer, NodeFilter.SHOW_TEXT);
      const positions: Array<{ node: Text; offset: number }> = [];
      let normalizedPage = "";
      let previousWasWhitespace = true;
      let current: Node | null;

      while ((current = walker.nextNode())) {
        const node = current as Text;
        for (let offset = 0; offset < node.data.length; offset += 1) {
          const character = node.data[offset];
          if (/\s/.test(character)) {
            if (!previousWasWhitespace) {
              normalizedPage += " ";
              positions.push({ node, offset });
            }
            previousWasWhitespace = true;
          } else {
            normalizedPage += character.toLocaleLowerCase();
            positions.push({ node, offset });
            previousWasWhitespace = false;
          }
        }
      }

      const normalized = (value: string) =>
        value.toLocaleLowerCase().replace(/\s+/g, " ").trim();
      normalizedPage = normalized(normalizedPage);
      while (positions.length && /\s/.test(positions[0].node.data[positions[0].offset])) positions.shift();
      while (positions.length && /\s/.test(positions[positions.length - 1].node.data[positions[positions.length - 1].offset])) positions.pop();

      const passage = selectedSource.passage;
      const candidates = passage
        .split(/(?<=[.!?])\s+|\n+/)
        .map(normalized)
        .filter((part) => part.length >= 28)
        .sort((a, b) => b.length - a.length);

      let matchedText = "";
      let matchAt = -1;
      for (const candidate of candidates) {
        const index = normalizedPage.indexOf(candidate);
        if (index >= 0) {
          matchedText = candidate;
          matchAt = index;
          break;
        }
      }

      // If extraction punctuation/spacing differs, use a long distinctive
      // sequence of words rather than highlighting a short generic phrase.
      if (matchAt < 0) {
        const words = normalized(passage).split(" ").filter(Boolean);
        for (let size = Math.min(18, words.length); size >= 7 && matchAt < 0; size -= 1) {
          for (let offset = 0; offset <= words.length - size; offset += 1) {
            const candidate = words.slice(offset, offset + size).join(" ");
            if (candidate.length < 35) continue;
            const found = normalizedPage.indexOf(candidate);
            if (found >= 0) {
              matchedText = candidate;
              matchAt = found;
              break;
            }
          }
        }
      }

      if (matchAt < 0 || !matchedText) return;
      const startPosition = positions[matchAt];
      const endPosition = positions[matchAt + matchedText.length - 1];
      if (!startPosition || !endPosition) return;

      const range = document.createRange();
      range.setStart(startPosition.node, startPosition.offset);
      range.setEnd(endPosition.node, endPosition.offset + 1);
      const pageRect = pageElement.getBoundingClientRect();
      const rects = Array.from(range.getClientRects()).filter(
        (rect) => rect.width > 0 && rect.height > 0
      );

      // One overlay per rendered text line. Coordinates are relative to the
      // PDF page itself, so the marks remain aligned at any scroll position.
      for (const rect of rects) {
        const overlay = document.createElement("div");
        overlay.setAttribute("data-silvera-pdf-highlight", "true");
        Object.assign(overlay.style, {
          position: "absolute",
          left: `${rect.left - pageRect.left}px`,
          top: `${rect.top - pageRect.top}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          background: "rgba(105, 190, 169, 0.38)",
          borderBottom: "2px solid rgba(65, 160, 137, 0.95)",
          borderRadius: "2px",
          pointerEvents: "none",
          zIndex: "8",
          boxSizing: "border-box",
        });
        pageElement.appendChild(overlay);
        overlayElements.push(overlay);
      }

      const firstRect = rects[0];
      if (firstRect) {
        viewer.scrollTo({
          top: viewer.scrollTop + firstRect.top - viewer.getBoundingClientRect().top - 90,
          behavior: "smooth",
        });
      }
    }, 450);

    return () => {
      window.clearTimeout(timer);
      overlayElements.forEach((element) => element.remove());
    };
  }, [selectedSource, pdfLoading]);

  // Scroll only the conversation panel to the latest submitted prompt.
  useLayoutEffect(() => {
    if (!pendingPromptRef.current) return;
    const panel = conversationPanelRef.current;
    if (!panel) return;
    const userMessages = panel.querySelectorAll<HTMLElement>(
      '[data-role="user"]'
    );
    const latestMessage = userMessages[userMessages.length - 1];
    if (!latestMessage) return;
    const panelRect = panel.getBoundingClientRect();
    const messageRect = latestMessage.getBoundingClientRect();
    // Start the submitted question near the top, leaving room for the
    // response-following effect to move it up to the top edge.
    const targetTop =
      panel.scrollTop + messageRect.top - panelRect.top - 90;
    panel.scrollTo({
      top: Math.max(0, targetTop),
      behavior: "smooth",
    });
    pendingPromptRef.current = null;
  }, [conversationMessages]);
  // Follow Silvera's growing answer while keeping the submitted question visible.
  // Scrolling stops once that question reaches the top of the conversation panel.
  useLayoutEffect(() => {
    if (!typingMessageId) return;
    const panel = conversationPanelRef.current;
    if (!panel) return;
    const articles = Array.from(
      panel.querySelectorAll<HTMLElement>(".chat-message")
    );
    const assistantIndex = articles.findIndex(
      (article) => article.dataset.messageId === String(typingMessageId)
    );
    if (assistantIndex < 0) return;
    const assistantMessage = articles[assistantIndex];
    const assistantContent = assistantMessage.querySelector<HTMLElement>(
      ".chat-assistant-content"
    );
    if (!assistantContent) return;
    // Find the most recent user message before this assistant response.
    const promptMessage = articles
      .slice(0, assistantIndex)
      .reverse()
      .find((article) => article.dataset.role === "user");
    if (!promptMessage) return;
    let frameId = 0;
    const followAnswer = () => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(() => {
        const panelRect = panel.getBoundingClientRect();
        const promptRect = promptMessage.getBoundingClientRect();
        const assistantRect = assistantMessage.getBoundingClientRect();
        const topInset = 20;
        const bottomInset = 16;
        const distanceBeforePromptHitsTop =
          promptRect.top - (panelRect.top + topInset);
        // Preserve the question: never scroll it above the panel's top inset.
        if (distanceBeforePromptHitsTop <= 0) return;
        const visibleBottom = panelRect.top + panel.clientHeight - bottomInset;
        const answerOverflow = assistantRect.bottom - visibleBottom;
        if (answerOverflow <= 0) return;
        const scrollBy = Math.min(
          answerOverflow,
          distanceBeforePromptHitsTop
        );
        if (scrollBy > 0) {
          // Avoid competing smooth-scroll animations during character reveal.
          panel.scrollTop += scrollBy;
        }
      });
    };
    const observer = new ResizeObserver(followAnswer);
    observer.observe(assistantContent);
    observer.observe(assistantMessage);
    followAnswer();
    return () => {
      cancelAnimationFrame(frameId);
      observer.disconnect();
    };
  }, [typingMessageId, conversationMessages]);
  async function loadConversationHistory() {
    setHistoryLoading(true);
    setHistoryError("");
    try {
      setConversations(await getConversations());
    } catch (error) {
      setHistoryError(
        error instanceof Error
          ? error.message
          : "Could not load conversation history."
      );
    } finally {
      setHistoryLoading(false);
    }
  }
  async function openConversation(conversationId: string) {
    if (openingConversationId) return;
    setOpeningConversationId(conversationId);
    setHistoryError("");
    pendingPromptRef.current = null;
    setTypingMessageId(null);
    try {
      const conversation = await getConversation(conversationId);
      setActiveConversationId(conversation.id);
      setActivePage("intelligence");
      setQuestion("");
      setSearchError("");
      setSearchResult(null);
      setStructuredQueryResult(null);
      setSqlDraft("");
      setStructuredQuestion("");
      setConversationMessages(conversation.messages ?? []);
      setSelectedSource(null);
      requestAnimationFrame(() => {
        if (conversationPanelRef.current) {
          conversationPanelRef.current.scrollTop = 0;
        }
      });
    } catch (error) {
      setHistoryError(
        error instanceof Error
          ? error.message
          : "Could not open this conversation."
      );
    } finally {
      setOpeningConversationId(null);
    }
  }
  async function handleDeleteConversation(
    conversation: ConversationSummary
  ) {
    const confirmed = window.confirm(
      `Delete conversation "${conversation.title}"?`
    );
    if (!confirmed || deletingConversationId) return;
    setDeletingConversationId(conversation.id);
    setHistoryError("");
    try {
      await deleteConversation(conversation.id);
      setConversations((current) =>
        current.filter((item) => item.id !== conversation.id)
      );
      if (activeConversationId === conversation.id) {
        resetWorkspace();
      }
    } catch (error) {
      setHistoryError(
        error instanceof Error
          ? error.message
          : "Could not delete this conversation."
      );
    } finally {
      setDeletingConversationId(null);
    }
  }
  async function loadDocuments() {
    setDocumentsLoading(true);
    setDocumentsError("");
    try {
      setDocuments(await getDocuments());
    } catch (error) {
      setDocumentsError(
        error instanceof Error
          ? error.message
          : "Could not load documents."
      );
    } finally {
      setDocumentsLoading(false);
    }
  }
  async function handleUpload() {
    if (selectedFiles.length === 0 || uploading) return;
    setUploading(true);
    setUploadError("");
    setUploadResults([]);
    const completed: DocumentUploadResult[] = [];
    const failedFiles: File[] = [];
    const failures: string[] = [];
    for (const file of selectedFiles) {
      try {
        completed.push(await uploadDocument(file));
      } catch (error) {
        failedFiles.push(file);
        failures.push(
          `${file.name}: ${
            error instanceof Error ? error.message : "Upload failed."
          }`
        );
      }
    }
    setUploadResults(completed);
    setSelectedFiles(failedFiles);
    setUploadError(failures.join(" "));
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    if (completed.length > 0 && activePage === "documents") {
      await loadDocuments();
    }
    setUploading(false);
  }
  async function handleSearch() {
    const query = question.trim();
    if (!query || searching) return;
    setSearching(true);
    setSearchError("");
    setSelectedSource(null);
    setSearchResult(null);
    setStructuredQueryResult(null);
    setSqlDraft("");
    setStructuredQuestion(dataMode ? query : "");
    setTypingMessageId(null);
    setQuestion("");
    pendingPromptRef.current = query;
    const temporaryMessage = {
      id: `pending-${Date.now()}`,
      role: "user",
      content: query,
      sources: [],
      created_at: new Date().toISOString(),
    } as ConversationMessage;
    setConversationMessages((current) => [
      ...current,
      temporaryMessage,
    ]);
    try {
      const result = await askSilvera(query, activeConversationId, dataMode);
      if (dataMode && !result.structured_query) {
        throw new Error("Silvera did not return the generated SQL query.");
      }
      if (result.structured_query) {
        setStructuredQueryResult(result.structured_query);
        setSqlDraft(result.structured_query.sql);
      }
      setActiveConversationId(result.conversation_id);
      const conversation = await getConversation(
        result.conversation_id
      );
      const messages = conversation.messages ?? [];
      setConversationMessages(messages);
      const newestAssistantMessage = [...messages]
        .reverse()
        .find((message) => message.role === "assistant");
      setTypingMessageId(
        newestAssistantMessage
          ? String(newestAssistantMessage.id)
          : null
      );
      setSearchResult(result);
      await loadConversationHistory();
    } catch (error) {
      setTypingMessageId(null);
      setConversationMessages((current) =>
        current.filter(
          (message) => !String(message.id).startsWith("pending-")
        )
      );
      setSearchError(
        error instanceof Error
          ? error.message
          : "Silvera could not generate an answer."
      );
    } finally {
      setSearching(false);
    }
  }
  async function handleRunSql() {
    const query = structuredQuestion;
    const sql = sqlDraft.trim();
    if (!query || !sql || searching) return;

    setSearching(true);
    setSearchError("");
    setTypingMessageId(null);
    try {
      const result = await askSilvera(query, activeConversationId, true, sql);
      if (!result.structured_query) {
        throw new Error("Silvera did not return the SQL query results.");
      }
      setStructuredQueryResult(result.structured_query);
      setSqlDraft(result.structured_query.sql);
      setActiveConversationId(result.conversation_id);
      const conversation = await getConversation(result.conversation_id);
      setConversationMessages(conversation.messages ?? []);
      setSearchResult(result);
      await loadConversationHistory();
    } catch (error) {
      setSearchError(
        error instanceof Error ? error.message : "Could not run the edited SQL."
      );
    } finally {
      setSearching(false);
    }
  }
  async function handleDelete(document: StoredDocument) {
    const confirmed = window.confirm(
      `Delete "${document.filename}"? Its extracted text, metadata, original PDF, and search index will be removed from Silvera.`
    );
    if (!confirmed || deletingId) return;
    setDeletingId(document.document_id);
    setDocumentsError("");
    try {
      await deleteDocument(document.document_id);
      setDocuments((current) =>
        current.filter(
          (item) => item.document_id !== document.document_id
        )
      );
      if (
        searchResult?.sources.some(
          (source) => source.document_id === document.document_id
        )
      ) {
        setSearchResult(null);
        setSearchError(
          "A source document was deleted. Ask your question again to generate a new answer."
        );
      }
      if (
        selectedSource?.document_id === document.document_id
      ) {
        setSelectedSource(null);
      }
      await loadDocuments();
    } catch (error) {
      setDocumentsError(
        error instanceof Error
          ? error.message
          : "Could not delete document."
      );
    } finally {
      setDeletingId(null);
    }
  }
  function resetWorkspace() {
    pendingPromptRef.current = null;
    setTypingMessageId(null);
    setActiveConversationId(null);
    setConversationMessages([]);
    setQuestion("");
    setSearchResult(null);
    setStructuredQueryResult(null);
    setSqlDraft("");
    setStructuredQuestion("");
    setSearchError("");
    setUploadResults([]);
    setUploadError("");
    setSelectedFiles([]);
    setSelectedSource(null);
    setActivePage("intelligence");
  }
  function openDocuments() {
    setActivePage("documents");
    void loadDocuments();
  }
  function openOriginalDocument() {
    if (!selectedSource) return;
    const url = getDocumentDownloadUrl(
      selectedSource.document_id
    );
    window.open(url, "_blank", "noopener,noreferrer");
  }
  async function submitAuthentication(event: React.FormEvent) {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError("");
    try {
      const state = setupRequired
        ? await createInitialAdmin(authName, authUsername, authPassword)
        : await loginUser(authUsername, authPassword);
      setAuthUser(state.user);
      setSetupRequired(false);
      setAuthPassword("");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Authentication failed.");
    } finally {
      setAuthBusy(false);
    }
  }
  async function signOut() {
    try {
      await logoutUser();
      setAuthUser(null);
      setConversationMessages([]);
      setConversations([]);
      setSelectedSource(null);
      setActiveConversationId(null);
      setActivePage("intelligence");
      setAuthPassword("");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Could not sign out.");
    }
  }
  async function changeOwnPassword() {
    const currentPassword = window.prompt("Enter your current password.");
    if (currentPassword === null) return;
    const newPassword = window.prompt("Enter a new password (12+ characters, up to 72 UTF-8 bytes).");
    if (newPassword === null) return;
    try {
      await changePassword(currentPassword, newPassword);
      window.alert("Password changed. Other active sessions were revoked.");
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Could not change your password.");
    }
  }
  const selectedSourceIsPdf =
    selectedSource?.filename.toLowerCase().endsWith(".pdf") ?? false;
  const selectedSourceSectionLabel =
    selectedSource && !selectedSourceIsPdf
      ? getDocumentSectionLabel(selectedSource.filename)
      : "Page";
  if (!authReady) {
    return (
      <div className="auth-screen">
        <section className="auth-card">
          <h1>Silvera</h1>
          <p>Connecting to the secure workspace...</p>
        </section>
      </div>
    );
  }
  if (!authUser) {
    return (
      <div className="auth-screen">
        <form className="auth-card" onSubmit={(event) => void submitAuthentication(event)}>
          <div className="eyebrow"><span className="status-dot" />PRIVATE WORKSPACE</div>
          <h1>{setupRequired ? "Set up your administrator" : "Sign in to Silvera"}</h1>
          <p className="security-muted">
            {setupRequired
              ? "Create the first administrator account. Existing documents, datasets and conversations will be private to this administrator until access is reviewed."
              : "Use your organization-provided Silvera account."}
          </p>
          {setupRequired && (
            <label>
              Full name
              <input autoComplete="name" required maxLength={100} value={authName} onChange={(event) => setAuthName(event.target.value)} />
            </label>
          )}
          <label>
            Email / username
            <input autoComplete="username" type="email" required value={authUsername} onChange={(event) => setAuthUsername(event.target.value)} />
          </label>
          <label>
            Password
            <input
              autoComplete={setupRequired ? "new-password" : "current-password"}
              type="password"
              minLength={setupRequired ? 12 : 1}
              maxLength={128}
              required
              value={authPassword}
              onChange={(event) => setAuthPassword(event.target.value)}
            />
          </label>
          {authError && <p className="security-message error" role="alert">{authError}</p>}
          <button type="submit" className="new-chat" disabled={authBusy || backendStatus === "offline"}>
            {authBusy ? "Please wait..." : setupRequired ? "Create administrator" : "Sign in"}
          </button>
          <p className="security-muted auth-footnote">
            Authentication uses server-side sessions and HttpOnly cookies. Credentials are not stored in this browser.
          </p>
        </form>
      </div>
    );
  }
  return (
    <div className="app">
      <aside className="sidebar">
        <h2 className="brand">
          silver<span>a.</span>
        </h2>
        <p className="tagline">
          SECURE ENTERPRISE INTELLIGENCE
        </p>
        <button className="new-chat" onClick={resetWorkspace}>
          + New conversation
        </button>
        <div className="nav-label">WORKSPACE</div>
        <button
          className={`nav-item ${
            activePage === "intelligence" ? "active" : ""
          }`}
          onClick={() => setActivePage("intelligence")}
        >
          ⌂ &nbsp; Intelligence
        </button>
        <button
          className={`nav-item ${
            activePage === "documents" ? "active" : ""
          }`}
          onClick={openDocuments}
        >
          ▤ &nbsp; Documents
        </button>
        {(authUser.role === "ADMIN" || authUser.role === "MANAGER") && (
          <button
            type="button"
            className={`nav-item ${activePage === "security" ? "active" : ""}`}
            onClick={() => setActivePage("security")}
          >
            ◈ &nbsp; Security &amp; governance
          </button>
        )}
        <button
          type="button"
          className={`nav-item ${activePage === "data" ? "active" : ""}`}
          onClick={() => setActivePage("data")}
        >
          ⌘ &nbsp; Data intelligence
        </button>
        <div className="history-heading">
          <span>RECENT CONVERSATIONS</span>
          <button
            type="button"
            className="history-refresh"
            onClick={() => void loadConversationHistory()}
            disabled={historyLoading}
            aria-label="Refresh conversation history"
            title="Refresh history"
          >
            ↻
          </button>
        </div>
        <div className="conversation-list">
          {historyLoading && conversations.length === 0 ? (
            <p className="history-empty">Loading history...</p>
          ) : conversations.length === 0 ? (
            <p className="history-empty">
              Your conversations will appear here.
            </p>
          ) : (
            conversations.map((conversation) => (
              <div
                className={`conversation-item ${
                  activeConversationId === conversation.id
                    ? "active"
                    : ""
                }`}
                key={conversation.id}
              >
                <button
                  type="button"
                  className="conversation-open"
                  onClick={() =>
                    void openConversation(conversation.id)
                  }
                  disabled={openingConversationId !== null}
                  title={conversation.title}
                >
                  <span className="conversation-title">
                    {conversation.title}
                  </span>
                  <span className="conversation-meta">
                    {conversation.message_count} messages
                  </span>
                </button>
                <button
                  type="button"
                  className="conversation-delete"
                  onClick={() =>
                    void handleDeleteConversation(conversation)
                  }
                  disabled={deletingConversationId !== null}
                  aria-label={`Delete conversation: ${conversation.title}`}
                  title="Delete conversation"
                >
                  ×
                </button>
              </div>
            ))
          )}
        </div>
        {historyError && (
          <p className="history-error" role="alert">
            {historyError}
          </p>
        )}
        <div className="sidebar-bottom">
          <div
            className="status-dot"
            style={{
              background:
                backendStatus === "online"
                  ? "#8ebca7"
                  : backendStatus === "offline"
                    ? "#e58c8c"
                    : "#d8bd7a",
            }}
          />
          {backendStatus === "checking"
            ? "Checking connection..."
            : backendStatus === "online"
              ? "Backend connected"
              : "Backend offline"}
          <span className="local-badge">
            {backendStatus.toUpperCase()}
          </span>
        </div>
      </aside>
      <main className="main">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.docm,.xlsx,.xlsm,.pptx,.pptm,.csv,.tsv,.txt,.md,.html,.htm,.eml,.json,.xml,application/pdf,text/plain,text/csv,application/json,text/html,application/xml"
          hidden
          onChange={(event) => {
            setSelectedFiles(Array.from(event.currentTarget.files ?? []));
            event.currentTarget.value = "";
            setUploadError("");
            setUploadResults([]);
          }}
        />
        <header className="topbar">
          <span>
            Workspace /{" "}
            {activePage === "intelligence"
              ? "Intelligence"
              : activePage === "documents"
                ? "Documents"
                : activePage === "security"
                  ? "Security & Governance"
                  : "Data Intelligence"}
          </span>
          <div className="user-menu" ref={userMenuRef}>
            <button
              type="button"
              className="user-menu-trigger"
              aria-label={userMenuOpen ? "Close account menu" : "Open account menu"}
              aria-haspopup="menu"
              aria-expanded={userMenuOpen}
              onClick={() => setUserMenuOpen((open) => !open)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 21a8 8 0 0 0-16 0" />
                <circle cx="12" cy="8" r="4" />
              </svg>
            </button>
            {userMenuOpen && (
              <div className="user-menu-dropdown" role="menu" aria-label="Account">
                <div className="user-menu-identity">
                  <strong>{authUser.name}</strong>
                  <span>{authUser.username}</span>
                  <span className="user-menu-role">{authUser.role}</span>
                </div>
                <div className="user-menu-actions">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setUserMenuOpen(false);
                      void changeOwnPassword();
                    }}
                  >
                    Change password
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="user-menu-signout"
                    onClick={() => {
                      setUserMenuOpen(false);
                      void signOut();
                    }}
                  >
                    Sign out
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>
        {activePage === "intelligence" && (
          <>
            <section className="hero">
              <div className="eyebrow">
                <span className="status-dot" />
                YOUR PRIVATE AI WORKSPACE
              </div>
              <h1>
                Intelligence, <span>under your control.</span>
              </h1>
              <p className="description">
                Explore your organization's knowledge and business data
                through a secure, unified intelligence platform.
              </p>
              <div className="search-box">
                <textarea
                  value={question}
                  onChange={(event) =>
                    setQuestion(event.target.value)
                  }
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.shiftKey &&
                      !searching
                    ) {
                      event.preventDefault();
                      void handleSearch();
                    }
                  }}
                  placeholder={
                    dataMode
                      ? "Ask a question about uploaded CSV, TSV, or Excel data..."
                      : "Ask a question about your documents..."
                  }
                  rows={3}
                  maxLength={1000}
                  aria-label="Ask Silvera a question"
                />
                <div className="search-footer">
                  <div
                    role="group"
                    aria-label="Choose what to ask"
                    style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}
                  >
                    <button
                      type="button"
                      onClick={() => setDataMode(false)}
                      aria-pressed={!dataMode}
                      disabled={searching}
                      style={{
                        border: `1px solid ${!dataMode ? "rgba(105, 190, 169, 0.45)" : "rgba(133, 153, 176, 0.2)"}`,
                        borderRadius: "7px",
                        padding: "6px 9px",
                        background: !dataMode ? "rgba(105, 190, 169, 0.12)" : "transparent",
                        color: !dataMode ? "#9bd6c5" : "#91a0ad",
                        cursor: "pointer",
                      }}
                    >
                      Documents
                    </button>
                    <button
                      type="button"
                      onClick={() => setDataMode(true)}
                      aria-pressed={dataMode}
                      disabled={searching}
                      style={{
                        border: `1px solid ${dataMode ? "rgba(105, 190, 169, 0.45)" : "rgba(133, 153, 176, 0.2)"}`,
                        borderRadius: "7px",
                        padding: "6px 9px",
                        background: dataMode ? "rgba(105, 190, 169, 0.12)" : "transparent",
                        color: dataMode ? "#9bd6c5" : "#91a0ad",
                        cursor: "pointer",
                      }}
                    >
                      Spreadsheet SQL
                    </button>
                  </div>
                  <button
                    onClick={() => void handleSearch()}
                    disabled={!question.trim() || searching}
                  >
                    {searching
                      ? dataMode ? "Querying..." : "Thinking..."
                      : dataMode ? "Ask data ↗" : "Ask Silvera ↗"}
                  </button>
                </div>
              </div>
              <p className="notice">
                <span>◇</span>{" "}
                {dataMode
                  ? "Read-only SQL over uploaded spreadsheet data. Generated queries and results are shown."
                  : "Answers grounded in your documents, powered by your local AI model."}
              </p>
              {searchError && (
                <div className="search-results" role="alert">
                  <p className="upload-error">{searchError}</p>
                </div>
              )}
              {searching && (
                <div
                  className="search-results loading-answer"
                  role="status"
                >
                  <span className="loading-orb" />
                  <p>Searching your knowledge base...</p>
                  <span>
                    {dataMode
                      ? "Generating a read-only spreadsheet query..."
                      : "Silvera is preparing your answer"}
                  </span>
                </div>
              )}
              {dataMode && structuredQueryResult && (
                <section
                  aria-label="Editable SQL query and results"
                  className="search-results"
                  style={{
                    marginTop: "18px",
                    padding: "18px",
                    border: "1px solid rgba(105, 190, 169, 0.22)",
                    borderRadius: "12px",
                    background: "rgba(12, 19, 27, 0.94)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "12px",
                      marginBottom: "12px",
                    }}
                  >
                    <div>
                      <h3 style={{ margin: 0 }}>Generated SQL</h3>
                      <p style={{ margin: "5px 0 0", color: "#91a6ad", fontSize: "0.82em" }}>
                        Edit this read-only query and run it against the uploaded spreadsheet data.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="upload-button"
                      onClick={() => void handleRunSql()}
                      disabled={searching || !sqlDraft.trim()}
                    >
                      {searching ? "Running..." : "Run SQL ↗"}
                    </button>
                  </div>
                  <div
                    className="sql-code-editor"
                    style={{
                      width: "100%",
                      border: "1px solid rgba(133, 153, 176,  0.24)",
                      borderRadius: "9px",
                      background: "#080d13",
                    }}
                  >
                    <CodeMirror
                      aria-label="Editable SQL query"
                      value={sqlDraft}
                      onChange={setSqlDraft}
                      extensions={[sql()]}
                      theme={oneDark}
                      height={`${Math.min(16, Math.max(5, sqlDraft.split("\n").length + 1)) * 23 + 16}px`}
                      basicSetup={{ foldGutter: false }}
                    />
                  </div>
                  <div style={{ marginTop: "18px" }}>
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        gap: "8px",
                        color: "#aebdc7",
                        fontSize: "0.82em",
                        marginBottom: "10px",
                      }}
                    >
                      <strong>Results</strong>
                      <span>
                        Source: {structuredQueryResult.sources.join(", ") || "Uploaded spreadsheet"}
                        {structuredQueryResult.truncated ? " · Results capped" : ""}
                      </span>
                    </div>
                    {structuredQueryResult.columns.length === 0 ? (
                      <p style={{ color: "#b8c5d2" }}>The query returned no result columns.</p>
                    ) : structuredQueryResult.rows.length === 0 ? (
                      <p style={{ color: "#b8c5d2" }}>No rows matched the query.</p>
                    ) : (
                      <div style={{ width: "100%", overflowX: "auto", border: "1px solid rgba(133, 153, 176, 0.18)", borderRadius: "8px" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", color: "#d4dce6", fontSize: "0.88em" }}>
                          <thead>
                            <tr>
                              {structuredQueryResult.columns.map((column, index) => (
                                <th
                                  key={`${column}-${index}`}
                                  style={{ padding: "10px 12px", background: "#18232f", borderBottom: "1px solid rgba(133, 153, 176, 0.22)", whiteSpace: "nowrap" }}
                                >
                                  {column}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {structuredQueryResult.rows.map((row, rowIndex) => (
                              <tr key={rowIndex}>
                                {structuredQueryResult.columns.map((_, columnIndex) => (
                                  <td
                                    key={`${rowIndex}-${columnIndex}`}
                                    style={{ padding: "9px 12px", borderBottom: "1px solid rgba(133, 153, 176, 0.12)", maxWidth: "360px", overflowWrap: "anywhere" }}
                                  >
                                    {row[columnIndex] == null ? "NULL" : String(row[columnIndex])}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    <p style={{ marginBottom: 0, color: "#82969e", fontSize: "0.78em" }}>
                      {structuredQueryResult.rows.length} row(s) returned. Only read-only queries against uploaded data are allowed.
                    </p>
                  </div>
                </section>
              )}
              {conversationMessages.length > 0 && (
                <div
                  className="conversation-panel"
                  ref={conversationPanelRef}
                  aria-label="Conversation messages"
                  style={{
                    maxHeight: "65vh",
                    overflowY: "auto",
                    overflowX: "hidden",
                    overscrollBehavior: "contain",
                    scrollBehavior: "smooth",
                    scrollPaddingTop: "20px",
                  }}
                >
                  <div
                    className="conversation-thread"
                    aria-live="polite"
                  >
                    {conversationMessages.map((message) => {
                      const isTyping =
                        message.role === "assistant" &&
                        String(message.id) === typingMessageId;
                      return (
                        <article
                          key={message.id}
                          data-role={message.role}
                          data-message-id={String(message.id)}
                          className={`chat-message ${
                            message.role === "user"
                              ? "user-message"
                              : "assistant-message"
                          }`}
                        >
                          {message.role === "user" ? (
                            <>
                              <div className="chat-message-label">
                                YOU
                              </div>
                              <div className="chat-user-bubble">
                                {message.content}
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="chat-message-label silvera-label">
                                <span className="model-dot" />
                                SILVERA
                                {isTyping && (
                                  <span
                                    className="typing-dots"
                                    aria-label="Silvera is typing"
                                    role="status"
                                  >
                                    <span />
                                    <span />
                                    <span />
                                  </span>
                                )}
                              </div>
                              <div className="chat-assistant-content">
                                <AnimatedAnswer
                                  key={String(message.id)}
                                  content={message.content}
                                  sources={message.sources ?? []}
                                  onEvidenceClick={setSelectedSource}
                                  animate={isTyping}
                                  onTypingComplete={
                                    handleTypingComplete
                                  }
                                />
                                <div className="answer-bottom">
                                  <span>
                                    <span className="privacy-symbol">
                                      ◇
                                    </span>
                                    Generated locally
                                  </span>
                                  <span>
                                    {(message.sources ?? []).length}{" "}
                                    source passage
                                    {(message.sources ?? []).length === 1
                                      ? ""
                                      : "s"}
                                  </span>
                                </div>
                              </div>
                              {(message.sources ?? []).length > 0 && (
                                <div className="sources-section chat-sources-section">
                                  <div className="sources-heading">
                                    <div>
                                      <h4>Sources</h4>
                                      <p>
                                        Evidence retrieved from your
                                        documents
                                      </p>
                                    </div>
                                    <span className="source-count">
                                      {message.sources.length}
                                    </span>
                                  </div>
                                  <div className="source-chips">
                                    {message.sources.map(
                                      (source, index) => (
                                        <button
                                          className="source-chip"
                                          key={`${message.id}-${source.document_id}-${source.chunk_index}-${index}`}
                                          onClick={() =>
                                            setSelectedSource(source)
                                          }
                                          title={`View source: ${source.filename}`}
                                          aria-label={`View source ${source.filename}`}
                                        >
                                          <span className="source-file-icon">
                                            ▤
                                          </span>
                                          <span className="source-chip-text">
                                            <span className="source-chip-label">
                                              {source.filename}
                                            </span>
                                            <span className="source-chip-meta">
                                              {(source as AskSource & { page_number?: number | null }).page_number != null
                                                ? `Page ${(source as AskSource & { page_number?: number | null }).page_number} · `
                                                : ""}
                                              {source.similarity != null
                                                ? `${(
                                                    source.similarity * 100
                                                  ).toFixed(1)}% match`
                                                : "Source passage"}
                                            </span>
                                          </span>
                                          <span className="source-open-icon">
                                            ↗
                                          </span>
                                        </button>
                                      )
                                    )}
                                  </div>
                                </div>
                              )}
                            </>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
            <section className="features">
              <div className="section-heading">
                <span>KNOWLEDGE WORKSPACE</span>
                <span>01 — 03</span>
              </div>
              <div className="feature-grid">
                <article className="feature-card">
                  <div className="feature-icon">▤</div>
                  <h3>Knowledge intelligence</h3>
                  <p>
                    Upload documents and ask questions about their
                    extracted text.
                  </p>
                  <button
                    className="new-chat"
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                  >
                    Choose documents
                  </button>
                  {selectedFiles.length > 0 && (
                    <div className="upload-details">
                      <p>{selectedFiles.length} document(s) selected:</p>
                      <ul className="upload-file-list">
                        {selectedFiles.map((file, index) => (
                          <li key={`${file.name}-${file.lastModified}-${index}`}>
                            {file.name} · {(file.size / (1024 * 1024)).toFixed(2)} MB
                          </li>
                        ))}
                      </ul>
                      <button
                        className="upload-button"
                        type="button"
                        onClick={() => void handleUpload()}
                        disabled={uploading}
                      >
                        {uploading
                          ? "Uploading..."
                          : `Upload ${selectedFiles.length} document(s) ↑`}
                      </button>
                    </div>
                  )}
                  {uploadError && (
                    <p className="upload-error" role="alert">
                      {uploadError}
                    </p>
                  )}
                  {uploadResults.map((result) => (
                    <div className="upload-success" role="status" key={result.document_id}>
                      <p>✓ {result.filename}: {result.message}</p>
                      <p>Pages / sections: {result.pages}</p>
                      <p>Characters extracted: {result.characters_extracted}</p>
                      <details>
                        <summary>View extracted text</summary>
                        <pre>{result.preview}</pre>
                      </details>
                    </div>
                  ))}
                </article>
                <article className="feature-card data-feature">
                  <div className="feature-icon">⌘</div>
                  <h3>Data intelligence</h3>
                  <p>
                    Ask questions, inspect generated SQL, and safely query
                    authorized spreadsheet data.
                  </p>
                  <button
                    type="button"
                    className="feature-status security-open"
                    onClick={() => setActivePage("data")}
                  >
                    OPEN WORKSPACE
                  </button>
                </article>
                <article className="feature-card">
                  <div className="feature-icon">⬡</div>
                  <h3>Security &amp; governance</h3>
                  <p>
                    Manage accounts, permissions, audit history and
                    retention policies.
                  </p>
                  {(authUser.role === "ADMIN" || authUser.role === "MANAGER") && (
                    <button
                      type="button"
                      className="feature-status security-open"
                      onClick={() => setActivePage("security")}
                    >
                      OPEN WORKSPACE
                    </button>
                  )}
                </article>
              </div>
            </section>
          </>
        )}
        {activePage === "documents" && (
          <section className="documents-page">
            <div className="section-heading">
              <span>YOUR DOCUMENTS</span>
              <span>{documents.length} FILE(S)</span>
            </div>
            <h1>Document library</h1>
            <p className="description">
            Upload and manage documents stored in your Silvera workspace.
            Supported: PDF, DOCX/DOCM, XLSX/XLSM, PPTX/PPTM, CSV/TSV,
            TXT/MD, HTML, EML, JSON, and XML. Maximum file size: {maxUploadMb} MB.
            </p>
            <div className="documents-toolbar">
              <button
                className="new-chat"
                onClick={() => void loadDocuments()}
                disabled={documentsLoading}
              >
                {documentsLoading
                  ? "Refreshing..."
                  : "↻ Refresh documents"}
              </button>
              <button
                className="new-chat"
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
              >
                + Upload a document
              </button>
            </div>
            {selectedFiles.length > 0 && (
              <div className="documents-upload-panel">
                <div className="upload-details">
                  <p><strong>{selectedFiles.length} document(s) selected:</strong></p>
                  <ul className="upload-file-list">
                    {selectedFiles.map((file, index) => (
                      <li key={`${file.name}-${file.lastModified}-${index}`}>
                        {file.name} · {(file.size / (1024 * 1024)).toFixed(2)} MB
                      </li>
                    ))}
                  </ul>
                </div>
                <button
                  className="upload-button"
                  type="button"
                  onClick={() => void handleUpload()}
                  disabled={uploading}
                >
                  {uploading
                    ? "Uploading..."
                    : `Upload ${selectedFiles.length} document(s) ↑`}
                </button>
              </div>
            )}
            {uploadError && (
              <p className="upload-error" role="alert">
                {uploadError}
              </p>
            )}
            {uploadResults.map((result) => (
              <div className="upload-success" role="status" key={result.document_id}>
                <p>✓ {result.filename}: {result.message}</p>
                <p>Pages / sections: {result.pages}</p>
                <p>Characters extracted: {result.characters_extracted}</p>
                <details>
                  <summary>View extracted text</summary>
                  <pre>{result.preview}</pre>
                </details>
              </div>
            ))}
            {documentsError && (
              <p className="upload-error" role="alert">
                {documentsError}
              </p>
            )}
            {documentsLoading && <p>Loading documents...</p>}
            {!documentsLoading && documents.length === 0 && (
              <div className="empty-documents">
                <div className="feature-icon">▤</div>
                <h3>No documents yet</h3>
                <p>
                  Upload a document to start building your knowledge base.
                </p>
              </div>
            )}
            {!documentsLoading && documents.length > 0 && (
              <div className="document-list">
                {documents.map((document) => (
                  <article
                    className="document-row"
                    key={document.document_id}
                  >
                    <div className="document-info">
                      <div className="feature-icon">▤</div>
                      <div>
                        <h3>{document.filename}</h3>
                        <p>
                          {document.pages == null
                            ? "Page / section count unavailable"
                            : `${document.pages} ${
                                document.filename.toLowerCase().endsWith(".pdf")
                                  ? "page(s)"
                                  : `${getDocumentSectionLabel(document.filename).toLowerCase()}(s)`
                              }`}
                          {" · "}
                          {document.characters_extracted.toLocaleString()}{" "}
                          characters
                        </p>
                        <p>
                          {document.uploaded_at
                            ? `Uploaded ${new Date(
                                document.uploaded_at
                              ).toLocaleString()}`
                            : "Upload date unavailable"}
                        </p>
                        {document.index_status === "processing" && (
                          <p className="document-index-status" role="status">
                            Indexing for search: {document.index_progress}%
                          </p>
                        )}
                        {document.index_status === "ready" && (
                          <p className="document-index-status">
                            Ready to search
                          </p>
                        )}
                        {document.index_status === "failed" && (
                          <p className="document-index-error" role="alert">
                            Indexing failed: {document.index_error || "Search is unavailable for this document."}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      className="delete-button"
                      onClick={() => void handleDelete(document)}
                      disabled={deletingId !== null}
                    >
                      {deletingId === document.document_id
                        ? "Deleting..."
                        : "Delete"}
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
        {activePage === "security" && (
          <SecurityWorkspace user={authUser} />
        )}
        {activePage === "data" && <DataWorkspace />}
        <footer>
          <span>SILVERA © 2026</span>
          <span>PRIVATE BY DESIGN · BUILT LOCALLY</span>
        </footer>
      </main>
      {selectedSource && (
        <div className="source-modal-backdrop" onClick={() => setSelectedSource(null)} role="presentation">
          <section
            className="source-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="source-modal-title"
            onClick={(event) => event.stopPropagation()}
            style={{ width: "min(1120px, calc(100vw - 40px))", maxWidth: "1120px", maxHeight: "90vh", display: "flex", flexDirection: "column", overflow: "hidden" }}
          >
            <div className="source-modal-header">
              <div className="source-modal-title-icon">▤</div>
              <div className="source-modal-heading">
                <span className="answer-kicker">SOURCE DOCUMENT</span>
                <h3 id="source-modal-title">Retrieved passage</h3>
              </div>
              <button type="button" className="source-done-button" onClick={() => setSelectedSource(null)} aria-label="Close source viewer" style={{ marginLeft: "auto" }}>✕</button>
            </div>

            <div className="source-modal-file">
              <div className="source-modal-file-info">
                <span className="source-modal-filename">{selectedSource.filename}</span>
                <span className="source-modal-subtitle">
                  {selectedSourceIsPdf ? "PDF page" : selectedSourceSectionLabel}{" "}
                  {(selectedSource as AskSource & { page_number?: number | null }).page_number ?? 1}
                  {" · "}Retrieved from your local knowledge base
                </span>
              </div>
            </div>

            <style>{`
              .silvera-pdf-document { display: flex; justify-content: center; min-width: 0; }
              .silvera-pdf-document .react-pdf__Page { position: relative; margin: 0 auto 18px; background: #fff; box-shadow: 0 8px 28px rgba(0,0,0,.32); }
              .silvera-pdf-document .react-pdf__Page__canvas { display: block; max-width: 100%; }
              .silvera-pdf-document .react-pdf__Page__textContent { user-select: text; }
              .silvera-pdf-document .react-pdf__Page__textContent span { cursor: text; }
              @media (max-width: 760px) {
                .source-modal > div[style*="grid-template-columns"] { grid-template-columns: minmax(0,1fr) !important; overflow-y: auto !important; }
                .source-modal .silvera-pdf-viewer { min-height: 360px !important; }
              }
            `}</style>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(250px, 0.8fr) minmax(0, 1.7fr)", gap: "14px", minHeight: 0, flex: 1, padding: "14px 18px", overflow: "hidden" }}>
              <aside style={{ minWidth: 0, overflowY: "auto", border: "1px solid rgba(105, 190, 169, 0.22)", borderRadius: "10px", background: "rgba(105, 190, 169, 0.055)", padding: "16px" }}>
                <span className="answer-kicker">RETRIEVED PASSAGE</span>
                <p className="passage-content" style={{ whiteSpace: "pre-wrap", lineHeight: 1.75, overflowWrap: "anywhere", marginTop: "12px" }}>
                  {selectedSource.passage}
                </p>
                {selectedSource.similarity != null && (
                  <div className="source-relevance">
                    <span>Semantic similarity</span>
                    <span>{(selectedSource.similarity * 100).toFixed(1)}%</span>
                  </div>
                )}
                <p style={{ color: "#91a6ad", fontSize: "0.78em", marginTop: "14px" }}>
                  {selectedSourceIsPdf
                    ? "Exact text passage retrieved for this answer. Inspect the PDF alongside it for original context."
                    : "Exact text passage retrieved for this answer, shown alongside the extracted document section."}
                </p>
              </aside>

              <div style={{ display: "flex", flexDirection: "column", minWidth: 0, minHeight: "420px", border: "1px solid rgba(133, 153, 176, 0.18)", borderRadius: "10px", overflow: "hidden", background: "#0b1118" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", padding: "9px 12px", borderBottom: "1px solid rgba(133, 153, 176, 0.16)", color: "#cbd6df", fontSize: "0.82em" }}>
                  <span>{selectedSourceIsPdf ? "ORIGINAL PDF DOCUMENT" : "EXTRACTED DOCUMENT TEXT"}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: "9px" }}>
                    <button
                      type="button"
                      className="source-done-button"
                      disabled={((selectedSource as AskSource & { page_number?: number | null }).page_number ?? 1) <= 1}
                      onClick={() => {
                        const currentPage = (selectedSource as AskSource & { page_number?: number | null }).page_number ?? 1;
                        setSelectedSource({ ...selectedSource, page_number: Math.max(1, currentPage - 1) } as AskSource);
                      }}
                    >←</button>
                    <span>
                      {selectedSourceSectionLabel}{" "}
                      {(selectedSource as AskSource & { page_number?: number | null }).page_number ?? 1}
                      {sourcePageCount || pdfPageCount ? ` of ${sourcePageCount ?? pdfPageCount}` : ""}
                    </span>
                    <button
                      type="button"
                      className="source-done-button"
                      disabled={(sourcePageCount ?? pdfPageCount) != null && ((selectedSource as AskSource & { page_number?: number | null }).page_number ?? 1) >= (sourcePageCount ?? pdfPageCount ?? 1)}
                      onClick={() => {
                        const currentPage = (selectedSource as AskSource & { page_number?: number | null }).page_number ?? 1;
                        setSelectedSource({ ...selectedSource, page_number: sourcePageCount ? Math.min(sourcePageCount, currentPage + 1) : currentPage + 1 } as AskSource);
                      }}
                    >→</button>
                  </div>
                </div>
                <div
                  ref={pdfViewerRef}
                  className="silvera-pdf-viewer"
                  style={{ flex: 1, minHeight: "420px", overflow: "auto", padding: "18px", background: "#202833" }}
                >
                  {isPdfSource && pdfLoading && (
                    <p style={{ color: "#b8c5d2", textAlign: "center", padding: "24px" }}>
                      Loading original PDF...
                    </p>
                  )}
                  {isPdfSource && pdfError && (
                    <p role="alert" style={{ color: "#e58c8c", padding: "18px" }}>
                      {pdfError}
                    </p>
                  )}
                  {!isPdfSource && (
                    sourcePageLoading ? (
                      <p style={{ color: "#b8c5d2", textAlign: "center", padding: "24px" }}>
                        Loading extracted document content...
                      </p>
                    ) : sourcePageError ? (
                      <p role="alert" style={{ color: "#e58c8c", padding: "18px" }}>
                        {sourcePageError}
                      </p>
                    ) : sourcePageText ? (
                      <div
                        ref={sourceHighlightRef}
                        style={{
                          maxWidth: "900px",
                          margin: "0 auto",
                          padding: "20px",
                          borderRadius: "8px",
                          background: "#fff",
                          color: "#1d2730",
                          fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace",
                          fontSize: "0.9rem",
                          lineHeight: 1.65,
                          whiteSpace: "pre-wrap",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {renderHighlightedText(sourcePageText, selectedSource.passage)}
                      </div>
                    ) : (
                      <p style={{ color: "#b8c5d2", textAlign: "center", padding: "24px" }}>
                        No extracted content is available for this section.
                      </p>
                    )
                  )}
                  {isPdfSource && (
                    <PdfDocument
                      key={selectedSource.document_id}
                      file={getOriginalDocumentUrl(selectedSource.document_id)}
                      options={{ withCredentials: true }}
                      onLoadSuccess={({ numPages }) => {
                        setPdfPageCount(numPages);
                        setPdfLoading(false);
                        setPdfError("");
                      }}
                      onLoadError={(error) => {
                        setPdfLoading(false);
                        setPdfError(error instanceof Error ? error.message : "Could not render this PDF.");
                      }}
                      loading={null}
                      error={null}
                      className="silvera-pdf-document"
                    >
                      <PdfPage
                        key={`${selectedSource.document_id}-${(selectedSource as AskSource & { page_number?: number | null }).page_number ?? 1}`}
                        pageNumber={(selectedSource as AskSource & { page_number?: number | null }).page_number ?? 1}
                        renderTextLayer
                        renderAnnotationLayer
                        onRenderSuccess={() => setPdfLoading(false)}
                        width={Math.max(280, Math.min(760, (typeof window !== "undefined" ? window.innerWidth : 1200) * 0.52))}
                      />
                    </PdfDocument>
                  )}
                </div>
              </div>
            </div>

            <div className="source-modal-footer">
              <span>◇ Stored and processed locally</span>
              <div className="source-modal-actions">
                <button className="source-open-original" onClick={openOriginalDocument} type="button">
                  {isPdfSource ? "Open original ↗" : "Download original ↗"}
                </button>
                <button className="source-done-button" onClick={() => setSelectedSource(null)} type="button">Done</button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
export default App;
