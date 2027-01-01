function onLoad(addon) {
  addon.setName("Send with alias");

  addon.commands.register({
    name: "sendwithalias",
    description: "Send a message under a custom name and avatar.",
    options: [
      { name: "name", placeholder: "display name to send as" },
      { name: "pfp_url", placeholder: "avatar url (blank = default)", required: false },
      { name: "content", placeholder: "message to send" },
    ],
    run: (args, ctx) => {
      const name = String(args.name ?? "").trim();
      const pfp = String(args.pfp_url ?? "").trim();
      const content = String(args.content ?? "").trim();

      if (!name) {
        return ctx.notify?.({
          icon: "warning",
          text: "/sendwithalias needs a name",
        });
      }
      if (pfp && !/^https?:\/\//i.test(pfp)) {
        return ctx.notify?.({
          icon: "warning",
          text: "/sendwithalias pfp_url has to be an http(s) url",
        });
      }
      if (!content) {
        return ctx.notify?.({
          icon: "warning",
          text: "/sendwithalias needs a message",
        });
      }

      return ctx.send(content, {
        alias: { name, ...(pfp ? { avatar: pfp } : {}) },
      });
    },
  });
}
