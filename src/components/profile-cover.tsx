/**
 * The picture behind the member's photo: a calm Kerala backwater. Sun, clouds, hills, palms, a
 * houseboat and water, each moving slowly and by `transform` only (profile.css); it stands still
 * with reduced motion. Colours are tokens of their own there, so light and dark both work.
 * Decoration: hidden from screen readers.
 */
const Palm = ({ x, y, size = 1, flip = false }: { x: number; y: number; size?: number; flip?: boolean }) => (
  <g transform={`translate(${x} ${y}) scale(${flip ? -size : size} ${size})`}>
    <g className="pc-palm">
      <path d="M0 0C2-20 4-38 12-58" fill="none" stroke="var(--pc-trunk)" strokeWidth="3.4" strokeLinecap="round" />
      <g fill="var(--pc-leaf)">
        <path d="M12-58C2-70-12-70-22-60-10-62 0-60 12-58Z" />
        <path d="M12-58C6-74-4-80-16-78-6-74 4-68 12-58Z" />
        <path d="M12-58C14-76 24-84 36-82 26-77 18-70 12-58Z" />
        <path d="M12-58C24-70 38-68 46-57 34-61 24-61 12-58Z" />
        <path d="M12-58C2-60-10-52-14-41-6-50 2-55 12-58Z" />
        <path d="M12-58C24-58 34-50 37-39 30-49 22-54 12-58Z" />
      </g>
    </g>
  </g>
);

/** Twice as wide as the picture, so that moving it by half its width joins up without a jump. */
const wave = (y: number, h: number) => {
  let d = `M0 ${y}`;
  for (let i = 0; i < 16; i++) d += `q25 ${i % 2 ? h : -h} 50 0`;
  return `${d}V170H0Z`;
};

export function ProfileCover() {
  return (
    <svg className="profile-cover" viewBox="0 0 400 160" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <rect width="400" height="160" fill="var(--pc-sky)" />
      <circle className="pc-sun" cx="292" cy="52" r="34" fill="var(--pc-glow)" />
      <circle cx="292" cy="52" r="18" fill="var(--pc-sun)" />
      <g className="pc-cloud" fill="var(--pc-cloud)">
        <path d="M58 44a10 10 0 0 1 3-20 15 15 0 0 1 28-3 12 12 0 0 1 14 23Z" />
      </g>
      <g className="pc-cloud is-far" fill="var(--pc-cloud)">
        <path d="M196 34a7 7 0 0 1 2-14 11 11 0 0 1 20-2 8 8 0 0 1 10 16Z" />
      </g>
      <path d="M0 108C50 74 92 80 136 98 186 66 238 70 284 96 326 78 366 82 400 98V160H0Z" fill="var(--pc-hill)" />
      <path d="M0 116C60 98 120 106 180 113 250 101 330 103 400 114V160H0Z" fill="var(--pc-shore)" />
      <Palm x={34} y={118} />
      <Palm x={66} y={117} size={0.72} flip />
      <Palm x={368} y={118} size={0.95} flip />
      <Palm x={340} y={116} size={0.66} />
      <path className="pc-wave is-back" d={wave(120, 3)} fill="var(--pc-water)" />
      <g transform="translate(-14 0)">
        <g className="pc-boat">
        <path d="M92 118h54c5 0 9-4 13-11-3 15-9 22-17 22H98c-8 0-14-7-17-20 3 6 6 9 11 9Z" fill="var(--pc-hull)" />
        <path d="M97 118c0-17 7-23 21-23s21 6 21 23Z" fill="var(--pc-roof)" />
        <path d="M108 118v-9h7v9Zm13 0v-9h7v9Z" fill="var(--pc-hull)" />
        </g>
      </g>
      <path className="pc-wave" d={wave(129, 4)} fill="var(--pc-front)" />
    </svg>
  );
}
