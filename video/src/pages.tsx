// Pages drawn for the steps outside Juggle (Chrome's extensions page, the file explorer, a D2L home).
// Plain and generic on purpose: they show where to click, not any real product's branding.
import type { ReactNode } from 'react';
import { Img, staticFile } from 'remotion';
import { C, fontFamily, H, W } from './ui';

const page = { position: 'absolute' as const, inset: 0, width: W, height: H, fontFamily, color: C.ink };

export function Toggle({ on }: { on: number }) {
  return (
    <div style={{ width: 46, height: 26, borderRadius: 13, background: on > 0.5 ? '#1a73e8' : '#bdc1c6', position: 'relative' }}>
      <div style={{ position: 'absolute', top: 3, left: 3 + on * 20, width: 20, height: 20, borderRadius: 10, background: 'white', boxShadow: '0 1px 2px rgba(0,0,0,.3)' }} />
    </div>
  );
}

/** chrome://extensions, with Developer mode and the Juggle card fading in. */
export function ExtensionsPage({ dev, loaded }: { dev: number; loaded: number }) {
  return (
    <div style={{ ...page, background: '#f8f9fa' }}>
      <div style={{ height: 64, background: 'white', borderBottom: '1px solid #e0e0e0', display: 'flex', alignItems: 'center', padding: '0 28px', gap: 16 }}>
        <div style={{ fontSize: 24, fontWeight: 600 }}>Extensions</div>
        <div style={{ flex: 1 }} />
        <div style={{ fontSize: 17, color: C.soft }}>Developer mode</div>
        <Toggle on={dev} />
      </div>
      <div style={{ height: 60, background: 'white', borderBottom: '1px solid #e0e0e0', display: 'flex', alignItems: 'center', gap: 14, padding: '0 28px', opacity: dev }}>
        {['Load unpacked', 'Pack extension', 'Update'].map((t) => (
          <div key={t} style={{ border: '1px solid #dadce0', borderRadius: 6, padding: '8px 16px', fontSize: 16, color: '#1a73e8', fontWeight: 600, background: 'white' }}>
            {t}
          </div>
        ))}
      </div>
      <div style={{ padding: 28, opacity: loaded, transform: `translateY(${(1 - loaded) * 14}px)` }}>
        <div style={{ width: 420, background: 'white', borderRadius: 10, boxShadow: '0 1px 3px rgba(0,0,0,.15)', padding: 20 }}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
            <Img src={staticFile('juggle-mark.svg')} style={{ width: 44, height: 44 }} />
            <div>
              <div style={{ fontSize: 19, fontWeight: 700 }}>
                Juggle for D2L <span style={{ fontWeight: 400, color: C.muted, fontSize: 15 }}>0.3.0</span>
              </div>
              <div style={{ fontSize: 14, color: C.soft, marginTop: 3 }}>Reads your own D2L courses, due dates and lecture PDFs.</div>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
            <Toggle on={1} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Positions of things drawn on ExtensionsPage, for the cursor. */
export const EXT = { devToggle: { x: 1229, y: 32 }, loadUnpacked: { x: 96, y: 94 } };

/** The folder picker Chrome opens for "Load unpacked". */
export function FolderPicker({ picked }: { picked: boolean }) {
  return (
    <div style={{ position: 'absolute', left: 300, top: 150, width: 680, height: 400, background: 'white', borderRadius: 12, boxShadow: '0 20px 60px rgba(0,0,0,.35)', fontFamily, color: C.ink, overflow: 'hidden' }}>
      <div style={{ padding: '18px 22px', fontSize: 20, fontWeight: 700, borderBottom: '1px solid #e6e6e6' }}>Select the extension folder</div>
      <div style={{ padding: 16 }}>
        {['Desktop', 'Documents', 'juggle-for-d2l'].map((n) => (
          <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 8, fontSize: 18, background: picked && n === 'juggle-for-d2l' ? '#dbe7ff' : 'transparent' }}>
            <FolderIcon /> {n}
          </div>
        ))}
      </div>
      <div style={{ position: 'absolute', right: 20, bottom: 18, display: 'flex', gap: 12 }}>
        <div style={{ padding: '10px 18px', borderRadius: 8, border: '1px solid #ccc', fontSize: 16 }}>Cancel</div>
        <div style={{ padding: '10px 18px', borderRadius: 8, background: '#1a73e8', color: 'white', fontSize: 16, fontWeight: 600 }}>Select Folder</div>
      </div>
    </div>
  );
}
export const PICKER = { folder: { x: 420, y: 330 }, select: { x: 908, y: 528 } };

function FolderIcon() {
  return (
    <svg width={26} height={22} viewBox="0 0 26 22">
      <path d="M1 4 Q1 2 3 2 H10 L12 5 H23 Q25 5 25 7 V19 Q25 21 23 21 H3 Q1 21 1 19 Z" fill="#f4c04e" />
    </svg>
  );
}
function ZipIcon() {
  return (
    <svg width={26} height={30} viewBox="0 0 26 30">
      <path d="M3 1 H17 L24 8 V28 Q24 29 23 29 H3 Q2 29 2 28 V2 Q2 1 3 1 Z" fill="#e8eaf6" stroke="#7a7fa8" />
      <path d="M11 4 V20" stroke="#4744c9" strokeWidth={3} strokeDasharray="2 2" />
    </svg>
  );
}

/** The Downloads folder: the zip, "Extract All", then the folder. */
export function Explorer({ menu, extracted }: { menu: number; extracted: number }) {
  const row = (icon: ReactNode, name: string, extra: string, opacity = 1) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 18px', fontSize: 20, opacity }}>
      {icon}
      <div style={{ flex: 1 }}>{name}</div>
      <div style={{ color: C.muted, fontSize: 16 }}>{extra}</div>
    </div>
  );
  return (
    <div style={{ ...page, background: 'white' }}>
      <div style={{ height: 70, borderBottom: '1px solid #eee', display: 'flex', alignItems: 'center', padding: '0 28px', fontSize: 24, fontWeight: 600 }}>Downloads</div>
      <div style={{ padding: '12px 10px' }}>
        {row(<ZipIcon />, 'juggle-for-d2l.zip', '35 KB')}
        {row(<FolderIcon />, 'juggle-for-d2l', 'Folder', extracted)}
      </div>
      {menu > 0 ? (
        <div style={{ position: 'absolute', left: 330, top: 120, width: 250, background: 'white', borderRadius: 10, boxShadow: '0 10px 30px rgba(0,0,0,.25)', padding: 8, opacity: menu, fontSize: 18 }}>
          {['Open', 'Extract All…', 'Copy'].map((t) => (
            <div key={t} style={{ padding: '10px 14px', borderRadius: 6, background: t === 'Extract All…' ? '#e8eaf6' : 'transparent', fontWeight: t === 'Extract All…' ? 700 : 400 }}>
              {t}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
export const EXPLORER = { zip: { x: 200, y: 112 }, extract: { x: 400, y: 186 } };

/** Chrome's download bubble after the download. */
export function DownloadChip({ show }: { show: number }) {
  return (
    <div style={{ position: 'absolute', right: 24, top: 18, width: 330, background: 'white', borderRadius: 12, boxShadow: '0 10px 30px rgba(0,0,0,.25)', padding: 16, fontFamily, color: C.ink, opacity: show, transform: `translateY(${(1 - show) * -10}px)` }}>
      <div style={{ fontSize: 15, fontWeight: 700 }}>Recent download</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 10, fontSize: 17 }}>
        <ZipIcon /> juggle-for-d2l.zip <span style={{ color: C.muted, fontSize: 14 }}>35 KB · Done</span>
      </div>
    </div>
  );
}

/** A plain learning-system home page with course tiles (no real branding). */
export function D2lHome() {
  const tiles = ['FNCE 341', 'ACCT 323', 'MKTG 317', 'SGMA 391', 'ENTI 333'];
  const colours = ['#3b6ea8', '#6a4c93', '#2a9d8f', '#e76f51', '#457b9d'];
  return (
    <div style={{ ...page, background: '#f3f4f6' }}>
      <div style={{ height: 64, background: '#20262e', color: 'white', display: 'flex', alignItems: 'center', padding: '0 28px', fontSize: 22, fontWeight: 700 }}>
        D2L <span style={{ fontWeight: 400, fontSize: 16, marginLeft: 16, opacity: 0.8 }}>My Home</span>
      </div>
      <div style={{ padding: 32 }}>
        <div style={{ fontSize: 24, fontWeight: 700, marginBottom: 18 }}>My Courses</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 20 }}>
          {tiles.map((t, i) => (
            <div key={t} style={{ background: 'white', borderRadius: 10, overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,.12)' }}>
              <div style={{ height: 90, background: colours[i] }} />
              <div style={{ padding: 14, fontSize: 18, fontWeight: 600 }}>{t}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Toolbar icons: the extensions puzzle piece and, once pinned, Juggle's J. */
export function ToolbarIcons({ pinned }: { pinned: number }) {
  return (
    <>
      {pinned > 0 ? <Img src={staticFile('juggle-mark.svg')} style={{ width: 22, height: 22, opacity: pinned }} /> : null}
      <svg width={20} height={20} viewBox="0 0 24 24">
        <path d="M10 3a2 2 0 1 1 4 0v2h4a1 1 0 0 1 1 1v4h-2a2 2 0 1 0 0 4h2v4a1 1 0 0 1-1 1h-4v-2a2 2 0 1 0-4 0v2H6a1 1 0 0 1-1-1v-4h2a2 2 0 1 0 0-4H5V6a1 1 0 0 1 1-1h4z" fill="#5f6368" />
      </svg>
    </>
  );
}
