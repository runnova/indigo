
import { createSignal, For, Show, onCleanup } from "solid-js";
import { render } from "solid-js/web";
import "./style.css";

let closeDialog = null;

const ChevronIcon = (props) => (
  <svg
    class={`tree-chevron ${props.open ? "is-open" : ""}`}
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path d="m9 18 6-6-6-6" />
  </svg>
);

const CloseIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path d="m18 6-12 12M6 6l12 12" />
  </svg>
);

const isObject = (value) =>
  value !== null && typeof value === "object";

const parseContent = (content) => {
  if (typeof content !== "string") return content;

  const trimmed = content.trim();

  if (!trimmed) return "";

  try {
    return JSON.parse(trimmed);
  } catch {
    return content;
  }
};

function TreeNode(props) {
  const [expanded, setExpanded] = createSignal(props.depth < (props.initialDepth ?? 1));

  const value = () => props.value;

  const isContainer = () => isObject(value());

  const entries = () => {
    if (Array.isArray(value())) {
      return value().map((item, index) => [index, item]);
    }

    if (isContainer()) {
      return Object.entries(value());
    }

    return [];
  };

  const isMultiline = () =>
    typeof value() === "string" && value().includes("\n");

  const type = () => {
    if (value() === null) return "null";
    if (Array.isArray(value())) return "array";
    if (typeof value() === "object") return "object";
    if (typeof value() === "string") return "string";
    if (typeof value() === "number") return "number";
    if (typeof value() === "boolean") return "boolean";
    return "other";
  };

  const displayValue = () => {
    if (value() === null) return "null";
    if (typeof value() === "string") return value();
    return String(value());
  };

  return (
    <div class="tree-node">
      <div class="tree-row">
        <Show when={isContainer() && entries().length > 0}>
          <button
            class="tree-toggle"
            onClick={() => setExpanded(!expanded())}
            aria-label={expanded() ? "Collapse node" : "Expand node"}
            aria-expanded={expanded()}
          >
            <ChevronIcon open={expanded()} />
          </button>
        </Show>

        <Show when={props.label !== undefined}>
          <span class="tree-key">{props.label}</span>
          <span class="tree-colon">:</span>
        </Show>

        <Show when={isContainer()}>
          <span class="tree-bracket">
            {type() === "array" ? "[" : "{"}
          </span>
          <Show when={!expanded()}>
            <span class="tree-summary">
              {entries().length} {entries().length === 1 ? "item" : "items"}
            </span>
            <span class="tree-bracket">
              {type() === "array" ? "]" : "}"}
            </span>
          </Show>
        </Show>

        <Show when={!isContainer() || isMultiline()}>
          <span class={`tree-value tree-${type()}`}>
            {isMultiline() ? (
              <pre>{displayValue()}</pre>
            ) : (
              displayValue()
            )}
          </span>
        </Show>
      </div>

      <Show when={isContainer() && expanded()}>
        <div class="tree-children">
          <For each={entries()}>
            {([key, child]) => (
              <TreeNode
                label={String(key)}
                value={child}
                depth={props.depth + 1}
                initialDepth={props.initialDepth}
              />
            )}
          </For>

          <div class="tree-row tree-closing">
            <span class="tree-bracket">
              {type() === "array" ? "]" : "}"}
            </span>
          </div>
        </div>
      </Show>
    </div>
  );
}

function TreeDialog(props) {
  const handleKeyDown = (event) => {
    if (event.key === "Escape") {
      props.onClose();
    }
  };

  onCleanup(() => {
    document.removeEventListener("keydown", handleKeyDown);
  });

  document.addEventListener("keydown", handleKeyDown);

  return (
    <div
      class="tree-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          props.onClose();
        }
      }}
    >
      <section
        class="tree-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tree-dialog-title"
      >
        <header class="tree-dialog-header">
          <div class="tree-dialog-heading">
            <Show when={props.headerIcon}>
              <div class="tree-dialog-icon">
                {props.headerIcon}
              </div>
            </Show>

            <h2 id="tree-dialog-title">{props.header}</h2>
          </div>

          <button
            class="tree-dialog-close"
            onClick={props.onClose}
            aria-label="Close dialog"
          >
            <CloseIcon />
          </button>
        </header>

        <main class="tree-dialog-content">
          <Show
            when={typeof props.content !== "string" || (() => {
              try {
                JSON.parse(props.content);
                return true;
              } catch {
                return false;
              }
            })()}
            fallback={
              <pre class="tree-plain-text">{props.content}</pre>
            }
          >
            <TreeNode
              value={parseContent(props.content)}
              depth={0}
              initialDepth={props.initialDepth}
            />
          </Show>
        </main>
      </section>
    </div>
  );
}

export function openTreeDialog(header, headerIcon, content, initialDepth = 1) {
  if (closeDialog) closeDialog();

  const host = document.createElement("div");
  host.className = "tree-dialog-host";
  document.body.appendChild(host);

  let dispose;

  const close = () => {
    if (closeDialog === close) closeDialog = null;
    dispose?.();
    host.remove();
  };

  closeDialog = close;

  dispose = render(
    () => (
      <TreeDialog
        header={header}
        headerIcon={headerIcon}
        content={content}
        initialDepth={initialDepth}
        onClose={close}
      />
    ),
    host
  );

  return close;
}

export function closeTreeDialog() {
  closeDialog?.();
}
