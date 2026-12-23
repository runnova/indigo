import { createStore } from "solid-js/store";
import { state } from "../../App";
import { connections, fetchRoturValidator } from "../../core/server_connection";
import { encryptFile, isEncryptedServer } from "../../core/e2ee.js";

export const [attachments, setAttachments] = createStore([]);

export function updateAttachment(id, patch) {
  setAttachments(
    a => a.id === id,
    attachment => ({
      ...attachment,
      ...patch
    })
  );
}

function revokePreview(attachment) {
  if (attachment?.preview) URL.revokeObjectURL(attachment.preview);
}

export function removeAttachment(id) {
  revokePreview(attachments.find(a => a.id === id));
  setAttachments(prev => prev.filter(a => a.id !== id));
}

export function clearAttachments(target) {
  attachments.forEach(a => {
    if (target === undefined || a.target === target) revokePreview(a);
  });
  setAttachments(prev => prev.filter(a => target !== undefined && a.target !== target));
}

/** Uploads a file to a server as it is, and gives back the server's record of it. */
export async function uploadFile(file, src, channel, onProgress) {
  const validatorKey = connections.get(src)?.state.serverInfo?.validator_key;
  if (!validatorKey) throw new Error("Server has no validator_key (handshake not complete?)");

  const validator = await fetchRoturValidator(validatorKey).catch((err) => {
    throw new Error(`Validator fetch failed: ${err.message}`);
  });

  const form = new FormData();
  form.append("validator_key", validatorKey);
  form.append("validator", validator);
  form.append("file", file);
  form.append("name", file.name);
  form.append("mime_type", file.type);
  form.append("channel", channel);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `https://${src}/attachments/upload`);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
    };

    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`Upload failed (${xhr.status})`));
        return;
      }
      try {
        // _file is this client's own note of how a file was encrypted, never the server's to say
        const { _file, ...attachment } = JSON.parse(xhr.responseText).attachment ?? {};
        if (!attachment.url) throw new Error("no attachment");
        resolve(attachment);
      } catch {
        reject(new Error("Upload failed (bad response)"));
      }
    };

    xhr.onerror = () => reject(new Error("Upload failed"));
    xhr.send(form);
  });
}

async function uploadAttachment(id, file, serverSrc, channel) {
  const src = serverSrc ?? state.current?.server?.src;
  const ch = channel ?? state.current.channel;

  try {
    if (!src) throw new Error("No active server to upload to");
    const connection = connections.get(src);
    if (!connection) throw new Error("Not connected to server");

    const upload = (f) => uploadFile(f, src, ch, (progress) => updateAttachment(id, { progress }));
    const serverAttachment = isEncryptedServer(src)
      ? await encryptFile(file, upload, connection.state.serverInfo?.attachments?.max_size)
      : await upload(file);

    updateAttachment(id, { uploaded: true, progress: 100, serverAttachment });
  } catch (err) {
    updateAttachment(id, { error: err.message });
  }
}

export function queueAttachment(file, serverSrc, channel, threadId) {
  const id = crypto.randomUUID();
  const src = serverSrc ?? state.current?.server?.src;
  const ch = channel ?? state.current.channel;

  setAttachments(a => [
    ...a,
    {
      id,
      file,
      name: file.name || `pasted-image-${Date.now()}.png`,
      mimeType: file.type,
      preview: file.type.startsWith("image/")
        ? URL.createObjectURL(file)
        : null,
      progress: 0,
      uploaded: false,
      error: null,
      // the message it was picked for, so another pane's composer leaves it alone
      target: `${src}|${ch}|${threadId ?? ""}`,
    }
  ]);

  uploadAttachment(id, file, src, ch);

  return id;
}

export async function fileFromDataURI(dataURI, filename = `image-${Date.now()}.png`) {
  const res = await fetch(dataURI);
  const blob = await res.blob();
  return new File([blob], filename, { type: blob.type });
}

export async function addAttachment(fileOrDataURI, serverSrc, channel, threadId) {
  const file =
    typeof fileOrDataURI === "string"
      ? await fileFromDataURI(fileOrDataURI)
      : fileOrDataURI;

  return queueAttachment(file, serverSrc, channel, threadId);
}

export function installGlobalPasteListener() {
  const handler = async (e) => {
    const items = [...(e.clipboardData?.items || [])];

    for (const item of items) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) await addAttachment(file);
      }
    }
  };

  document.addEventListener("paste", handler);

  return () => document.removeEventListener("paste", handler);
}
