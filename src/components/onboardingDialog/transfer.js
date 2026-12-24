// Copy servers/folders out of an originchats.com account through its transfer
// page. The page runs in a popup and talks to us with postMessage.
const TRANSFER_URL = "https://originchats.com/transfer";

export function importFromOriginChats(parts) {
  const { origin } = new URL(TRANSFER_URL);
  const popup = window.open(
    TRANSFER_URL,
    "originchats-transfer",
    "popup,width=480,height=640",
  );

  if (!popup) return Promise.reject(new Error("The popup was blocked"));

  return new Promise((resolve, reject) => {
    const finish = (settle, value) => {
      window.removeEventListener("message", onMessage);
      clearInterval(closedCheck);
      settle(value);
    };

    const onMessage = (event) => {
      if (event.source !== popup || event.origin !== origin) return;

      if (event.data?.type === "originchats-transfer-ready") {
        popup.postMessage({ type: "originchats-transfer-request", parts }, origin);
      }

      if (event.data?.type === "originchats-transfer-result") {
        const { file, error } = event.data;

        if (file) finish(resolve, file);
        else finish(reject, new Error(error));
      }
    };

    // Closing the popup is a no. The wait lets a result sent just before it
    // closed arrive.
    const closedCheck = setInterval(() => {
      if (popup.closed) {
        setTimeout(() => finish(reject, new Error("denied")), 200);
      }
    }, 500);

    window.addEventListener("message", onMessage);
  });
}
