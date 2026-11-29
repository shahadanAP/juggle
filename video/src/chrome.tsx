// A browser window laid out like desktop Chrome on Windows (tab strip, address bar, puzzle-piece
// extensions button, ⋮ menu) and the Windows pieces the setup needs (File Explorer, the folder
// picker). Drawn, not screenshots, and without any logos: they show where things are and what to click.
import type { CSSProperties, ReactNode } from 'react';
import { Img, staticFile } from 'remotion';
import { C, fontFamily } from './ui';

/** The window, in frame pixels. Everything inside is laid out in window pixels (0..W_W, 0..W_H). */
export const WIN = { x: 40, y: 86, w: 1200, h: 618 };
export const TABS_H = 40;
export const BAR_H = 46;
/** Where the page starts inside the window. */
export const TOP = TABS_H + BAR_H;
export const PAGE_H = WIN.h - TOP;

const ui: CSSProperties = { fontFamily: `'Segoe UI', ${fontFamily}`, color: '#1f1f1f' };
const BLUE = '#0b57d0';

/** Toolbar button positions (window pixels), for the cursor. */
export const BAR = {
  menu: { x: WIN.w - 26, y: TABS_H + BAR_H / 2 },
  profile: { x: WIN.w - 62, y: TABS_H + BAR_H / 2 },
  puzzle: { x: WIN.w - 98, y: TABS_H + BAR_H / 2 },
  pinned: { x: WIN.w - 134, y: TABS_H + BAR_H / 2 },
  download: { x: WIN.w - 134, y: TABS_H + BAR_H / 2 },
  omnibox: { x: 597, y: TABS_H + BAR_H / 2 },
};

function Svg({ d, size = 20, color = '#444746', fill = false, style }: { d: string; size?: number; color?: string; fill?: boolean; style?: CSSProperties }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={style}>
      <path d={d} fill={fill ? color : 'none'} stroke={fill ? 'none' : color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const PATHS = {
  back: 'M19 12H5M11 6l-6 6 6 6',
  forward: 'M5 12h14M13 6l6 6-6 6',
  reload: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  puzzle: 'M10 3a2 2 0 1 1 4 0v2h4a1 1 0 0 1 1 1v4h-2a2 2 0 1 0 0 4h2v4a1 1 0 0 1-1 1h-4v-2a2 2 0 1 0-4 0v2H6a1 1 0 0 1-1-1v-4h2a2 2 0 1 0 0-4H5V6a1 1 0 0 1 1-1h4z',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  pin: 'M15 3l6 6-3 1-4 4 1 5-2 1-4-4-5 5-1-1 5-5-4-4 1-2 5 1 4-4z',
  menuLines: 'M4 7h16M4 12h16M4 17h16',
  search: 'M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM20 20l-4-4',
  chevron: 'M9 6l6 6-6 6',
  info: 'M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20zM12 11v6M12 7.5v.5',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .3-1.4-1.4L17 5l-3-1-1 2h-2l-1-2-3 1 .3 2L6 8.4 4 8 3 11l2 1v0l-2 1 1 3 2-.3 1.4 1.4L7 19l3 1 1-2h2l1 2 3-1-.3-2 1.4-1.4 2 .4 1-3z',
};

/** Three dots, Chrome's menu button. */
function Kebab({ active }: { active: boolean }) {
  return (
    <div style={{ width: 32, height: 32, borderRadius: 16, background: active ? '#dde3ea' : 'transparent', display: 'grid', placeItems: 'center' }}>
      <svg width={20} height={20} viewBox="0 0 24 24">
        {[5, 12, 19].map((y) => (
          <circle key={y} cx={12} cy={y} r={2} fill="#444746" />
        ))}
      </svg>
    </div>
  );
}

function Round({ children, active = false }: { children: ReactNode; active?: boolean }) {
  return <div style={{ width: 32, height: 32, borderRadius: 16, background: active ? '#dde3ea' : 'transparent', display: 'grid', placeItems: 'center' }}>{children}</div>;
}

/**
 * Chrome: one tab, the address bar, and the toolbar buttons on the right. `typed` shows part of a
 * URL being typed with a caret. `pinned` fades Juggle's J into the toolbar.
 */
export function Chrome({
  tab,
  url,
  typed,
  children,
  overlay,
  pinned = 0,
  download = 0,
  active,
  zoom = 1,
  focus,
}: {
  tab: string;
  url: string;
  typed?: string;
  children: ReactNode;
  /** Drawn over everything (menus, dialogs, the cursor), in window pixels. */
  overlay?: ReactNode;
  pinned?: number;
  /** The download button, after a download. */
  download?: number;
  active?: 'menu' | 'puzzle' | 'download';
  zoom?: number;
  focus?: { x: number; y: number };
}) {
  const f = focus ?? { x: WIN.w / 2, y: WIN.h / 2 };
  return (
    <div style={{ position: 'absolute', left: WIN.x, top: WIN.y, width: WIN.w, height: WIN.h, borderRadius: 10, overflow: 'hidden', boxShadow: '0 30px 80px rgba(10, 8, 40, 0.45)' }}>
      <div style={{ ...ui, position: 'absolute', inset: 0, transform: `scale(${zoom})`, transformOrigin: `${f.x}px ${f.y}px`, background: 'white' }}>
        {/* Tab strip */}
        <div style={{ height: TABS_H, background: '#d3e3fd', display: 'flex', alignItems: 'flex-end', paddingLeft: 8 }}>
          <div style={{ height: 34, width: 240, background: 'white', borderRadius: '10px 10px 0 0', display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px', fontSize: 13 }}>
            <div style={{ width: 16, height: 16, borderRadius: 4, background: '#c4c7c5' }} />
            <div style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{tab}</div>
            <div style={{ color: '#444746', fontSize: 14 }}>✕</div>
          </div>
          <div style={{ height: 34, display: 'flex', alignItems: 'center', padding: '0 10px', fontSize: 20, color: '#444746' }}>+</div>
          <div style={{ flex: 1 }} />
          {/* Windows window buttons */}
          <div style={{ display: 'flex', height: TABS_H, alignItems: 'center', alignSelf: 'flex-start' }}>
            {['—', '☐', '✕'].map((t) => (
              <div key={t} style={{ width: 46, textAlign: 'center', fontSize: 14, color: '#1f1f1f' }}>
                {t}
              </div>
            ))}
          </div>
        </div>
        {/* Toolbar */}
        <div style={{ height: BAR_H, display: 'flex', alignItems: 'center', gap: 4, padding: '0 8px', borderBottom: '1px solid #e3e3e3' }}>
          <Round>
            <Svg d={PATHS.back} />
          </Round>
          <Round>
            <Svg d={PATHS.forward} color="#a8abad" />
          </Round>
          <Round>
            <Svg d={PATHS.reload} />
          </Round>
          <div style={{ flex: 1, height: 34, borderRadius: 17, background: '#e9eef6', display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px', fontSize: 15, marginLeft: 6, marginRight: 10 }}>
            <Svg d={PATHS.info} size={16} />
            {typed !== undefined ? (
              <span>
                {typed}
                <span style={{ display: 'inline-block', width: 2, height: 18, background: '#1f1f1f', verticalAlign: 'middle', marginLeft: 1 }} />
              </span>
            ) : (
              <span style={{ color: '#1f1f1f' }}>{url}</span>
            )}
          </div>
          {download > 0 ? (
            <div style={{ opacity: download }}>
              <Round active={active === 'download'}>
                <Svg d={PATHS.download} color={BLUE} />
              </Round>
            </div>
          ) : null}
          {pinned > 0 ? (
            <div style={{ opacity: pinned, transform: `scale(${0.6 + 0.4 * pinned})` }}>
              <Round>
                <Img src={staticFile('juggle-mark.svg')} style={{ width: 20, height: 20 }} />
              </Round>
            </div>
          ) : null}
          <Round active={active === 'puzzle'}>
            <Svg d={PATHS.puzzle} />
          </Round>
          <Round>
            <div style={{ width: 26, height: 26, borderRadius: 13, background: '#7b61ff', color: 'white', fontSize: 13, fontWeight: 700, display: 'grid', placeItems: 'center' }}>S</div>
          </Round>
          <Kebab active={active === 'menu'} />
        </div>
        <div style={{ position: 'absolute', left: 0, top: TOP, width: WIN.w, height: PAGE_H, overflow: 'hidden' }}>{children}</div>
        <div style={{ position: 'absolute', inset: 0 }}>{overlay}</div>
      </div>
    </div>
  );
}

/** Chrome's ⋮ menu, with Extensions open to its submenu. `hover` is the highlighted row. */
export function ChromeMenu({ hover, sub, subHover, show = 1 }: { hover: string | null; sub: number; subHover: string | null; show?: number }) {
  const rows: (string | null)[] = ['New tab', 'New window', 'New Incognito window', null, 'Passwords and autofill', 'History', 'Downloads', 'Bookmarks and lists', 'Tab groups', 'Extensions', 'Delete browsing data…', null, 'Print…', 'Find and edit', 'Settings', 'Help', 'Exit'];
  const keys: Record<string, string> = { 'New tab': 'Ctrl+T', 'New window': 'Ctrl+N', 'New Incognito window': 'Ctrl+Shift+N', History: '›', Downloads: 'Ctrl+J', 'Bookmarks and lists': '›', 'Tab groups': '›', Extensions: '›', 'Delete browsing data…': 'Ctrl+Shift+Del', 'Print…': 'Ctrl+P', 'Find and edit': '›', Help: '›', 'Passwords and autofill': '›' };
  const left = WIN.w - 330;
  let y = 0;
  const placed = rows.map((r) => {
    const top = y;
    y += r === null ? 9 : 30;
    return { r, top };
  });
  const extTop = placed.find((p) => p.r === 'Extensions')?.top ?? 0;
  return (
    <div style={{ opacity: show }}>
      <div style={{ ...ui, position: 'absolute', left, top: TOP - 4, width: 320, background: 'white', borderRadius: 8, boxShadow: '0 4px 18px rgba(0,0,0,.28)', padding: '8px 0', fontSize: 14 }}>
        {placed.map(({ r, top }) =>
          r === null ? (
            <div key={`d${top}`} style={{ height: 1, background: '#e3e3e3', margin: '4px 0' }} />
          ) : (
            <div key={r} style={{ height: 30, display: 'flex', alignItems: 'center', padding: '0 18px', background: hover === r ? '#e8eaed' : 'transparent', fontWeight: hover === r ? 600 : 400 }}>
              <div style={{ flex: 1 }}>{r}</div>
              <div style={{ color: '#5f6368', fontSize: 12 }}>{keys[r] ?? ''}</div>
            </div>
          ),
        )}
      </div>
      {sub > 0 ? (
        <div style={{ ...ui, position: 'absolute', left: left - 250, top: TOP + 4 + extTop - 8, width: 254, background: 'white', borderRadius: 8, boxShadow: '0 4px 18px rgba(0,0,0,.28)', padding: '8px 0', fontSize: 14, opacity: sub }}>
          {['Manage Extensions', 'Visit Chrome Web Store'].map((r) => (
            <div key={r} style={{ height: 32, display: 'flex', alignItems: 'center', padding: '0 18px', background: subHover === r ? '#e8eaed' : 'transparent', fontWeight: subHover === r ? 600 : 400 }}>
              {r}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Positions inside the ⋮ menu (window pixels): 8 rows and a divider sit above Extensions. */
export const MENU = { extensions: { x: WIN.w - 170, y: TOP + 268 }, manage: { x: WIN.w - 470, y: TOP + 269 } };

function Toggle({ on }: { on: number }) {
  return (
    <div style={{ width: 36, height: 20, borderRadius: 10, background: on > 0.5 ? BLUE : '#a8abad', position: 'relative' }}>
      <div style={{ position: 'absolute', top: 3, left: 3 + on * 16, width: 14, height: 14, borderRadius: 7, background: 'white' }} />
    </div>
  );
}

/** chrome://extensions: header with search and Developer mode, the developer bar, and the cards. */
export function ExtensionsPage({ dev, loaded }: { dev: number; loaded: number }) {
  return (
    <div style={{ ...ui, position: 'absolute', inset: 0, background: '#f8fafd' }}>
      <div style={{ height: 56, background: 'white', display: 'flex', alignItems: 'center', padding: '0 16px', gap: 14, boxShadow: '0 1px 2px rgba(0,0,0,.12)' }}>
        <Svg d={PATHS.menuLines} size={22} />
        <div style={{ fontSize: 21, width: 200 }}>Extensions</div>
        <div style={{ flex: 1, display: 'flex', justifyContent: 'center' }}>
          <div style={{ width: 520, height: 38, borderRadius: 19, background: '#e9eef6', display: 'flex', alignItems: 'center', gap: 10, padding: '0 16px', color: '#5f6368', fontSize: 15 }}>
            <Svg d={PATHS.search} size={18} /> Search extensions
          </div>
        </div>
        <div style={{ fontSize: 14 }}>Developer mode</div>
        <Toggle on={dev} />
      </div>
      {dev > 0 ? (
        <div style={{ height: 52, background: 'white', borderBottom: '1px solid #e3e3e3', display: 'flex', alignItems: 'center', gap: 10, padding: '0 20px', opacity: dev }}>
          {['Load unpacked', 'Pack extension', 'Update'].map((t) => (
            <div key={t} style={{ border: '1px solid #747775', borderRadius: 18, padding: '7px 16px', fontSize: 14, color: BLUE, fontWeight: 600 }}>
              {t}
            </div>
          ))}
        </div>
      ) : null}
      <div style={{ display: 'flex' }}>
        <div style={{ width: 230, padding: '18px 0', fontSize: 14 }}>
          <div style={{ padding: '10px 24px', background: '#d3e3fd', borderRadius: '0 20px 20px 0', fontWeight: 600, marginRight: 20 }}>My extensions</div>
          <div style={{ padding: '10px 24px' }}>Keyboard shortcuts</div>
        </div>
        <div style={{ padding: 24, display: 'flex', gap: 18 }}>
          <ExtCard name="Tab Saver" text="Saves your open tabs for later." />
          {loaded > 0 ? (
            <div style={{ opacity: loaded, transform: `translateY(${(1 - loaded) * 14}px)` }}>
              <ExtCard name="Juggle for D2L" version="0.3.0" text="Reads your own D2L courses, due dates and lecture PDFs." juggle dev={dev > 0.5} />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ExtCard({ name, version, text, juggle = false, dev = false }: { name: string; version?: string; text: string; juggle?: boolean; dev?: boolean }) {
  return (
    <div style={{ width: 400, background: 'white', borderRadius: 8, boxShadow: '0 1px 3px rgba(0,0,0,.18)', outline: juggle ? `3px solid ${C.sun}` : 'none' }}>
      <div style={{ display: 'flex', gap: 14, padding: 18 }}>
        {juggle ? <Img src={staticFile('juggle-mark.svg')} style={{ width: 40, height: 40 }} /> : <div style={{ width: 40, height: 40, borderRadius: 8, background: '#c4c7c5' }} />}
        <div>
          <div style={{ fontSize: 16 }}>
            {name} {version ? <span style={{ color: '#5f6368', fontSize: 13 }}>{version}</span> : null}
          </div>
          <div style={{ fontSize: 13, color: '#5f6368', marginTop: 4, lineHeight: 1.4 }}>{text}</div>
          {dev ? <div style={{ fontSize: 12, color: '#5f6368', marginTop: 6 }}>ID: alknekgkhccamkahfkiljemcfhoagkei</div> : null}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 18px', borderTop: '1px solid #e3e3e3', fontSize: 14, color: BLUE, fontWeight: 600 }}>
        <div style={{ border: '1px solid #c4c7c5', borderRadius: 16, padding: '5px 14px' }}>Details</div>
        <div style={{ border: '1px solid #c4c7c5', borderRadius: 16, padding: '5px 14px' }}>Remove</div>
        <div style={{ flex: 1 }} />
        <Toggle on={1} />
      </div>
    </div>
  );
}

/** Positions on the extensions page (window pixels). */
export const EXT = { devToggle: { x: WIN.w - 34, y: TOP + 28 }, loadUnpacked: { x: 86, y: TOP + 56 + 26 } };

/** The puzzle-piece menu: Juggle for D2L with its pin. */
export function PuzzleMenu({ pinned, show = 1 }: { pinned: boolean; show?: number }) {
  return (
    <div style={{ ...ui, position: 'absolute', left: WIN.w - 98 - 300, top: TOP - 2, width: 330, background: 'white', borderRadius: 10, boxShadow: '0 4px 18px rgba(0,0,0,.28)', padding: '14px 0 8px', opacity: show }}>
      <div style={{ display: 'flex', alignItems: 'center', padding: '0 18px 10px', fontSize: 16 }}>
        <div style={{ flex: 1 }}>Extensions</div>
        <div style={{ color: '#444746' }}>✕</div>
      </div>
      {[
        { n: 'Tab Saver', j: false },
        { n: 'Juggle for D2L', j: true },
      ].map(({ n, j }) => (
        <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 18px', fontSize: 14, background: j ? '#f1f4f9' : 'transparent' }}>
          {j ? <Img src={staticFile('juggle-mark.svg')} style={{ width: 22, height: 22 }} /> : <div style={{ width: 22, height: 22, borderRadius: 5, background: '#c4c7c5' }} />}
          <div style={{ flex: 1 }}>{n}</div>
          <Svg d={PATHS.pin} size={18} color={j && pinned ? BLUE : '#444746'} fill={j && pinned} />
          <svg width={16} height={16} viewBox="0 0 24 24">
            {[5, 12, 19].map((y) => (
              <circle key={y} cx={12} cy={y} r={2} fill="#444746" />
            ))}
          </svg>
        </div>
      ))}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 18px 6px', marginTop: 6, borderTop: '1px solid #e3e3e3', fontSize: 14 }}>
        <Svg d={PATHS.gear} size={18} /> Manage extensions
      </div>
    </div>
  );
}
export const PUZZLE = { pin: { x: WIN.w - 98 - 300 + 330 - 18 - 16 - 12 - 9, y: TOP + 101 } };

/** Chrome's download bubble under the download button. */
export function DownloadBubble({ show }: { show: number }) {
  return (
    <div style={{ ...ui, position: 'absolute', left: WIN.w - 134 - 330, top: TOP - 2, width: 360, background: 'white', borderRadius: 10, boxShadow: '0 4px 18px rgba(0,0,0,.28)', padding: 16, opacity: show, transform: `translateY(${(1 - show) * -8}px)` }}>
      <div style={{ fontSize: 15, marginBottom: 12 }}>Recent downloads</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <ZipIcon />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 14 }}>juggle-for-d2l.zip</div>
          <div style={{ fontSize: 12, color: '#5f6368' }}>35 KB • Done</div>
        </div>
        <div style={{ fontSize: 13, color: BLUE, fontWeight: 600 }}>Show in folder</div>
      </div>
    </div>
  );
}

export function FolderIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.85} viewBox="0 0 26 22">
      <path d="M1 4 Q1 2 3 2 H10 L12 5 H23 Q25 5 25 7 V19 Q25 21 23 21 H3 Q1 21 1 19 Z" fill="#f4c04e" />
    </svg>
  );
}
export function ZipIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size * 1.15} viewBox="0 0 26 30">
      <path d="M1 6 Q1 4 3 4 H10 L12 7 H23 Q25 7 25 9 V27 Q25 29 23 29 H3 Q1 29 1 27 Z" fill="#f4c04e" />
      <rect x={11} y={8} width={4} height={18} fill="#6b6b6b" />
      {[10, 14, 18, 22].map((y) => (
        <rect key={y} x={11} y={y} width={4} height={2} fill="#d9d9d9" />
      ))}
    </svg>
  );
}

const EXPLORER_NAV = ['Home', 'Gallery', 'Desktop', 'Downloads', 'Documents', 'Pictures', 'Music'];

/**
 * Windows File Explorer open at Downloads: the zip, right-click → Extract All…, the extract
 * window, then the new folder.
 */
export function ExplorerWindow({ selected, menu, dialog, extracted }: { selected: boolean; menu: number; dialog: number; extracted: number }) {
  const row = (icon: ReactNode, name: string, type: string, size: string, opts: { sel?: boolean; opacity?: number } = {}) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 34, padding: '0 14px', fontSize: 14, opacity: opts.opacity ?? 1, background: opts.sel ? '#cce4f7' : 'transparent', borderRadius: 4 }}>
      {icon}
      <div style={{ width: 300 }}>{name}</div>
      <div style={{ width: 190, color: '#5f6368' }}>Today 9:41 AM</div>
      <div style={{ width: 190, color: '#5f6368' }}>{type}</div>
      <div style={{ color: '#5f6368' }}>{size}</div>
    </div>
  );
  return (
    <div style={{ ...ui, position: 'absolute', left: WIN.x, top: WIN.y, width: WIN.w, height: WIN.h, borderRadius: 10, overflow: 'hidden', background: '#f9f9f9', boxShadow: '0 30px 80px rgba(10, 8, 40, 0.45)' }}>
      <div style={{ height: 40, background: '#eef4f9', display: 'flex', alignItems: 'flex-end', paddingLeft: 8 }}>
        <div style={{ height: 34, width: 220, background: '#f9f9f9', borderRadius: '8px 8px 0 0', display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px', fontSize: 13 }}>
          <FolderIcon size={16} /> Downloads
        </div>
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', height: 40, alignItems: 'center', alignSelf: 'flex-start' }}>
          {['—', '☐', '✕'].map((t) => (
            <div key={t} style={{ width: 46, textAlign: 'center', fontSize: 14 }}>
              {t}
            </div>
          ))}
        </div>
      </div>
      <div style={{ height: 44, display: 'flex', alignItems: 'center', gap: 14, padding: '0 14px', fontSize: 14, borderBottom: '1px solid #e5e5e5' }}>
        <span>← → ↑</span>
        <div style={{ flex: 1, height: 30, background: 'white', border: '1px solid #e0e0e0', borderRadius: 4, display: 'flex', alignItems: 'center', padding: '0 10px' }}>This PC › Downloads</div>
        <div style={{ width: 240, height: 30, background: 'white', border: '1px solid #e0e0e0', borderRadius: 4, display: 'flex', alignItems: 'center', padding: '0 10px', color: '#5f6368' }}>Search Downloads</div>
      </div>
      <div style={{ height: 46, display: 'flex', alignItems: 'center', gap: 22, padding: '0 18px', fontSize: 14, borderBottom: '1px solid #e5e5e5' }}>
        <span>⊕ New</span>
        <span style={{ color: '#9a9a9a' }}>✂ ⧉ ⎘</span>
        <span>⇅ Sort</span>
        <span>☰ View</span>
        {selected ? <span style={{ fontWeight: 600 }}>⇲ Extract all</span> : null}
      </div>
      <div style={{ display: 'flex', height: WIN.h - 130 }}>
        <div style={{ width: 200, borderRight: '1px solid #e5e5e5', padding: '10px 6px', fontSize: 14 }}>
          {EXPLORER_NAV.map((n) => (
            <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 8, height: 32, padding: '0 10px', borderRadius: 4, background: n === 'Downloads' ? '#e0e0e0' : 'transparent' }}>
              <FolderIcon size={16} /> {n}
            </div>
          ))}
        </div>
        <div style={{ flex: 1, padding: '8px 10px' }}>
          <div style={{ display: 'flex', gap: 10, height: 30, alignItems: 'center', padding: '0 14px', fontSize: 13, color: '#5f6368', borderBottom: '1px solid #eee' }}>
            <div style={{ width: 22 }} />
            <div style={{ width: 300 }}>Name</div>
            <div style={{ width: 190 }}>Date modified</div>
            <div style={{ width: 190 }}>Type</div>
            <div>Size</div>
          </div>
          {extracted > 0 ? row(<FolderIcon />, 'juggle-for-d2l', 'File folder', '', { opacity: extracted, sel: extracted > 0.9 }) : null}
          {row(<ZipIcon />, 'juggle-for-d2l.zip', 'Compressed (zipped) Folder', '35 KB', { sel: selected && extracted < 0.9 })}
        </div>
      </div>
      {menu > 0 ? (
        <div style={{ position: 'absolute', left: EXPLORER.zip.x + 10, top: EXPLORER.zip.y + 8, width: 250, background: '#f9f9f9', borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,.25)', padding: 6, opacity: menu, fontSize: 14 }}>
          {['Open', 'Open in new window', 'Extract All…', 'Pin to Quick access', 'Copy as path', 'Properties'].map((t) => (
            <div key={t} style={{ height: 32, display: 'flex', alignItems: 'center', padding: '0 12px', borderRadius: 4, background: t === 'Extract All…' ? '#e0eefa' : 'transparent', fontWeight: t === 'Extract All…' ? 600 : 400 }}>
              {t}
            </div>
          ))}
        </div>
      ) : null}
      {dialog > 0 ? (
        <div style={{ position: 'absolute', left: 300, top: 150, width: 600, background: 'white', borderRadius: 8, boxShadow: '0 20px 60px rgba(0,0,0,.35)', opacity: dialog, padding: 24, fontSize: 14 }}>
          <div style={{ fontSize: 13, color: '#5f6368' }}>Extract Compressed (Zipped) Folders</div>
          <div style={{ fontSize: 19, color: '#1a3d7c', margin: '14px 0 16px' }}>Select a Destination and Extract Files</div>
          <div>Files will be extracted to this folder:</div>
          <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
            <div style={{ flex: 1, border: '1px solid #bbb', padding: '6px 8px' }}>C:\Users\you\Downloads\juggle-for-d2l</div>
            <div style={{ border: '1px solid #bbb', padding: '6px 14px' }}>Browse…</div>
          </div>
          <div style={{ marginTop: 14 }}>☑ Show extracted files when complete</div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24 }}>
            <div style={{ border: `2px solid ${BLUE}`, padding: '6px 22px', background: '#e8f0fe' }}>Extract</div>
            <div style={{ border: '1px solid #bbb', padding: '6px 22px' }}>Cancel</div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
/** Positions in the Explorer window (window pixels, i.e. relative to WIN). */
export const EXPLORER = { zip: { x: 340, y: 185 }, extractItem: { x: 450, y: 279 }, extractButton: { x: 727, y: 381 } };

/** The folder picker Chrome opens for Load unpacked (a Windows dialog). */
export function FolderPicker({ picked, show = 1 }: { picked: boolean; show?: number }) {
  return (
    <div style={{ ...ui, position: 'absolute', left: 230, top: 110, width: 740, height: 440, background: '#f9f9f9', borderRadius: 8, boxShadow: '0 20px 60px rgba(0,0,0,.4)', overflow: 'hidden', opacity: show, fontSize: 14 }}>
      <div style={{ height: 40, display: 'flex', alignItems: 'center', padding: '0 16px', background: 'white' }}>
        <div style={{ flex: 1 }}>Select the extension directory.</div>
        <div>✕</div>
      </div>
      <div style={{ height: 40, display: 'flex', alignItems: 'center', gap: 12, padding: '0 14px', borderBottom: '1px solid #e5e5e5' }}>
        <span>← → ↑</span>
        <div style={{ flex: 1, height: 28, background: 'white', border: '1px solid #e0e0e0', borderRadius: 4, display: 'flex', alignItems: 'center', padding: '0 10px' }}>This PC › Downloads</div>
      </div>
      <div style={{ display: 'flex', height: 290 }}>
        <div style={{ width: 170, borderRight: '1px solid #e5e5e5', padding: '8px 6px' }}>
          {['Home', 'Desktop', 'Downloads', 'Documents'].map((n) => (
            <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 8, height: 30, padding: '0 10px', borderRadius: 4, background: n === 'Downloads' ? '#e0e0e0' : 'transparent' }}>
              <FolderIcon size={16} /> {n}
            </div>
          ))}
        </div>
        <div style={{ flex: 1, padding: 8 }}>
          {[
            { n: 'juggle-for-d2l', f: true },
            { n: 'juggle-for-d2l.zip', f: false },
          ].map(({ n, f }) => (
            <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 10, height: 34, padding: '0 12px', borderRadius: 4, background: picked && f ? '#cce4f7' : 'transparent', color: f ? '#1f1f1f' : '#9a9a9a' }}>
              {f ? <FolderIcon /> : <ZipIcon />} {n}
            </div>
          ))}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 70, background: 'white', display: 'flex', alignItems: 'center', gap: 12, padding: '0 16px' }}>
        <span>Folder:</span>
        <div style={{ flex: 1, height: 28, border: '1px solid #bbb', display: 'flex', alignItems: 'center', padding: '0 8px' }}>{picked ? 'juggle-for-d2l' : ''}</div>
        <div style={{ padding: '6px 18px', background: BLUE, color: 'white', borderRadius: 4, fontWeight: 600 }}>Select Folder</div>
        <div style={{ padding: '6px 18px', border: '1px solid #bbb', borderRadius: 4 }}>Cancel</div>
      </div>
    </div>
  );
}
/** Picker positions (window pixels). */
export const PICKER = { folder: { x: 230 + 170 + 8 + 80, y: 110 + 80 + 8 + 17 }, select: { x: 230 + 740 - 16 - 80 - 12 - 60, y: 110 + 440 - 35 } };
