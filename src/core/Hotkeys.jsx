import { state, hasReply } from "../state.js";

const handleKeyPress = (e) => {
  const isInputFocused =
    e.target instanceof HTMLInputElement ||
    e.target instanceof HTMLTextAreaElement ||
    e.target.contentEditable === "true";

  if (isInputFocused || state.editing || hasReply()) return;

  if (
    e.key.length === 1 &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    e.key !== " "
  ) {
    const messageInput = document.querySelector(
      ".message_composer_input",
    );

    if (messageInput) {
      messageInput.focus();
      document.execCommand("insertText", false, e.key);
      e.preventDefault();
    }
  }
};

document.addEventListener("keydown", handleKeyPress);
