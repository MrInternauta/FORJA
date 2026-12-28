/** Avatar social: imagen del bucket o inicial del nombre como respaldo. */
export function Avatar({
  url,
  name,
  size = 40,
}: {
  url: string | null;
  name: string;
  size?: number;
}) {
  const cls =
    "flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border)] bg-[var(--bg)]";
  const style = { width: size, height: size };
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt="" aria-hidden className={`${cls} object-cover`} style={style} />
    );
  }
  return (
    <div aria-hidden className={cls} style={style}>
      <span className="texto-display text-[var(--fg-muted)]" style={{ fontSize: size * 0.42 }}>
        {name.charAt(0).toUpperCase()}
      </span>
    </div>
  );
}
