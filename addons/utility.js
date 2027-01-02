const UNIT_MS = { s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000 };
const SLOT_RE = /(\d+(?:\.\d+)?)\s*([smhdw])/gi;
const GRACE_MS = 15 * 60 * 1000;
const RETRY_MS = 60 * 1000;
const MAX_ATTEMPTS = 3;
const MAX_TIMEOUT = 2147483647;
const DEFAULT_AFK_MESSAGE =
  "I'm away right now ({reason}). I'll get to your message when I'm back.";
const AFK_COOLDOWN_MS = 60 * 1000;

function parseDelay(input) {
  const raw = String(input ?? "")
    .trim()
    .toLowerCase();
  if (!raw) return null;

  const clock = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (clock) {
    const hours = Number(clock[1]);
    const minutes = Number(clock[2]);
    if (hours > 23 || minutes > 59) return null;
    const at = new Date();
    at.setHours(hours, minutes, 0, 0);
    if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 1);
    return at.getTime() - Date.now();
  }

  if (raw.replace(SLOT_RE, "").trim()) return null;

  let total = 0;
  for (const [, amount, unit] of raw.matchAll(SLOT_RE)) {
    total += Number(amount) * UNIT_MS[unit];
  }
  return total > 0 ? Math.round(total) : null;
}

function formatSpan(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  if (total < 60) return `${total}s`;

  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;

  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  if (seconds && !days && parts.length < 2) parts.push(`${seconds}s`);
  return parts.slice(0, 2).join(" ") || "0s";
}

function formatDue(ts) {
  return new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function onLoad(addon) {
  addon.setName("Utility");
  const { saveAddonData, getAddonData } = addon.persistence;

  const notify = (text, icon = "info", duration) =>
    addon.notify({ icon, text, ...(duration ? { duration } : {}) });

  // texts this addon is sending itself, so they don't count as "you're back"
  const quietSends = new Map();
  const quiet = (text) => {
    if (!text) return () => {};
    quietSends.set(text, (quietSends.get(text) ?? 0) + 1);
    return () => {
      const left = (quietSends.get(text) ?? 1) - 1;
      if (left > 0) quietSends.set(text, left);
      else quietSends.delete(text);
    };
  };

  // ---------- send later ----------

  function loadQueue() {
    const saved = getAddonData("scheduled", []);
    if (!Array.isArray(saved)) return [];
    return saved
      .filter(
        (item) =>
          item &&
          Number.isInteger(item.id) &&
          item.id > 0 &&
          typeof item.content === "string" &&
          item.content.trim() &&
          typeof item.channel === "string" &&
          item.channel &&
          typeof item.src === "string" &&
          item.src &&
          Number.isFinite(item.dueAt),
      )
      .map((item) => ({
        id: item.id,
        content: item.content.trim(),
        src: item.src,
        channel: item.channel,
        threadId:
          typeof item.threadId === "string" && item.threadId
            ? item.threadId
            : null,
        dueAt: item.dueAt,
        attempts: Number(item.attempts) || 0,
      }));
  }

  const queue = loadQueue();
  const timers = new Map();
  const delivering = new Set();
  let queueList = null;

  let nextId = Number(getAddonData("nextId", 1)) || 1;
  for (const item of queue) nextId = Math.max(nextId, item.id + 1);

  const saveQueue = () => saveAddonData("scheduled", queue);

  function refreshList() {
    if (!queueList) return;
    queueList.label = `Scheduled (${queue.length})`;
    queueList.setItems([...queue]);
  }

  function clearTimer(id) {
    const timer = timers.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.delete(id);
    }
  }

  function arm(item) {
    clearTimer(item.id);
    const delay = item.dueAt - Date.now();
    if (delay > MAX_TIMEOUT) {
      timers.set(
        item.id,
        setTimeout(() => arm(item), MAX_TIMEOUT),
      );
      return;
    }
    timers.set(
      item.id,
      setTimeout(() => {
        void deliver(item.id);
      }, Math.max(0, delay)),
    );
  }

  function removeFromQueue(id) {
    const index = queue.findIndex((item) => item.id === id);
    if (index === -1) return null;
    const [removed] = queue.splice(index, 1);
    clearTimer(id);
    saveQueue();
    return removed;
  }

  function clearQueue() {
    for (const item of queue) clearTimer(item.id);
    const count = queue.length;
    queue.length = 0;
    saveQueue();
    return count;
  }

  function schedule({ content, src, channel, threadId = null, dueAt }) {
    const item = {
      id: nextId++,
      content: String(content).trim(),
      src,
      channel,
      threadId: threadId || null,
      dueAt,
      attempts: 0,
    };
    queue.push(item);
    saveAddonData("nextId", nextId);
    saveQueue();
    arm(item);
    refreshList();
    return item;
  }

  async function deliver(id) {
    if (delivering.has(id)) return;
    const item = queue.find((entry) => entry.id === id);
    if (!item) {
      clearTimer(id);
      return;
    }
    if (item.dueAt > Date.now()) {
      arm(item);
      return;
    }

    delivering.add(id);
    clearTimer(id);
    const doneQuiet = quiet(item.content);
    try {
      await addon.messages.sendMessage(item.content, {
        src: item.src,
        channel: item.channel,
        threadId: item.threadId,
      });
      removeFromQueue(item.id);
      refreshList();
      notify(`Sent scheduled message #${item.id} in #${item.channel}`, "success");
    } catch (error) {
      console.error("[Utility] Scheduled message failed:", error);
      item.attempts += 1;
      if (item.attempts < MAX_ATTEMPTS) {
        item.dueAt = Date.now() + RETRY_MS;
        saveQueue();
        arm(item);
        refreshList();
      } else {
        removeFromQueue(item.id);
        refreshList();
        notify(
          `Scheduled message #${item.id} failed ${MAX_ATTEMPTS} times and was dropped: ${
            error?.message ?? "send failed"
          }`,
          "error",
        );
      }
    } finally {
      doneQuiet();
      delivering.delete(id);
    }
  }

  function sweep() {
    const now = Date.now();
    for (const item of [...queue]) {
      if (item.dueAt > now) {
        if (!timers.has(item.id)) arm(item);
        continue;
      }
      if (now - item.dueAt > GRACE_MS) {
        removeFromQueue(item.id);
        refreshList();
        notify(
          `Dropped scheduled message #${item.id}, it was due ${formatSpan(
            now - item.dueAt,
          )} ago while Indigo was closed`,
          "warning",
        );
        continue;
      }
      void deliver(item.id);
    }
  }

  const sweepTimer = setInterval(sweep, 30000);
  const firstSweep = setTimeout(sweep, 1500);

  // ---------- afk ----------

  function loadAfk() {
    const saved = getAddonData("afk", null);
    if (!saved || typeof saved !== "object" || typeof saved.since !== "number") {
      return null;
    }
    return {
      reason: typeof saved.reason === "string" ? saved.reason : "",
      since: saved.since,
      replied: Array.isArray(saved.replied)
        ? saved.replied.filter((name) => typeof name === "string")
        : [],
      lastReplyAt: Number.isFinite(saved.lastReplyAt) ? saved.lastReplyAt : 0,
    };
  }

  let afk = loadAfk();
  let afkMessage = getAddonData("afkMessage", DEFAULT_AFK_MESSAGE);
  if (typeof afkMessage !== "string" || !afkMessage.trim()) {
    afkMessage = DEFAULT_AFK_MESSAGE;
  }
  let afkStateText = null;

  const saveAfk = () => saveAddonData("afk", afk);

  function afkLine() {
    if (!afk) return "Not AFK.";
    const who = afk.replied.length;
    return `AFK since ${formatDue(afk.since)}${
      afk.reason ? ` · ${afk.reason}` : ""
    } · replied to ${who} ${who === 1 ? "person" : "people"}`;
  }

  function refreshAfkState() {
    afkStateText?.setContent?.(afkLine());
  }

  function goAfk(reason) {
    afk = {
      reason: String(reason ?? "")
        .trim()
        .slice(0, 200),
      since: Date.now(),
      replied: [],
      lastReplyAt: 0,
    };
    saveAfk();
    refreshAfkState();
    return afk;
  }

  function backFromAfk() {
    if (!afk) return false;
    afk = null;
    saveAfk();
    refreshAfkState();
    return true;
  }

  function renderAfkReply(payload) {
    const template = (afkMessage || "").trim() || DEFAULT_AFK_MESSAGE;
    const values = {
      "{reason}": afk?.reason || "away",
      "{from_user}": payload?.message?.user || "there",
      "{me}": payload?.currentUser || "",
    };
    let text = template;
    for (const [token, value] of Object.entries(values)) {
      text = text.split(token).join(value);
    }
    return text.trim();
  }

  addon.registerHook("message:before-send", (messageData) => {
    if (!afk || !messageData) return messageData;
    const content =
      typeof messageData.content === "string" ? messageData.content : "";
    if (content && (quietSends.get(content) ?? 0) > 0) return messageData;

    afk = null;
    saveAfk();
    refreshAfkState();
    notify("AFK cleared: you're back", "success");
    return messageData;
  });

  addon.registerHook("message:received", async (payload) => {
    if (!afk || !payload || payload.isSelf) return payload;
    const message = payload.message;
    if (!message) return payload;

    const sender = String(message.user ?? "")
      .trim()
      .toLowerCase();
    const me = String(payload.currentUser ?? "")
      .trim()
      .toLowerCase();
    if (!sender || sender === me || afk.replied.includes(sender)) {
      return payload;
    }

    // one reply a minute at most, so a mass ping doesn't turn into a flood
    const now = Date.now();
    if (now - (afk.lastReplyAt ?? 0) < AFK_COOLDOWN_MS) return payload;

    const text = renderAfkReply(payload);
    if (!text) return payload;

    const session = afk;
    const previousReplyAt = session.lastReplyAt ?? 0;
    session.replied.push(sender);
    session.lastReplyAt = now;
    saveAfk();
    refreshAfkState();

    const doneQuiet = quiet(text);
    try {
      await addon.messages.replyToMessage(message, text, {
        channel: payload.channel ?? message.channel,
        threadId: message.thread_id ?? null,
      });
    } catch (error) {
      console.error("[Utility] AFK reply failed:", error);
      if (afk === session) {
        session.replied = session.replied.filter((name) => name !== sender);
        session.lastReplyAt = previousReplyAt;
        saveAfk();
        refreshAfkState();
      }
    } finally {
      doneQuiet();
    }

    return payload;
  });

  // ---------- status ----------

  let statusTextEl = null;

  function statusLine() {
    const live = addon.status?.get?.() ?? {};
    const text = live.status ? `"${live.status}"` : "no text";
    return `Now: ${text} · ${live.presence ?? "online"}`;
  }

  function refreshStatusLine() {
    statusTextEl?.setContent?.(statusLine());
  }

  async function applyStatus(text, presenceInput = "") {
    const presence = String(presenceInput ?? "")
      .trim()
      .toLowerCase();
    const allowed = addon.status?.presenceOptions?.() ?? [];
    if (presence && allowed.length && !allowed.includes(presence)) {
      throw new Error(`presence has to be one of: ${allowed.join(", ")}`);
    }

    const patch = {
      status: String(text ?? "")
        .trim()
        .slice(0, 128),
    };
    if (presence) patch.presence = presence;

    await addon.status.set(patch);
    refreshStatusLine();
    return patch;
  }

  const describeStatus = (patch) =>
    `Status set${patch.status ? `: "${patch.status}"` : " to empty"}${
      patch.presence ? ` · ${patch.presence}` : ""
    }`;

  // ---------- commands ----------

  addon.commands.register({
    name: "later",
    description: "Send a message later in this channel.",
    options: [
      { name: "when", placeholder: "10m, 2h, 1h30m or 18:30" },
      { name: "message", placeholder: "what to send" },
    ],
    run: (args, ctx) => {
      const delay = parseDelay(args.when);
      if (delay == null) {
        ctx.notify?.({
          icon: "warning",
          text: "/later when: try 10m, 2h, 1h30m or 18:30",
        });
        return;
      }
      const content = String(args.message ?? "").trim();
      if (!content) {
        ctx.notify?.({ icon: "warning", text: "/later needs a message" });
        return;
      }
      if (!ctx.channel || !ctx.src) {
        ctx.notify?.({ icon: "warning", text: "/later needs an open channel" });
        return;
      }

      const item = schedule({
        content,
        src: ctx.src,
        channel: ctx.channel,
        threadId: ctx.threadId ?? null,
        dueAt: Date.now() + Math.max(1000, delay),
      });
      ctx.notify?.({
        icon: "success",
        text: `#${item.id} will send in ${formatSpan(delay)} (${formatDue(
          item.dueAt,
        )})`,
      });
    },
  });

  addon.commands.register({
    name: "laterlist",
    description: "List messages scheduled to go out later.",
    run: (args, ctx) => {
      if (!queue.length) {
        ctx.notify?.({ icon: "info", text: "Nothing is scheduled." });
        return;
      }
      const sorted = [...queue].sort((a, b) => a.dueAt - b.dueAt);
      for (const item of sorted.slice(0, 5)) {
        ctx.notify?.({
          icon: "info",
          text: `#${item.id} in ${formatSpan(
            item.dueAt - Date.now(),
          )} (#${item.channel}): ${item.content}`,
        });
      }
      if (sorted.length > 5) {
        ctx.notify?.({
          icon: "info",
          text: `...and ${sorted.length - 5} more, see Settings > Addons.`,
        });
      }
    },
  });

  addon.commands.register({
    name: "latercancel",
    description: "Cancel a scheduled message by id, or all of them.",
    options: [{ name: "id", placeholder: "id from /laterlist, or all" }],
    run: (args, ctx) => {
      const raw = String(args.id ?? "").trim();
      if (/^(all|\*)$/i.test(raw)) {
        const count = clearQueue();
        refreshList();
        ctx.notify?.({
          icon: count ? "success" : "info",
          text: count
            ? `Cancelled ${count} scheduled message${count === 1 ? "" : "s"}`
            : "Nothing was scheduled.",
        });
        return;
      }

      const id = Number(raw.replace(/^#/, ""));
      const removed =
        Number.isInteger(id) && id > 0 ? removeFromQueue(id) : null;
      refreshList();
      if (!removed) {
        ctx.notify?.({
          icon: "warning",
          text: "/latercancel needs an id from /laterlist, or all",
        });
        return;
      }
      ctx.notify?.({
        icon: "success",
        text: `Cancelled scheduled message #${removed.id}`,
      });
    },
  });

  addon.commands.register({
    name: "afk",
    description: "Auto-reply to pings, at most once a minute, until you send something.",
    options: [
      { name: "reason", placeholder: "why you're away (optional)", required: false },
    ],
    run: (args, ctx) => {
      const reason = String(args.reason ?? "").trim();
      goAfk(reason);
      ctx.notify?.({
        icon: "success",
        text: reason
          ? `AFK: ${reason}`
          : "AFK on: replies once per person, one a minute at most.",
      });
    },
  });

  addon.commands.register({
    name: "back",
    description: "Turn AFK off.",
    run: (args, ctx) => {
      if (!backFromAfk()) {
        ctx.notify?.({ icon: "info", text: "You're not AFK." });
        return;
      }
      ctx.notify?.({ icon: "success", text: "AFK cleared." });
    },
  });

  addon.commands.register({
    name: "setstatus",
    description: "Set your Rotur status text and presence.",
    options: [
      { name: "status", placeholder: "status text ( - clears it )", required: false },
      {
        name: "presence",
        placeholder: "online, idle, dnd or invisible (optional)",
        required: false,
      },
    ],
    run: async (args, ctx) => {
      const raw = String(args.status ?? "").trim();
      const presence = String(args.presence ?? "").trim();
      const status = /^(?:-|clear|none)$/i.test(raw) ? "" : raw;

      if (!status && !presence) {
        ctx.notify?.({
          icon: "warning",
          text: "/setstatus needs a status text or a presence ( - clears the text )",
        });
        return;
      }

      try {
        const patch = await applyStatus(status, presence);
        ctx.notify?.({ icon: "success", text: describeStatus(patch) });
      } catch (error) {
        ctx.notify?.({
          icon: "error",
          text: `Couldn't set status: ${error?.message ?? "failed"}`,
        });
      }
    },
  });

  // ---------- settings panel ----------

  const ui = new addon.UIClass(addon.id);

  const whenInput = ui.createInput("later-when", {
    label: "When (from now, or a clock time)",
    placeholder: "10m, 2h, 1h30m or 18:30",
  });

  const messageInput = ui.createInput("later-message", {
    label: "Message",
    placeholder: "what to send in the channel you're looking at",
  });

  queueList = ui.createList("later-queue", {
    label: `Scheduled (${queue.length})`,
    items: [...queue],
    onRemove: (_index, item) => {
      if (!item || item.id == null) return;
      const removed = removeFromQueue(item.id);
      if (!removed) return;
      queueList.label = `Scheduled (${queue.length})`;
      notify(`Cancelled scheduled message #${removed.id}`, "info");
    },
    renderItem: (item) => ({
      type: "text",
      content: `#${item.id} · ${formatDue(item.dueAt)} (in ${formatSpan(
        item.dueAt - Date.now(),
      )}) · #${item.channel}: ${item.content}`,
    }),
  });

  const scheduleButton = ui.createButton("later-add", {
    label: "Schedule",
    primary: true,
    onClick: () => {
      const delay = parseDelay(whenInput.value());
      if (delay == null) {
        notify("When: try 10m, 2h, 1h30m or 18:30", "warning");
        return;
      }
      const content = messageInput.value().trim();
      if (!content) {
        notify("Write the message to send later", "warning");
        return;
      }
      const target = addon.messages.current?.() ?? {};
      if (!target.channel || !target.src) {
        notify("Open the channel you want to send in first", "warning");
        return;
      }

      const item = schedule({
        content,
        src: target.src,
        channel: target.channel,
        threadId: target.threadId ?? null,
        dueAt: Date.now() + Math.max(1000, delay),
      });
      whenInput.setValue("");
      messageInput.setValue("");
      notify(
        `#${item.id} will send in ${formatSpan(delay)} (${formatDue(
          item.dueAt,
        )})`,
        "success",
      );
    },
  });

  afkStateText = ui.createText("afk-state", { content: afkLine() });

  const reasonInput = ui.createInput("afk-reason", {
    label: "AFK reason",
    placeholder: "in a meeting",
  });

  const templateInput = ui.createInput("afk-template", {
    label: "AFK reply",
    placeholder: DEFAULT_AFK_MESSAGE,
    value: afkMessage === DEFAULT_AFK_MESSAGE ? "" : afkMessage,
    onChange: (value) => {
      afkMessage = value.trim() || DEFAULT_AFK_MESSAGE;
      saveAddonData("afkMessage", afkMessage);
    },
  });

  const afkButton = ui.createButton("afk-go", {
    label: "Go AFK",
    primary: true,
    onClick: () => {
      const reason = reasonInput.value().trim();
      goAfk(reason);
      notify(reason ? `AFK: ${reason}` : "AFK on", "success");
    },
  });

  const backButton = ui.createButton("afk-back", {
    label: "I'm back",
    onClick: () => {
      if (!backFromAfk()) {
        notify("You're not AFK", "info");
        return;
      }
      notify("AFK cleared", "success");
    },
  });

  statusTextEl = ui.createText("status-current", { content: statusLine() });

  const statusInput = ui.createInput("status-text", {
    label: "Status text",
    placeholder: "blank clears it",
  });

  const presenceInput = ui.createInput("status-presence", {
    label: "Presence",
    placeholder: (addon.status?.presenceOptions?.() ?? []).join(", "),
  });

  const statusButton = ui.createButton("status-set", {
    label: "Set status",
    primary: true,
    onClick: async () => {
      try {
        const patch = await applyStatus(
          statusInput.value(),
          presenceInput.value(),
        );
        notify(describeStatus(patch), "success");
      } catch (error) {
        notify(`Couldn't set status: ${error?.message ?? "failed"}`, "error");
      }
    },
  });

  const helpText = ui.createText("utility-help", {
    content:
      "/later when message · /laterlist · /latercancel id|all · /afk reason (once per person, one a minute at most) · /back · /setstatus text presence",
  });

  ui.createPanel({
    title: "Utility",
    description: "Messages on a timer, an AFK auto-reply and status changes.",
    elements: [
      ui.createSection("utility-later", {
        title: "Send later",
        children: [whenInput, messageInput, scheduleButton, queueList],
      }),
      ui.createSection("utility-afk", {
        title: "AFK",
        collapsible: true,
        children: [
          afkStateText,
          reasonInput,
          afkButton,
          backButton,
          templateInput,
        ],
      }),
      ui.createSection("utility-status", {
        title: "Status",
        collapsible: true,
        children: [statusTextEl, statusInput, presenceInput, statusButton],
      }),
      ui.createSection("utility-help", {
        title: "Commands",
        collapsible: true,
        children: [helpText],
      }),
    ],
  });

  addon.onUnload(() => {
    clearInterval(sweepTimer);
    clearTimeout(firstSweep);
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
  });

  return {
    parseDelay,
    formatSpan,
    schedule,
    pending: () => queue.map((item) => ({ ...item })),
    goAfk,
    backFromAfk,
    afk: () => afk,
    applyStatus,
  };
}
