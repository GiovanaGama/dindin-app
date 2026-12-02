/** Ícones do protótipo (traço 1.8, 24×24). Decorativos: o texto ao lado dá o nome. */
const paths = {
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  card: (
    <>
      <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
      <path d="M2.5 10h19M6.5 15h4" />
    </>
  ),
  list: <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />,
  bank: <path d="M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18" />,
  grid: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
    </>
  ),
  sync: <path d="M20 11a8 8 0 0 0-14.9-3.9M4 4v4h4M4 13a8 8 0 0 0 14.9 3.9M20 20v-4h-4" />,
  warn: <path d="M12 3 2 20h20zM12 10v4M12 17h.01" />,
  left: <path d="M15 18l-6-6 6-6" />,
  right: <path d="M9 18l6-6-6-6" />,
  user: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" />,
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="M5 12.5 10 17l9-10" />,
  star: <path d="M12 3.5l2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.4l-5.1 2.8 1.1-5.7-4.3-4 5.8-.7z" />,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  layers: <path d="M12 3 3 8l9 5 9-5zM3 13l9 5 9-5" />,
  income: (
    <>
      <rect x="2.5" y="6" width="19" height="13" rx="2" />
      <path d="M12 9.5v6M9.5 12.5 12 15.5l2.5-3M2.5 9.5h3M18.5 9.5h3" />
    </>
  ),
  piggy: (
    <>
      <path d="M5 11a7 6 0 0 1 12.5-3.5H20v3.5l-1.5 1V15l-2 1v3h-3v-2h-3v2h-3v-3A6 6 0 0 1 5 11z" />
      <path d="M3 9.5c0 1.5 1 2 2 2M15.5 10.5h.01" />
    </>
  ),
};

export type IconName = keyof typeof paths;

export function Icon({ name, size }: { name: IconName; size?: 's' | 'l' }) {
  return (
    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true" style={size === 's' ? { width: 14, height: 14 } : size === 'l' ? { width: 22, height: 22 } : undefined}>
      {paths[name]}
    </svg>
  );
}
