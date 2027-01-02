const TRUTHS = [
  "What's the most embarrassing thing you've done to get someone's attention?",
  "Who in this server would you kiss first if you had to?",
  "Have you ever had a crush on someone here? Spill.",
  "What's your type, honestly?",
  "What's the gayest thing you've ever done?",
  "What's a secret you've never told anyone online?",
  "How many people have you kissed? Be honest.",
  "What's the last thing you searched on the internet?",
  "Who here would you trust with your phone unlocked?",
  "What's the most embarrassing message you've ever sent by accident?",
  "If you had to date one person in this chat, who and why?",
  "What's something you pretend not to like but secretly love?",
];

const DARES = [
  "Send a selfie. Now.",
  "Compliment the next five people who message.",
  "Change your status to something embarrassing for an hour.",
  "Type your next three messages with your eyes closed.",
  "Send the last photo in your gallery.",
  "Reply to the next person who DMs you using only uppercase.",
  "Write a haiku about the last person who spoke.",
  "Speak only in emojis for the next five minutes.",
  "Flirt with whoever replies first.",
  "Share the last song you listened to and why.",
  "Confess your most unpopular opinion.",
  "Send a voice message singing the first song in your head.",
];

function hashString(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function percent(...parts) {
  return hashString(parts.join("|").toLowerCase()) % 101;
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function canonicalName(ctx, input) {
  const raw = String(input ?? "")
    .trim()
    .replace(/^@+/, "");
  if (!raw) return ctx.user || "you";

  const lower = raw.toLowerCase();
  const match = (ctx.users || []).find(
    (user) =>
      typeof user?.username === "string" &&
      (user.username.toLowerCase() === lower ||
        (typeof user.nickname === "string" &&
          user.nickname.toLowerCase() === lower)),
  );
  return match?.username || raw;
}

function otherName(ctx, exclude) {
  const skip = String(exclude).toLowerCase();
  const names = (ctx.users || [])
    .map((user) => user?.username)
    .filter((name) => typeof name === "string" && name.toLowerCase() !== skip);
  if (!names.length) return null;
  return names[Math.floor(Math.random() * names.length)];
}

function onLoad(addon) {
  addon.setName("Fun");

  const GAY_TIERS = [
    [0, "too suspiciously straight."],
    [15, "curious eh."],
    [40, "bi."],
    [70, "gay tier roturgit."],
    [90, "tier 'should be rotur team'."],
  ];

  const STRAIGHT_TIERS = [
    [0, "sable tier gay."],
    [15, "rmail tier gay."],
    [40, "bi."],
    [70, "mostly."],
    [90, "boring."],
  ];

  const COMPATIBLE_TIERS = [
    [0, "NO."],
    [15, "uhh wont work."],
    [40, "could work with effort."],
    [70, "interesting lol."],
    [90, "kiss already."],
  ];

  const matchTiers = (tiers, score) => {
    let flavor = tiers[0][1];
    for (const [min, text] of tiers) {
      if (score >= min) flavor = text;
    }
    return flavor;
  };

  addon.commands.register({
    name: "gay",
    description: "Rate how gay someone is.",
    options: [{ name: "user", placeholder: "who? (blank = you)", required: false }],
    run: (args, ctx) => {
      const who = canonicalName(ctx, args.user);
      const score = percent("gay", who);
      return ctx.send(
        `🏳️‍🌈 **${who}** is **${score}%** gay, ${matchTiers(GAY_TIERS, score)}`,
      );
    },
  });

  addon.commands.register({
    name: "straight",
    description: "Rate how straight someone is.",
    options: [{ name: "user", placeholder: "who? (blank = you)", required: false }],
    run: (args, ctx) => {
      const who = canonicalName(ctx, args.user);
      const score = percent("straight", who);
      return ctx.send(
        `📏 **${who}** is **${score}%** straight. ${matchTiers(STRAIGHT_TIERS, score)}`,
      );
    },
  });

  addon.commands.register({
    name: "compatible",
    description: "See how compatible two people are.",
    options: [
      { name: "user1", placeholder: "first user (blank = you)", required: false },
      { name: "user2", placeholder: "second user (blank = someone random)", required: false },
    ],
    run: (args, ctx) => {
      const a = canonicalName(ctx, args.user1);
      const b = args.user2 && args.user2.trim()
        ? canonicalName(ctx, args.user2)
        : otherName(ctx, a);
      if (!b) {
        ctx.notify?.({ icon: "warning", text: "/compatible needs two names" });
        return;
      }

      const pair = [a, b].map((name) => name.toLowerCase()).sort().join("+");
      const score = percent("compatible", pair);
      return ctx.send(
        `💞 **${a}** + **${b}** = **${score}%** compatible. ${matchTiers(COMPATIBLE_TIERS, score)}`,
      );
    },
  });

  addon.commands.register({
    name: "truth",
    description: "Get a truth question.",
    run: (args, ctx) => ctx.send(`**Truth:** ${pick(TRUTHS)}`),
  });

  addon.commands.register({
    name: "dare",
    description: "Get a dare.",
    run: (args, ctx) => ctx.send(`**Dare:** ${pick(DARES)}`),
  });

  addon.commands.register({
    name: "explode",
    description: "go boom",
    run: (args, ctx) => ctx.send(`https://gifs.originchats.com/api/gif/3YlNDGIrRjRA3SLw7YbG`),
  });

}
