import { HiOutlineMagnifyingGlass } from "solid-icons/hi";

export default function SearchBox(props) {
  return (
    <div
      class={`searchbox ${props.class ?? ""}`.trim()}
      onClick={props.onClick}
    >
      {props.children}
      <input
        ref={props.ref}
        type="text"
        class={props.inputClass}
        placeholder={props.placeholder}
        value={props.value ?? ""}
        onInput={props.onInput}
        onKeyDown={props.onKeyDown}
        onFocus={props.onFocus}
        onBlur={props.onBlur}
        autofocus={props.autofocus}
        disabled={props.disabled}
        aria-label={props.ariaLabel ?? props.placeholder}
      />
      <HiOutlineMagnifyingGlass />
    </div>
  );
}
