import { createSignal, createEffect, createMemo, For, Show } from "solid-js";
import { tempState } from "../../../state";
import { formatDateTime } from "../../../core/formatTimestamp.js";
import { notify } from "../../utility/notifications/Notifications.jsx";
import { parseMarkdown } from "../ParseMarkdown.jsx";
import { openVotersDialog } from "../../utility/votersDialog/VotersDialog.jsx";
import { HiOutlineChartBar } from "solid-icons/hi";
import "./embeds.css";

export function PollEmbed(props) {
  const pollId = () => props.poll?.id?.trim();

  const [pollData, setPollData] = createSignal(props.poll || {});
  const [voting, setVoting] = createSignal(false);

  const requestPoll = () => {
    const id = pollId();
    if (!id) return;
    tempState?.conn?.send?.({
      cmd: "poll_get",
      poll_id: id,
    });
  };

  createEffect(() => {
    const id = pollId();
    if (!id) return;
    setPollData((prev) => (prev?.id === id ? prev : props.poll || {}));
    requestPoll();
  });

  createEffect(() => {
    const event = tempState?.conn?.lastEvent?.();
    if (!event) return;

    const id = pollId();
    if (!id) return;

    if (event.error && (event.cmd === "poll_get" || event.cmd === "poll_vote")) {
      setVoting(false);
      notify({
        icon: "error",
        text: typeof event.error === "string" ? event.error : event.val || "Poll action failed",
      });
      return;
    }

    if (event.cmd === "error" && (event.val?.cmd === "poll_get" || event.val?.cmd === "poll_vote")) {
      setVoting(false);
      notify({
        icon: "error",
        text: event.val?.message || event.val?.error || "Poll action failed",
      });
      return;
    }

    if (event.cmd === "poll_get" && event.val?.id === id) {
      setVoting(false);
      setPollData(event.val);
      return;
    }

    if (event.cmd === "poll_vote" && event.val?.poll_id === id) {
      setVoting(false);
      const val = event.val;
      const me = tempState?.conn?.me?.();
      const isMe =
        me &&
        ((val.user?.id && me.id && val.user.id === me.id) ||
          (val.user?.username && me.username && val.user.username === me.username));

      setPollData((prev) => {
        const next = {
          ...prev,
          ...(val.results || {}),
          id,
        };
        if (isMe && Array.isArray(val.option_ids)) {
          next.user_votes = val.option_ids;
        }
        return next;
      });
    }
  });

  const options = createMemo(() => {
    const data = pollData();
    if (Array.isArray(data.results) && data.results.length > 0) {
      return data.results;
    }
    return (data.options || []).map((opt) => ({
      ...opt,
      votes: opt.votes ?? 0,
    }));
  });

  const totalVotes = createMemo(() => {
    const data = pollData();
    if (typeof data.total_votes === "number") return data.total_votes;
    return options().reduce((sum, o) => sum + (o.votes || 0), 0);
  });

  const userVotes = createMemo(() => {
    const data = pollData();
    if (Array.isArray(data.user_votes)) return data.user_votes;
    return options()
      .filter((o) => o.voted)
      .map((o) => o.id);
  });

  function handleVote(optionId) {
    const id = pollId();
    if (!id || pollData().ended || voting()) return;

    const conn = tempState?.conn;
    if (!conn?.send) {
      notify({ icon: "error", text: "Not connected to server" });
      return;
    }

    setVoting(true);
    const isSelected = userVotes().includes(optionId);
    if (!pollData().allow_multiselect && isSelected) {
      conn.send({
        cmd: "poll_vote",
        poll_id: id,
        option_ids: [],
      });
    } else {
      conn.send({
        cmd: "poll_vote",
        poll_id: id,
        option_id: optionId,
      });
    }
  }

  function showVoters(initialOptionId) {
    if (!pollId()) return;
    requestPoll();
    openVotersDialog({
      header: pollData().question || "Poll",
      headerIcon: <HiOutlineChartBar />,
      initialKey: initialOptionId ?? options()[0]?.id,
      getItems: () =>
        options().map((opt) => ({
          key: String(opt.id),
          emoji: opt.emoji || null,
          label: opt.text,
          count: opt.votes ?? 0,
          voters: Array.isArray(opt.voters) ? opt.voters : [],
        })),
      emptyText: "No votes yet",
    });
  }

  return (
    <div
      class="poll_embed"
      on:contextmenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const optionEl = e.target?.closest?.(".poll_option");
        showVoters(optionEl?.dataset?.optionId ?? null);
      }}
    >
      <div class="poll_header">
        <div class="poll_question">{pollData().question || "Poll"}</div>
        <div class="poll_badges">
          <Show when={pollData().allow_multiselect}>
            <span class="poll_badge">Multiple choice</span>
          </Show>
          <Show when={pollData().ended}>
            <span class="poll_badge poll_badge_ended">Ended</span>
          </Show>
        </div>
      </div>

      <div class="poll_options">
        <For each={options()}>
          {(opt) => {
            const votes = () => opt.votes ?? 0;
            const pct = () => {
              const total = totalVotes();
              return total > 0 ? Math.round((votes() / total) * 100) : 0;
            };
            const selected = () => userVotes().includes(opt.id);

            return (
              <button
                type="button"
                class={`poll_option${selected() ? " selected" : ""}${pollData().ended ? " ended" : ""}`}
                data-option-id={opt.id}
                disabled={Boolean(pollData().ended)}
                onClick={() => handleVote(opt.id)}
              >
                <div class="poll_option_bar" style={{ width: `${pct()}%` }} />
                <div class="poll_option_content">
                  <span class="poll_option_label">
                    <Show when={opt.emoji}>
                      <span class="poll_option_emoji">{parseMarkdown(opt.emoji)}</span>
                    </Show>
                    <span>{opt.text}</span>
                  </span>
                  <span class="poll_option_stats">
                    <Show when={selected()}>
                      <span class="poll_option_check">✓</span>
                    </Show>
                    <span>{votes()}</span>
                    <span class="poll_option_pct">({pct()}%)</span>
                  </span>
                </div>
              </button>
            );
          }}
        </For>
      </div>

      <div class="poll_footer">
        <span class="poll_footer_votes">
          <span>
            {totalVotes()} {totalVotes() === 1 ? "vote" : "votes"}
          </span>
          <Show when={totalVotes() > 0}>
            <button
              type="button"
              class="poll_show_voters"
              onClick={() => showVoters(null)}
            >
              Show voters
            </button>
          </Show>
        </span>
        <Show when={pollData().expires_at && !pollData().ended}>
          <span>
            Ends {formatDateTime(pollData().expires_at * 1000)}
          </span>
        </Show>
      </div>
    </div>
  );
}
