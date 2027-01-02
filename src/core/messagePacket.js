import { inspectMessageSignature, signingServerUrl } from "./useMessageSigning.js";

const packetResults = {
  verified: "Valid",
  invalid: "Doesn't match",
  unsigned: "Not signed",
  "not-needed": "Not signed",
  unavailable: "Couldn't be checked",
};

const packetFields = (fields) =>
  Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined && value !== null && value !== ""),
  );

export async function messagePacketDetail(msg, serverSrc, channel, thread) {
  const source = msg.e2ee?.source;
  const wire = msg.sealed
    ? {
        ...msg,
        content: msg.sealed,
        attachments: (source?.attachments ?? msg.attachments ?? []).map(({ _file, ...file }) => file),
      }
    : msg;
  const detail = await inspectMessageSignature(wire, serverSrc, channel, thread).catch(() => ({
    status: "unavailable",
    app: null,
  }));
  const app = detail.app;
  const signed = !!(msg.signature || msg.certificate);

  return {
    Message: packetFields({
      "Message ID": msg.id,
      Author: msg.user,
      "Author ID": msg.author_id,
      Server: signingServerUrl(serverSrc),
      Channel: channel,
      "Thread ID": thread,
      "Reply to": msg.reply_to?.id ?? msg.reply?.id,
      "Webhook ID": msg.webhook?.id,
      "Sent at": msg.timestamp,
      "Edited at": msg.edited_at,
      "Edited by": msg.edited_by,
    }),
    Signature: signed
      ? packetFields({
          Result: packetResults[detail.status] ?? detail.status,
          App: app?.name,
          "App ID": app?.id,
          "Official app": app ? (app.official ? "Yes" : "No") : undefined,
          Format: msg.certificate ? "originchats.message.v2" : "originchats.message.v1",
          Algorithm: app ? app.algorithm.replace("+", " + ") : undefined,
          "Key status": app ? (app.revocation === "checked" ? "Still in use" : "Unknown") : undefined,
          "Signed at": msg.signed_at,
          "Key ID": msg.key_id,
          Signature: msg.signature,
          Certificate: msg.certificate,
          Payload: msg.signed_payload,
        })
      : packetFields({ Result: "Not signed" }),
    Packet: msg,
  };
}

