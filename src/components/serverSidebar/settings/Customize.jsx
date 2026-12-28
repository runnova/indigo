import { createSignal } from "solid-js";
import hljs from "highlight.js";
import "highlight.js/styles/atom-one-dark.css";

import { mountDomSelector } from "../../utility/Dom-selector.jsx";

function highlightCss(code) {
  if (!code) return "";
  try {
    // keep the last empty line visible when the css ends with a newline
    const source = code.endsWith("\n") ? `${code} ` : code;
    return hljs.highlight(source, { language: "css" }).value;
  } catch {
    return code.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  }
}

export default function QuickCssPanel(props) {
  const [copied, setCopied] = createSignal(false);

  let preRef;
  let textareaRef;

  const syncScroll = () => {
    if (!preRef || !textareaRef) return;
    preRef.scrollTop = textareaRef.scrollTop;
    preRef.scrollLeft = textareaRef.scrollLeft;
  };

  const copyCss = async () => {
    await navigator.clipboard.writeText(props.css());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const selectElement = () => {
    mountDomSelector({
      onSelect: (selector) => {
        const current = props.css();
        const prefix = current && !current.endsWith("\n") ? `${current}\n` : current;
        props.onInput(`${prefix}${selector} {\n  \n}\n`);
      },
      onCancel: () => {},
    });
  };

  return (
    <div class="code_block_container quickcss_container">
      <div class="code_block_header">
        <span class="code_block_language">
          <span class="code_block_language_code">CS</span>
          <span>css</span>
        </span>
        <div class="quickcss_header_actions">
          <button
            class="code_block_copy"
            onClick={selectElement}
            title="Pick an element to style"
          >
            Select element
          </button>
          <button
            class="code_block_copy"
            onClick={() => props.onInput("")}
            title="Clear all quick CSS"
          >
            Clear
          </button>
          <button class="code_block_copy" onClick={copyCss} title="Copy code">
            {copied() ? "Copied" : "Copy"}
          </button>
        </div>
      </div>

      <div class="quickcss_editor">
        <pre class="code_block_content quickcss_pre" ref={preRef} aria-hidden="true">
          <code class="hljs lang-css" innerHTML={highlightCss(props.css())} />
        </pre>
        <textarea
          ref={textareaRef}
          class="quickcss_input"
          value={props.css()}
          spellcheck={false}
          wrap="off"
          aria-label="Quick CSS"
          onInput={(e) => props.onInput(e.currentTarget.value)}
          onScroll={syncScroll}
        />
      </div>
    </div>
  );
}
