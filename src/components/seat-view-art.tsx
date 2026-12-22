/** A drawing of a hall seen from a seat, in the event's colour. It stands for
    the 3D view and is not a view of any real room. */
const rows = Array.from({ length: 6 }, (_, row) => {
  // Nearer rows are larger, lower and darker.
  const near = (row / 5) ** 1.5;
  const width = 20 + near * 58;
  const count = 21 - row * 2;
  return {
    y: 186 + near * 142,
    width,
    height: width * 0.92,
    gap: width * 1.13,
    count: count % 2 ? count : count + 1,
    light: 40 - row * 7,
  };
});

export function SeatViewArt({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 640 380"
      preserveAspectRatio="xMidYMid slice"
      className={className}
    >
      <defs>
        <linearGradient id="seat-view-light" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--event-accent)" stopOpacity=".5" />
          <stop offset="1" stopColor="var(--event-accent)" stopOpacity=".04" />
        </linearGradient>
        <radialGradient id="seat-view-floor">
          <stop offset="0" stopColor="var(--event-accent)" stopOpacity=".95" />
          <stop offset="1" stopColor="var(--event-accent)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="640" height="380" fill="#050c0a" />
      <path d="M150 34h340v118H150z" fill="#12211c" />
      <path
        d="M0 0h118l32 34v118L0 214zM640 0H522l-32 34v118l150 62z"
        fill="#0a1613"
      />
      {[232, 320, 408].map((x) => (
        <path
          key={x}
          d={`M${x - 5} 8h10l44 146h-98z`}
          fill="url(#seat-view-light)"
        />
      ))}
      <path d="M150 152h340l26 22H124z" fill="#1d3029" />
      <ellipse
        cx="320"
        cy="162"
        rx="150"
        ry="11"
        fill="url(#seat-view-floor)"
      />
      <path d="M317 118h6v42h-6zM306 158h28v4h-28z" fill="#050c0a" />
      <circle cx="320" cy="115" r="6" fill="#050c0a" />
      {rows.map((row) =>
        Array.from({ length: row.count }, (_, seat) => (
          <rect
            key={`${row.y}-${seat}`}
            x={320 + (seat - (row.count - 1) / 2) * row.gap - row.width / 2}
            y={row.y}
            width={row.width}
            height={row.height}
            rx={row.width * 0.24}
            fill={`color-mix(in srgb, var(--event-accent) ${row.light}%, #0b1613)`}
            stroke="#050c0a"
            strokeWidth="1.5"
          />
        )),
      )}
    </svg>
  );
}
