/** Text stand-in until Disrupt supplies the Freaks of Nature logo file. */
export function Logo({ large = false }: { large?: boolean }) {
  return (
    <span className={large ? "logo logo-large" : "logo"} role="img" aria-label="Freaks of Nature">
      <span>FREAKS</span>
      <small>OF</small>
      <span>NATURE</span>
    </span>
  );
}
