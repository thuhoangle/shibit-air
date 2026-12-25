/** Only the drawing; the button around it carries `role="switch"` and `aria-checked`. */
export function SwitchMark({ on }: { readonly on: boolean }) {
  return (
    <span className={on ? "switch on" : "switch"} aria-hidden="true">
      <span />
    </span>
  );
}
