import { render } from "solid-js/web";
import { createSignal, onMount } from "solid-js";
import { HiOutlineXMark } from "solid-icons/hi";
import "./dialogs.css";

const ents = (o) => o.map((x) => Object.entries(x)[0]);

const args = (a, b) =>
  a && typeof a == "object"
    ? a
    : b === undefined
      ? { description: a }
      : { title: a, description: b };

const OKC = [{ ok: "OK" }, { cancel: "Cancel" }];

const Dialog = (props) => {
  let dialog;
  let input;
  let select;
  let check;
  let ok;

  const end = (value) => {
    props.resolve(
      props.checkbox && value != null
        ? {
            ...(typeof value === "object" ? value : { option: value }),
            checked: !!check?.checked,
          }
        : value,
    );
    dialog.close();
  };

  const o = () => ents(props.options);

  const button = (label, fn, primary) => (
    <button
      ref={primary ? ok : undefined}
      type="button"
      classList={{ pos: !!primary }}
      onClick={fn}
    >
      {label}
    </button>
  );

  onMount(() => {
    dialog.showModal();
    (input || select || ok)?.focus();
  });

  return (
    <dialog
      ref={dialog}
      class="dlg"
      onClick={(e) => e.target === dialog && end(null)}
      onCancel={(e) => {
        e.preventDefault();
        end(null);
      }}
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          ok?.click();
        }}
      >
        {props.title && <h3>{props.title}</h3>}
        {props.description != null && <p>{props.description}</p>}

        {props.checkbox && (
          <label class="dlg_check">
            <input
              type="checkbox"
              ref={check}
              checked={props.checkbox.checked}
            />
            <span>{props.checkbox.label}</span>
          </label>
        )}

        {props.field && <input ref={input} {...props.field} />}

        <footer>
          {props.pick && (
            <select ref={select}>
              {o().map(([key, label]) => (
                <option value={key}>{label}</option>
              ))}
            </select>
          )}
          {props.pick
            ? [
                button("OK", () => end(select.value), true),
                button("Cancel", () => end(null)),
              ]
            : o().map(([key, label], index) =>
                button(
                  label,
                  () =>
                    end(
                      input
                        ? { option: key, value: input.value }
                        : key,
                    ),
                  !index,
                ),
              )}
        </footer>

        <button
          type="button"
          class="x"
          title="Close"
          aria-label="Close"
          onClick={() => end(null)}
        >
          <HiOutlineXMark />
        </button>
      </form>
    </dialog>
  );
};

const show = (props) =>
  new Promise((resolve) => {
    const root = document.createElement("div");
    document.body.append(root);

    render(
      () => (
        <Dialog
          {...props}
          resolve={(value) => {
            resolve(value);
            root.remove();
          }}
        />
      ),
      root,
    );
  });

window.alert = (a, b) =>
  show({ ...args(a, b), options: [{ ok: "OK" }] }).then(() => {});

window.confirm = (a, b) => {
  const o = args(a, b);
  return show({
    ...o,
    options: o.options ?? OKC,
    pick: o.options?.length > 3,
  }).then((r) => {
    if (!r) return false;

    if (o.checkbox) {
      return o.options ? r : { ok: r.option == "ok", checked: !!r.checked };
    }

    return o.options ? r : r == "ok";
  });
};

window.ask = (a, v) => {
  const o = args(a);
  return show({
    ...o,
    field: {
      placeholder: o.placeholder ?? "",
      value: v ?? o.value ?? "",
    },
    options: o.options?.slice(0, 2) ?? OKC,
  }).then((r) =>
    r && (o.options ? r : r.option == "ok" ? r.value : null),
  );
};
