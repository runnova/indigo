function onLoad(addon) {
  addon.setName("Autoresponder");
  const { saveAddonData, getAddonData } = addon.persistence;

  const persistedRules = getAddonData("rules", []);
  const rules = Array.isArray(persistedRules)
    ? persistedRules.filter(
        (rule) =>
          rule &&
          typeof rule.match === "string" &&
          typeof rule.reply === "string",
      )
    : [];

  const applyTemplates = (template, payload) => {
    const msg = payload?.message || {};
    const replacements = {
      "{from_user}": msg.user || "",
      "{message}": msg.content || "",
      "{channel}": payload?.channel || "",
      "{me}": payload?.currentUser || "",
    };

    let result = template;
    for (const [token, value] of Object.entries(replacements)) {
      result = result.split(token).join(value);
    }
    return result;
  };

  const repliedMessageIds = new Set();

  addon.registerHook("message:received", async (payload) => {
    if (!payload || payload.isSelf || !payload.message) return payload;
    const msgId = payload.message.id;
    if (msgId != null && repliedMessageIds.has(msgId)) return payload;
    const content = payload.message.content;
    if (typeof content !== "string" || !content) return payload;

    const matchesRule = (content, match) => {
      if (!match) return false;
      if (match.startsWith("/") && match.lastIndexOf("/") > 0) {
        const lastSlash = match.lastIndexOf("/");
        const pattern = match.slice(1, lastSlash);
        const flags = match.slice(lastSlash + 1);
        try {
          return new RegExp(pattern, flags).test(content);
        } catch (error) {
          console.warn(`[Autoresponder] Invalid regex "${match}":`, error);
        }
      }
      return content.toLowerCase().includes(match.toLowerCase());
    };

    for (const rule of rules) {
      if (!rule.match || !rule.reply) continue;
      if (matchesRule(content, rule.match)) {
        const replyText = applyTemplates(rule.reply, payload);
        if (replyText.trim()) {
          if (msgId != null) {
            repliedMessageIds.add(msgId);
            if (repliedMessageIds.size > 200) {
              const first = repliedMessageIds.values().next().value;
              repliedMessageIds.delete(first);
            }
          }
          try {
            await addon.messages.replyToMessage(payload.message, replyText, {
              channel: payload.channel,
            });
          } catch (error) {
            console.error("[Autoresponder] Failed to send reply:", error);
          }
        }
        break;
      }
    }

    return payload;
  });

  const ui = new addon.UIClass(addon.id);

  const matchInput = ui.createInput("match-input", {
    label: "Match string",
    placeholder: "Enter text to match...",
  });

  const replyInput = ui.createInput("reply-input", {
    label: "Reply text",
    placeholder: "e.g. Hey {from_user}, I'm away!",
  });

  const rulesList = ui.createList("rules-list", {
    label: `Autoresponders (${rules.length})`,
    items: rules,
    onRemove: (index) => {
      rules.splice(index, 1);
      saveAddonData("rules", rules);
      rulesList.setItems([...rules]);
      rulesList.label = `Autoresponders (${rules.length})`;
    },
    renderItem: (rule) => ({
      type: "text",
      content: `"${rule.match}" → "${rule.reply}"`,
    }),
  });

  const addButton = ui.createButton("add-rule-btn", {
    label: "+ Add Autoresponder",
    primary: true,
    onClick: () => {
      const match = matchInput.value?.().trim();
      const reply = replyInput.value?.().trim();
      if (!match || !reply) return;

      rules.push({ match, reply });
      saveAddonData("rules", rules);
      rulesList.setItems([...rules]);
      rulesList.label = `Autoresponders (${rules.length})`;
      matchInput.setValue("");
      replyInput.setValue("");
    },
  });

  const templateInfoText = ui.createText("template-info", {
    content:
      "Matcher:\n" +
      "• Plain text (case-insensitive substring)\n" +
      "• Regex: /pattern/flags (e.g. /^!ping$/i)\n\n" +
      "Available templates:\n" +
      "• {from_user} — Username of the message sender\n" +
      "• {message} — Content of the incoming message\n" +
      "• {channel} — Channel ID where the message was received\n" +
      "• {me} — Your current username",
  });

  const templateSection = ui.createSection("template-section", {
    title: "Template Info",
    collapsible: true,
    children: [templateInfoText],
  });

  ui.createPanel({
    title: "Autoresponder",
    description: "Automatically reply to incoming messages matching a string.",
    elements: [matchInput, replyInput, addButton, rulesList, templateSection],
  });
}
