// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Hassan Tavangar
//
// Prompty Prompt Manager — a visual prompt library for Hermes Desktop.
// A statusbar chip opens the library in a popover (vertical or horizontal layout);
// it can also dock as a right side panel, and /prompty shows it as a full page. Folders with colour tags, pins, search,
// keyboard quick-pick, drag reorder, JSON import/export, a pinned-prompts strip
// above the composer, and "Save selection to Prompty" in the composer menu.
//
// SDK surface only: Popover, STATUSBAR/ROUTES/SIDEBAR_NAV/PALETTE/KEYBINDS/COMPOSER/PANES
// areas, host.revealPane, host.composer, ctx.storage and ctx.files (plugin data folder). The panel
// is the plugin's own DOM, mounted inside its own popover/page; it never queries
// or restyles app markup. No network.
// Optional Glasswork support: if the Glasswork plugin is installed, its public CSS
// variable and its own backdrop's computed grain/light layers are READ (never
// modified) so the panel matches the window glass. Without it, a plain card.
import * as sdk from '@hermes/plugin-sdk'
import { useEffect, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

// feature-detected so an older/newer SDK never breaks the module at import time
const host = sdk.host || {}
const { atom, useValue, Popover, PopoverContent, PopoverTrigger } = sdk
const ROUTES_AREA = sdk.ROUTES_AREA || 'routes'
const SIDEBAR_NAV_AREA = sdk.SIDEBAR_NAV_AREA || 'sidebar.nav'
const PALETTE_AREA = sdk.PALETTE_AREA || 'palette'
const STATUSBAR_RIGHT = (sdk.STATUSBAR_AREAS && sdk.STATUSBAR_AREAS.right) || 'statusBar.right'
const KEYBINDS_AREA = sdk.KEYBINDS_AREA || 'keybinds'
const PANES_AREA = sdk.PANES_AREA || 'panes'
const COMPOSER_AREAS = sdk.COMPOSER_AREAS || { top: 'composer.top', contextMenu: 'composer.contextMenu' }
const useComposerSession = typeof sdk.useComposerSession === 'function' ? sdk.useComposerSession : () => ({ sessionId: null })
async function writeClipboardText(text) {
  if (typeof sdk.writeClipboardText === 'function') return sdk.writeClipboardText(text)
  return navigator.clipboard.writeText(text)
}

const PLUGIN_ID = 'prompty'
const VERSION = '0.2.0'
const LABEL = 'Prompty'
const ROUTE = '/prompty'
const CACHE_KEY = 'library' // ctx.storage: the library (same key as v0.1, so libraries carry over)
const SETTINGS_KEY = 'settings' // ctx.storage: { layout, quickBar }
const SEEDED_KEY = 'seeded'
const DATA_FILE = 'library.json' // ctx.files data folder: durable copy on disk
const MAX_IMPORT_CHARS = 4 * 1024 * 1024
const TOMBSTONE_DAYS = 90
const ROOT_CLS = 'pcb-root'
const STYLE_ID = 'pcb-style'
const ALL = '__all__'
const NONE = '__none__'
const PINNED = '__pinned__'
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/
// muted, desaturated folder tones (readable on dark and light themes)
const FOLDER_COLORS = [
  ['slate', 'Slate', '#8E9AAF'],
  ['ocean', 'Ocean', '#7B95B8'],
  ['teal', 'Teal', '#78A3A0'],
  ['sage', 'Sage', '#93A88F'],
  ['sand', 'Sand', '#C2AE8B'],
  ['clay', 'Clay', '#C0907C'],
  ['rose', 'Rose', '#B98A9A'],
  ['lavender', 'Lavender', '#A196BF']
]
const colorHex = key => (FOLDER_COLORS.find(c => c[0] === key) || [])[2] || ''

const STARTERS = [
  ['Review', 'Review the code or changes above. List bugs, risks and edge cases first, ordered by severity, then suggest concrete fixes.'],
  ['Plan', 'Before writing any code, give me a short step-by-step plan: the goal, files to touch, risks, and how we will verify it works.'],
  ['Explain', 'Explain this simply, as if to a smart beginner: what it does, why it matters, and one concrete example.']
]

const SVG = (w, d, extra = '') => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"${extra}>${d}</svg>`

const ICON = {
  side: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"><rect x="1.5" y="2.5" width="13" height="11" rx="2"/><path d="M10 2.5v11"/><path d="M11.6 5.5h1.4M11.6 7.5h1.4" stroke-linecap="round"/></svg>',
  copy: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
  insert: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>',
  edit: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  folder: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>',
  pin: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 16v4"/></svg>',
  pinOn: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 16v4" fill="none"/></svg>',
  folderSm: '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  dots: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></svg>',
  move: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M10 13h6M13.5 10.5 16 13l-2.5 2.5"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  folderLg: '<svg viewBox="0 0 48 40" width="44" height="37"><path d="M2 8a4 4 0 0 1 4-4h12l4 4h20a4 4 0 0 1 4 4v22a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z" fill="currentColor" opacity=".28"/><path d="M2 14a4 4 0 0 1 4-4h36a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z" fill="currentColor" opacity=".55"/></svg>',
  plusLg: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="6"/><path d="m20 20-4-4"/></svg>'
}

Object.assign(ICON, {
  layoutV: SVG(15, '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>'),
  layoutH: SVG(15, '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M8.5 5v14"/><path d="M11.5 9.5h6.5M11.5 13.5h4.5"/>'),
  all: SVG(14, '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h8M8 17h5"/>'),
  inbox: SVG(14, '<path d="M4 13l2.5-7h11L20 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 13h4.5l1.5 2.5h4L15.5 13H20"/>'),
  download: SVG(14, '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>'),
  upload: SVG(14, '<path d="M12 15V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/>'),
  nav: SVG(15, '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 10h6M9 14h6M9 18h3"/>'),
  bar: SVG(14, '<rect x="3" y="14" width="18" height="6" rx="2"/><path d="M7 9h3M12 9h5"/>')
})

const CSS = `
.${ROOT_CLS}{position:relative;display:flex;width:100%;height:100%;min-height:0;direction:ltr;font-family:var(--dt-font-sans,inherit);color:var(--ui-text-primary,#eee);}
.${ROOT_CLS} *{box-sizing:border-box;}
/* Panel. Glass follows the app's translucency (hermes-glasswork / native glass write
   --translucency-glass-keep on :root); without glass it stays an opaque elevated card. */
.${ROOT_CLS} .pcb-drawer{position:relative;flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;border-radius:14px;overflow:hidden;
  
  -webkit-backdrop-filter:blur(26px) saturate(170%);backdrop-filter:blur(26px) saturate(170%);
  border:1px solid var(--ui-stroke-secondary,rgba(255,255,255,.08));
  box-shadow:inset 0 1px 0 rgba(255,255,255,.07),0 18px 48px rgba(0,0,0,.35),0 2px 8px rgba(0,0,0,.2);}
.pcb-root .pcb-drawer{position:relative;isolation:isolate;overflow:hidden;background:color-mix(in srgb,var(--ui-bg-elevated,#151515) max(34%,calc(var(--translucency-glass-keep,100%) * 1.5 - 50%)),transparent) !important;-webkit-backdrop-filter:blur(22px) saturate(160%);backdrop-filter:blur(22px) saturate(160%);border:1px solid rgba(255,255,255,.09);box-shadow:inset 0 1px 0 rgba(255,255,255,.08),0 18px 50px -12px rgba(0,0,0,.5);}.pcb-root .pcb-drawer::before,.pcb-root .pcb-drawer::after{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:-1;display:none;}.pcb-root[data-gw='on'] .pcb-drawer::before,.pcb-root[data-gw='on'] .pcb-drawer::after{display:block;}.pcb-root .pcb-drawer::before{background-image:var(--gw-grain,none);background-size:var(--gw-grain-size,auto);background-position:var(--gw-grain-pos,0 0);background-repeat:repeat;opacity:var(--gw-grain-op,0);mix-blend-mode:var(--gw-grain-blend,normal);}.pcb-root .pcb-drawer::after{background-image:var(--gw-lights,none);background-size:100vw 100vh;background-position:var(--gw-lx,0) var(--gw-ly,0);background-repeat:no-repeat;opacity:var(--gw-lights-op,1);mix-blend-mode:var(--gw-lights-blend,normal);}.pcb-root[data-page='true'] .pcb-drawer{background:color-mix(in srgb,var(--ui-bg-elevated,#151515) min(100%,max(4%,calc((var(--translucency-glass-keep,100%) - 85%) * 6.67))),transparent) !important;-webkit-backdrop-filter:none;backdrop-filter:none;box-shadow:inset 0 1px 0 rgba(255,255,255,.06);}.pcb-root[data-page='true'][data-side='true'] .pcb-drawer{border-radius:12px;background:color-mix(in srgb,var(--ui-bg-elevated,#151515) min(100%,max(4%,calc((var(--translucency-glass-keep,100%) - 85%) * 6.67))),transparent) !important;-webkit-backdrop-filter:none;backdrop-filter:none;border:1px solid rgba(255,255,255,.07);box-shadow:inset 0 1px 0 rgba(255,255,255,.06);}
.pcb-root[data-page='true'] .pcb-drawer::before,.pcb-root[data-page='true'] .pcb-drawer::after{display:none !important;}.pcb-root .pcb-side{background:color-mix(in srgb,var(--ui-bg-elevated,#151515) max(0%,calc(var(--translucency-glass-keep,100%) * .5 - 20%)),rgba(255,255,255,.02)) !important;}.pcb-menu{background:color-mix(in srgb,var(--ui-bg-elevated,#1a1a1a) max(70%,calc(var(--translucency-glass-keep,100%) * 1.3 - 30%)),transparent) !important;-webkit-backdrop-filter:blur(18px) saturate(160%);backdrop-filter:blur(18px) saturate(160%);}.pcb-tile[data-on=true],.pcb-tile:focus-visible{outline:1.5px solid var(--pcb-fc,var(--ui-accent,#7c8cff));outline-offset:-1px;}
.${ROOT_CLS} .pcb-body{display:flex;flex-direction:column;flex:1;min-height:0;min-width:0;}
.${ROOT_CLS} .pcb-head .pcb-ib[data-act='close']{margin-left:2px;}
/* keyboard selection + drag reorder */
.${ROOT_CLS} .pcb-card[data-sel='true']{box-shadow:inset 0 0 0 1px var(--ui-text-secondary,#888);}
.${ROOT_CLS} .pcb-card[draggable='true']{cursor:grab;}
.${ROOT_CLS} .pcb-card.pcb-dragging{opacity:.4;}
.${ROOT_CLS} .pcb-card.pcb-drop-before{box-shadow:inset 0 2px 0 var(--dt-primary,var(--ui-text-primary,#eee));}
.${ROOT_CLS} .pcb-card.pcb-drop-after{box-shadow:inset 0 -2px 0 var(--dt-primary,var(--ui-text-primary,#eee));}
.${ROOT_CLS} .pcb-mi .pcb-mi-check{margin-left:auto;display:flex;}
/* horizontal layout: folder rail + card grid */
.${ROOT_CLS} .pcb-hwrap{display:flex;flex:1;min-height:0;}
.${ROOT_CLS} .pcb-side{width:196px;flex-shrink:0;display:flex;flex-direction:column;gap:1px;padding:12px 8px;overflow-y:auto;scrollbar-width:thin;
  border-right:1px solid var(--ui-stroke-tertiary,rgba(255,255,255,.06));background:color-mix(in srgb,var(--ui-bg-elevated,#151515) 25%,transparent);}
.${ROOT_CLS} .pcb-side-label{display:flex;align-items:center;justify-content:space-between;padding:10px 8px 4px;font-size:10px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--ui-text-secondary,#888);opacity:.8;}
.${ROOT_CLS} .pcb-side-label .pcb-ib{width:22px;height:22px;}
.${ROOT_CLS} .pcb-srow{position:relative;display:flex;align-items:center;gap:8px;height:30px;padding:0 6px 0 9px;border-radius:8px;cursor:pointer;font-size:12.5px;color:var(--ui-text-primary,#eee);}
.${ROOT_CLS} .pcb-srow:hover{background:var(--ui-control-active-background,rgba(255,255,255,.05));}
.${ROOT_CLS} .pcb-srow[data-on='true']{background:var(--ui-control-active-background,rgba(255,255,255,.08));font-weight:600;}
.${ROOT_CLS} .pcb-srow svg{flex-shrink:0;color:var(--ui-text-secondary,#999);}
.${ROOT_CLS} .pcb-srow-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;unicode-bidi:plaintext;}
.${ROOT_CLS} .pcb-srow-count{font-size:10.5px;color:var(--ui-text-secondary,#888);}
.${ROOT_CLS} .pcb-srow .pcb-srow-more{width:22px;height:22px;opacity:0;}
.${ROOT_CLS} .pcb-srow:hover .pcb-srow-more,.${ROOT_CLS} .pcb-srow-more[data-open='true']{opacity:1;}
.${ROOT_CLS} .pcb-srow:hover .pcb-srow-count{display:none;}
.${ROOT_CLS} .pcb-side .pcb-folder-input{margin:4px 0;}
.${ROOT_CLS} .pcb-main{flex:1;min-width:0;display:flex;flex-direction:column;}
.${ROOT_CLS} .pcb-list.pcb-grid-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px;align-content:start;padding:10px 12px 14px;}
.${ROOT_CLS} .pcb-grid-list .pcb-card{margin-top:0;background:var(--ui-control-active-background,rgba(255,255,255,.03));}
.${ROOT_CLS} .pcb-grid-list .pcb-empty{grid-column:1/-1;}
@media (hover:none){.${ROOT_CLS} .pcb-srow .pcb-srow-more{opacity:1;}}
/* statusbar chip */
.pcb-chip{display:inline-flex;align-items:center;justify-content:center;height:100%;min-width:22px;padding:0 4px;border:0;background:transparent;color:inherit;opacity:.75;cursor:pointer;}
.pcb-chip:hover,.pcb-chip[data-state='open']{opacity:1;}
.pcb-pop{padding:0 !important;background:transparent !important;border:0 !important;box-shadow:none !important;overflow:visible !important;-webkit-backdrop-filter:none !important;backdrop-filter:none !important;}
/* pinned prompts above the composer */
.pcb-qbar{display:flex;align-items:center;gap:6px;overflow-x:auto;scrollbar-width:none;padding:2px 2px 6px;font-family:var(--dt-font-sans,inherit);direction:ltr;}
.pcb-qbar::-webkit-scrollbar{display:none;}
.pcb-qchip{flex:0 0 auto;display:inline-flex;align-items:center;gap:6px;max-width:220px;height:26px;padding:0 10px;border-radius:999px;cursor:pointer;
  border:1px solid var(--ui-stroke-secondary,rgba(255,255,255,.1));color:var(--ui-text-primary,#eee);font:inherit;font-size:12px;
  background:color-mix(in srgb,var(--ui-bg-elevated,#151515) 72%,transparent);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);transition:background .12s,border-color .12s;}
.pcb-qchip:hover{border-color:var(--ui-text-secondary,#888);}
.pcb-qchip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;unicode-bidi:plaintext;}
.pcb-qchip .pcb-dot{display:inline-block;width:7px;height:7px;border-radius:50%;flex-shrink:0;background:var(--pcb-fc,var(--ui-text-secondary,#888));}
.pcb-qchip.pcb-qicon{padding:0 7px;opacity:.8;}

.${ROOT_CLS} *{box-sizing:border-box;}
.${ROOT_CLS} .pcb-head{display:flex;align-items:center;gap:6px;padding:14px 14px 10px;}
.${ROOT_CLS} .pcb-title{flex:1;font-size:15px;font-weight:600;letter-spacing:-.01em;}
.${ROOT_CLS} .pcb-ib{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:8px;border:0;background:transparent;
  color:var(--ui-text-secondary,#999);cursor:pointer;transition:background .12s,color .12s;}
.${ROOT_CLS} .pcb-ib:hover{background:var(--ui-control-active-background,rgba(255,255,255,.07));color:var(--ui-text-primary,#eee);}
.${ROOT_CLS} .pcb-search{margin:0 14px 10px;display:flex;align-items:center;gap:8px;height:32px;padding:0 10px;border-radius:9px;
  background:var(--ui-control-active-background,rgba(255,255,255,.05));color:var(--ui-text-secondary,#999);}
.${ROOT_CLS} .pcb-search input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:var(--ui-text-primary,#eee);font:inherit;font-size:13px;unicode-bidi:plaintext;}
.${ROOT_CLS} .pcb-folderbar{display:flex;align-items:center;gap:4px;padding:0 14px 8px;font-size:11px;color:var(--ui-text-secondary,#999);}
.${ROOT_CLS} .pcb-folderbar span{flex:1;}
.${ROOT_CLS} .pcb-link{border:0;background:transparent;color:var(--ui-text-secondary,#999);font:inherit;font-size:11px;cursor:pointer;padding:2px 6px;border-radius:6px;}
.${ROOT_CLS} .pcb-link:hover{color:var(--ui-text-primary,#eee);background:var(--ui-control-active-background,rgba(255,255,255,.06));}
.${ROOT_CLS} .pcb-link.pcb-danger:hover,.${ROOT_CLS} .pcb-link.pcb-armed{color:#ff6b6b;}
.${ROOT_CLS} .pcb-folder-input{height:28px;padding:4px 8px;font-size:12px;}
.${ROOT_CLS} .pcb-list{flex:1;min-height:0;overflow-y:auto;padding:2px 10px 12px;border-top:1px solid var(--ui-stroke-tertiary,rgba(255,255,255,.05));}
.${ROOT_CLS} .pcb-list{scrollbar-width:thin;scrollbar-color:var(--ui-stroke-secondary,rgba(255,255,255,.12)) transparent;}
.${ROOT_CLS} .pcb-list::-webkit-scrollbar{width:6px;}
.${ROOT_CLS} .pcb-list::-webkit-scrollbar-track{background:transparent;}
.${ROOT_CLS} .pcb-list::-webkit-scrollbar-thumb{background:var(--ui-stroke-secondary,rgba(255,255,255,.12));border-radius:3px;}
.${ROOT_CLS} .pcb-sec{display:flex;align-items:center;gap:6px;padding:14px 4px 4px;font-size:10.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--ui-text-secondary,#888);opacity:.8;}
.${ROOT_CLS} .pcb-sec svg{width:11px;height:11px;}
.${ROOT_CLS} .pcb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px;padding-top:6px;}
.${ROOT_CLS} .pcb-tile{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:104px;padding:14px 8px 10px;border-radius:12px;cursor:pointer;
  background:var(--ui-control-active-background,rgba(255,255,255,.035));border:1px solid var(--ui-stroke-tertiary,rgba(255,255,255,.05));color:var(--ui-text-primary,#eee);transition:background .12s,border-color .12s,transform .12s;outline:0;}
.${ROOT_CLS} .pcb-tile:hover,.${ROOT_CLS} .pcb-tile:focus-visible{border-color:var(--ui-stroke-secondary,rgba(255,255,255,.12));transform:translateY(-1px);}
.${ROOT_CLS} .pcb-tile-icon{color:var(--dt-primary,var(--ui-text-primary,#eee));display:flex;}
.${ROOT_CLS} .pcb-tile-name{max-width:100%;font-size:12.5px;font-weight:600;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;unicode-bidi:plaintext;}
.${ROOT_CLS} .pcb-tile-count{font-size:10.5px;color:var(--ui-text-secondary,#888);}
.${ROOT_CLS} .pcb-tile-pin{position:absolute;top:4px;right:4px;width:24px !important;height:24px !important;opacity:0;}
.${ROOT_CLS} .pcb-tile:hover .pcb-tile-pin,.${ROOT_CLS} .pcb-tile-pin[data-on='true']{opacity:1;}
@media (hover:none){.${ROOT_CLS} .pcb-tile-pin{opacity:1;}}
.${ROOT_CLS} .pcb-tile-add{background:transparent;border-style:dashed;color:var(--ui-text-secondary,#888);}
.${ROOT_CLS} .pcb-tile-add .pcb-tile-icon{color:var(--ui-text-secondary,#888);}
.${ROOT_CLS} .pcb-tile-add .pcb-tile-name{font-weight:500;}
.${ROOT_CLS} .pcb-tile-form{cursor:default;grid-column:span 2;}
.${ROOT_CLS} .pcb-tile-actions{display:flex;gap:4px;}
.${ROOT_CLS} .pcb-head-input{flex:1;height:28px;padding:4px 8px;}
.${ROOT_CLS} .pcb-pin[data-on='true']{color:var(--dt-primary,var(--ui-text-primary,#eee));opacity:1 !important;}
.${ROOT_CLS} .pcb-tag{display:inline-flex;align-items:center;gap:4px;}
.${ROOT_CLS} .pcb-tile[data-color] .pcb-tile-icon{color:var(--pcb-fc);}
.${ROOT_CLS} .pcb-card-head{display:flex;align-items:center;gap:8px;margin-bottom:3px;}
.${ROOT_CLS} .pcb-card-head .pcb-card-title{flex:1;min-width:0;margin-bottom:0;}
.${ROOT_CLS} .pcb-card-head .pcb-tag{flex:0 1 auto;max-width:48%;min-width:0;padding:2px 8px 2px 7px;border-radius:999px;background:var(--ui-control-active-background,rgba(255,255,255,.05));opacity:1;}
.${ROOT_CLS} .pcb-card-head .pcb-tag{overflow:hidden;text-overflow:ellipsis;}
.${ROOT_CLS} .pcb-foot-gap{flex:1;}
.${ROOT_CLS} .pcb-tag-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${ROOT_CLS} .pcb-card[data-color]{background:color-mix(in srgb,var(--pcb-fc) 11%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--pcb-fc) 20%,transparent);}
.${ROOT_CLS} .pcb-card[data-color]:hover{background:color-mix(in srgb,var(--pcb-fc) 16%,transparent);}
.${ROOT_CLS} .pcb-card[data-color] .pcb-tag{color:color-mix(in srgb,var(--pcb-fc) 70%,var(--ui-text-primary,#eee));background:color-mix(in srgb,var(--pcb-fc) 16%,transparent);}
.${ROOT_CLS} .pcb-tile-more{position:absolute;top:4px;left:4px;width:24px !important;height:24px !important;opacity:0;}
.${ROOT_CLS} .pcb-tile:hover .pcb-tile-more,.${ROOT_CLS} .pcb-tile-more[data-open='true']{opacity:1;}
@media (hover:none){.${ROOT_CLS} .pcb-tile-more{opacity:1;}}
.${ROOT_CLS} .pcb-dot{display:inline-block;width:7px;height:7px;border-radius:50%;flex-shrink:0;background:var(--pcb-fc,var(--ui-text-secondary,#888));}
.${ROOT_CLS} .pcb-title .pcb-dot{width:8px;height:8px;margin-right:7px;vertical-align:1px;}
.${ROOT_CLS} .pcb-menu-layer{position:absolute;inset:0;pointer-events:none;z-index:5;}
.${ROOT_CLS} .pcb-menu{position:absolute;pointer-events:auto;min-width:190px;max-width:240px;max-height:min(360px,calc(100% - 16px));overflow-y:auto;padding:6px;border-radius:12px;
  background:var(--ui-bg-elevated,#1a1a1a);border:1px solid var(--ui-stroke-secondary,rgba(255,255,255,.1));box-shadow:0 14px 36px rgba(0,0,0,.38),0 2px 6px rgba(0,0,0,.2);
  animation:pcb-pop .12s ease-out;}
@keyframes pcb-pop{from{opacity:0;transform:translateY(-4px) scale(.98);}to{opacity:1;transform:none;}}
.${ROOT_CLS} .pcb-menu-label{padding:6px 8px 4px;font-size:10px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--ui-text-secondary,#888);opacity:.8;}
.${ROOT_CLS} .pcb-swatches{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;padding:4px 8px 8px;}
.${ROOT_CLS} .pcb-swatch{position:relative;width:24px;height:24px;border-radius:50%;border:0;padding:0;cursor:pointer;background:var(--sw);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);transition:transform .1s;}
.${ROOT_CLS} .pcb-swatch:hover{transform:scale(1.1);}
.${ROOT_CLS} .pcb-swatch[data-on='true']{box-shadow:0 0 0 2px var(--ui-bg-elevated,#1a1a1a),0 0 0 3.5px var(--sw);}
.${ROOT_CLS} .pcb-swatch.pcb-sw-none{background:transparent;box-shadow:inset 0 0 0 1px var(--ui-stroke-secondary,rgba(255,255,255,.2));}
.${ROOT_CLS} .pcb-swatch.pcb-sw-none::after{content:'';position:absolute;left:4px;right:4px;top:50%;height:1px;background:var(--ui-text-secondary,#888);transform:rotate(-45deg);}
.${ROOT_CLS} .pcb-swatch.pcb-sw-none[data-on='true']{box-shadow:0 0 0 2px var(--ui-bg-elevated,#1a1a1a),0 0 0 3.5px var(--ui-text-secondary,#888);}
.${ROOT_CLS} .pcb-mi{display:flex;align-items:center;gap:9px;width:100%;height:32px;padding:0 9px;border:0;border-radius:8px;background:transparent;color:var(--ui-text-primary,#eee);
  font:inherit;font-size:12.5px;text-align:left;cursor:pointer;unicode-bidi:plaintext;}
.${ROOT_CLS} .pcb-mi:hover{background:var(--ui-control-active-background,rgba(255,255,255,.06));}
.${ROOT_CLS} .pcb-mi svg{flex-shrink:0;color:var(--ui-text-secondary,#999);}
.${ROOT_CLS} .pcb-mi span.pcb-mi-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${ROOT_CLS} .pcb-mi[data-current='true']{color:var(--ui-text-secondary,#999);cursor:default;}
.${ROOT_CLS} .pcb-mi[data-current='true']:hover{background:transparent;}
.${ROOT_CLS} .pcb-mi.pcb-mi-danger{color:#e58f8f;}
.${ROOT_CLS} .pcb-mi.pcb-mi-danger svg{color:#e58f8f;}
.${ROOT_CLS} .pcb-mi.pcb-mi-danger[data-armed='true']{background:rgba(229,143,143,.12);}
.${ROOT_CLS} .pcb-mi-sep{height:1px;margin:5px 4px;background:var(--ui-stroke-tertiary,rgba(255,255,255,.06));}
.${ROOT_CLS} .pcb-card{position:relative;padding:10px 10px 8px;margin-top:6px;border-radius:10px;cursor:default;transition:background .12s;}
.${ROOT_CLS} .pcb-card:hover{background:var(--ui-control-active-background,rgba(255,255,255,.05));}
.${ROOT_CLS} .pcb-card-title{font-size:13px;font-weight:600;margin-bottom:3px;unicode-bidi:plaintext;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${ROOT_CLS} .pcb-card-text{font-size:12.5px;line-height:1.55;color:var(--ui-text-secondary,#aaa);white-space:pre-wrap;word-break:break-word;unicode-bidi:plaintext;
  display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;}
.${ROOT_CLS} .pcb-card-foot{display:flex;align-items:center;gap:4px;margin-top:8px;}
.${ROOT_CLS} .pcb-tag{flex:1;min-width:0;font-size:10.5px;color:var(--ui-text-secondary,#888);opacity:.75;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;unicode-bidi:plaintext;}
.${ROOT_CLS} .pcb-btn{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 9px;border-radius:7px;border:1px solid var(--ui-stroke-secondary,rgba(255,255,255,.08));
  background:transparent;color:var(--ui-text-primary,#eee);font:inherit;font-size:11.5px;cursor:pointer;transition:background .12s,border-color .12s;}
.${ROOT_CLS} .pcb-btn:hover{background:var(--ui-control-active-background,rgba(255,255,255,.07));}
.${ROOT_CLS} .pcb-btn.pcb-primary{background:var(--ui-text-primary,#eee);color:var(--ui-bg-elevated,#151515);border-color:transparent;}
.${ROOT_CLS} .pcb-btn.pcb-primary:hover{opacity:.88;}
.${ROOT_CLS} .pcb-card .pcb-ib{width:26px;height:26px;opacity:0;}
.${ROOT_CLS} .pcb-card:hover .pcb-ib,.${ROOT_CLS} .pcb-card:focus-within .pcb-ib{opacity:1;}
@media (hover:none){.${ROOT_CLS} .pcb-card .pcb-ib{opacity:1;}}
.${ROOT_CLS} .pcb-empty{padding:40px 20px;text-align:center;font-size:12.5px;line-height:1.6;color:var(--ui-text-secondary,#888);}
.${ROOT_CLS} .pcb-form{display:flex;flex-direction:column;gap:8px;padding:12px 14px 14px;flex:1;min-height:0;border-top:1px solid var(--ui-stroke-tertiary,rgba(255,255,255,.05));}
.${ROOT_CLS} .pcb-input,.${ROOT_CLS} .pcb-textarea,.${ROOT_CLS} .pcb-select{width:100%;border-radius:9px;border:1px solid var(--ui-stroke-secondary,rgba(255,255,255,.08));
  background:var(--ui-control-active-background,rgba(255,255,255,.04));color:var(--ui-text-primary,#eee);font:inherit;font-size:13px;outline:0;padding:8px 10px;unicode-bidi:plaintext;}
.${ROOT_CLS} .pcb-input:focus,.${ROOT_CLS} .pcb-textarea:focus,.${ROOT_CLS} .pcb-select:focus{border-color:var(--ui-text-secondary,#888);}
.${ROOT_CLS} .pcb-textarea{flex:1;min-height:160px;resize:none;line-height:1.6;}
.${ROOT_CLS} .pcb-select{appearance:none;cursor:pointer;}
.${ROOT_CLS} .pcb-select option{background:var(--ui-bg-elevated,#151515);color:var(--ui-text-primary,#eee);}
.${ROOT_CLS} .pcb-form-foot{display:flex;justify-content:flex-end;gap:6px;}
.${ROOT_CLS} .pcb-toast{position:absolute;left:50%;bottom:16px;transform:translate(-50%,8px);opacity:0;pointer-events:none;padding:6px 12px;border-radius:8px;font-size:12px;
  background:var(--ui-text-primary,#eee);color:var(--ui-bg-elevated,#151515);transition:opacity .15s,transform .15s;}
.${ROOT_CLS} .pcb-toast[data-show='true']{opacity:1;transform:translate(-50%,0);}
.${ROOT_CLS} .pcb-sync{font-size:10.5px;color:var(--ui-text-secondary,#888);opacity:.7;padding:0 4px;}
`

// ── data ────────────────────────────────────────────────────────────────────
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
const emptyLib = () => ({ v: 2, folders: [], prompts: [], deleted: {}, updatedAt: 0 })
const str = (x, max) => (typeof x === 'string' ? x.slice(0, max) : '')

// Validates every field: ids land in HTML attributes, so only safe ids survive
// (imported files are untrusted); colours must be from the palette.
function normalize(raw) {
  try {
    const d = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!d || typeof d !== 'object') return null
    const base = Number(d.updatedAt) || 0
    const deleted = {}
    if (d.deleted && typeof d.deleted === 'object') {
      for (const [k, v] of Object.entries(d.deleted)) if (SAFE_ID.test(k) && Number(v)) deleted[k] = Number(v)
    }
    const folders = (Array.isArray(d.folders) ? d.folders : [])
      .filter(f => f && SAFE_ID.test(String(f.id)) && typeof f.name === 'string')
      .map(f => ({
        id: String(f.id), name: str(f.name, 200), color: colorHex(f.color) ? f.color : undefined, pinned: !!f.pinned,
        createdAt: Number(f.createdAt) || undefined, updatedAt: Number(f.updatedAt) || base
      }))
    const prompts = (Array.isArray(d.prompts) ? d.prompts : [])
      .filter(p => p && SAFE_ID.test(String(p.id)) && typeof p.text === 'string')
      .map(p => ({
        id: String(p.id), title: str(p.title, 300), text: str(p.text, 200000),
        folderId: SAFE_ID.test(String(p.folderId)) ? String(p.folderId) : null, pinned: !!p.pinned,
        order: Number.isFinite(p.order) ? p.order : undefined,
        createdAt: Number(p.createdAt) || undefined, updatedAt: Number(p.updatedAt) || base
      }))
    return { v: 2, folders, prompts, deleted, updatedAt: base }
  } catch {
    return null
  }
}

// manual order when set (drag), otherwise newest first
const orderOf = p => (Number.isFinite(p.order) ? p.order : -(p.createdAt || p.updatedAt || 0))
const byOrder = (x, y) => orderOf(x) - orderOf(y)

// per-item merge: newest edit of each prompt/folder wins, deletions are tombstones
function mergeLibs(a, b) {
  const deleted = { ...a.deleted }
  for (const [k, v] of Object.entries(b.deleted)) deleted[k] = Math.max(deleted[k] || 0, v)
  const cutoff = Date.now() - TOMBSTONE_DAYS * 864e5
  for (const k of Object.keys(deleted)) if (deleted[k] < cutoff) delete deleted[k]
  const pick = (xs, ys) => {
    const order = []
    const map = new Map()
    for (const x of [...xs, ...ys]) {
      const cur = map.get(x.id)
      if (!cur) order.push(x.id)
      if (!cur || x.updatedAt > cur.updatedAt) map.set(x.id, x)
    }
    return order.map(id => map.get(id)).filter(x => !(deleted[x.id] >= x.updatedAt))
  }
  return {
    v: 2,
    folders: pick(a.folders, b.folders),
    prompts: pick(a.prompts, b.prompts).sort(byOrder),
    deleted,
    updatedAt: Math.max(a.updatedAt, b.updatedAt)
  }
}

const sig = l => JSON.stringify([l.folders, l.prompts, l.deleted])

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return
  const st = document.createElement('style')
  st.id = STYLE_ID
  st.textContent = CSS
  document.head.appendChild(st)
}

// ── controller ───────────────────────────────────────────────────────────────

// ── Glasswork bridge (read-only) ─────────────────────────────────────────────
// Glasswork paints grain (::before) and light gradients (::after) on a fixed
// full-window backdrop. A blurred panel hides them, so we mirror the computed
// layers onto the panel. Lights are sized to the viewport and offset by the
// panel's position so they line up with the window's lights exactly.
const GW_BACKDROP = 'hermes-glasswork-backdrop'
const GW_STYLE = 'hermes-glasswork-style'
function syncGlass(r) {
  const d = r && r.querySelector('.pcb-drawer')
  if (!d) return
  const gw = document.getElementById(GW_BACKDROP)
  const on = !!gw && getComputedStyle(gw).display !== 'none'
  r.dataset.gw = on ? 'on' : 'off'
  if (!on) return
  const a = getComputedStyle(gw, '::before')
  const b = getComputedStyle(gw, '::after')
  const box = d.getBoundingClientRect()
  const s = d.style
  s.setProperty('--gw-grain', a.backgroundImage || 'none')
  s.setProperty('--gw-grain-size', a.backgroundSize || 'auto')
  s.setProperty('--gw-grain-pos', a.backgroundPosition || '0 0')
  s.setProperty('--gw-grain-op', a.opacity || '0')
  s.setProperty('--gw-grain-blend', a.mixBlendMode || 'normal')
  s.setProperty('--gw-lights', b.backgroundImage || 'none')
  s.setProperty('--gw-lights-op', b.opacity || '1')
  s.setProperty('--gw-lights-blend', b.mixBlendMode || 'normal')
  s.setProperty('--gw-lx', `${-Math.round(box.left)}px`)
  s.setProperty('--gw-ly', `${-Math.round(box.top)}px`)
}

function watchGlass(r) {
  let raf = 0
  const kick = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; syncGlass(r) }) }
  const t1 = setTimeout(kick, 30)
  const t2 = setTimeout(kick, 260) // after the popover's open animation settles
  const mo = new MutationObserver(kick)
  const st = document.getElementById(GW_STYLE)
  if (st) mo.observe(st, { childList: true, characterData: true, subtree: true })
  const gw = document.getElementById(GW_BACKDROP)
  if (gw) mo.observe(gw, { attributes: true, attributeFilter: ['style'] })
  mo.observe(document.head, { childList: true }) // Glasswork toggled on/off
  window.addEventListener('resize', kick)
  let ro = null
  try { ro = new ResizeObserver(kick); ro.observe(r) } catch {}
  const t3 = setTimeout(kick, 700)
  return () => { clearTimeout(t3); if (ro) ro.disconnect(); clearTimeout(t1); clearTimeout(t2); cancelAnimationFrame(raf); mo.disconnect(); window.removeEventListener('resize', kick) }
}

function createController(ctx, ui) {
  let lib = normalize(ctx.storage.get(CACHE_KEY, null)) || emptyLib()
  let folder = ALL
  let query = ''
  let editing = null // null | { id?, title, text, folderId }
  let folderEdit = null // null | { id?, name }
  let menu = null // null | { kind: 'folder' | 'move' | 'more', id, anchor }
  let armed = '' // two-step delete: key of the armed button
  let armTimer = 0
  let sel = -1 // keyboard selection in the visible card list
  let dragId = null
  let root = null // active mount
  const mounts = [] // { el, root, opts }
  let toastTimer = 0
  let fileTimer = 0
  let pendingToast = ''
  const listeners = new Set()
  const cleanups = []

  const layout = () => (current() && current().opts.layout) || ui.$layout.get()
  const current = () => mounts.find(m => m.root === root) || null
  const notify = () => listeners.forEach(f => { try { f() } catch {} })

  // ── persistence: ctx.storage (instant) + ctx.files data folder (durable, debounced) ──
  function persist() {
    ctx.storage.set(CACHE_KEY, lib)
    clearTimeout(fileTimer)
    fileTimer = setTimeout(() => {
      if (ctx.files && typeof ctx.files.writeText === 'function') void ctx.files.writeText('data', DATA_FILE, JSON.stringify(lib)).catch(() => {})
    }, 600)
  }

  async function loadFile() {
    try {
      if (!ctx.files || typeof ctx.files.readText !== 'function') return
      const r = await ctx.files.readText('data', DATA_FILE)
      if (!r || !r.ok) return
      const disk = normalize(r.text)
      if (!disk) return
      const merged = mergeLibs(lib, disk)
      if (sig(merged) !== sig(lib)) { lib = merged; ctx.storage.set(CACHE_KEY, lib); render(); notify() }
      if (sig(merged) !== sig(disk)) persist()
    } catch {}
  }

  function seedIfNew() {
    if (ctx.storage.get(SEEDED_KEY, false)) return
    ctx.storage.set(SEEDED_KEY, true)
    if (lib.prompts.length || lib.folders.length) return
    const now = Date.now()
    STARTERS.forEach(([title, text], i) => lib.prompts.push({ id: uid() + i, title, text, folderId: null, order: i, createdAt: now, updatedAt: now }))
    lib.updatedAt = now
    persist()
    render()
    notify()
  }

  function commit(mutator) {
    mutator(lib, Date.now())
    lib.prompts.sort(byOrder)
    lib.updatedAt = Date.now()
    persist()
    render()
    notify()
  }

  // ── actions ──
  async function copyText(text, okMsg = 'Copied') {
    try { await writeClipboardText(text); toast(okMsg) } catch {
      try { await navigator.clipboard.writeText(text); toast(okMsg) } catch { toast('Copy failed') }
    }
  }

  async function insertText(text, sessionId = null) {
    let ok = false
    try {
      ok = !!(host.composer && typeof host.composer.insertText === 'function') && (await host.composer.insertText(sessionId, text, { mode: 'block' }))
    } catch { ok = false }
    if (!ok) {
      try { await writeClipboardText(text) } catch {}
      toast('No active composer — copied instead')
    }
    return ok
  }

  async function insertPrompt(p) {
    if (await insertText(p.text)) close()
  }

  function savePrompt(form) {
    const text = form.text.trim()
    if (!text) { toast('Prompt is empty'); return }
    const title = form.title.trim()
    const folderId = form.folderId && form.folderId !== NONE ? form.folderId : null
    commit((l, now) => {
      if (form.id) {
        const p = l.prompts.find(x => x.id === form.id)
        if (p) Object.assign(p, { title, text, folderId, updatedAt: now })
      } else {
        const top = l.prompts.length ? Math.min(...l.prompts.map(orderOf)) : 0
        l.prompts.unshift({ id: uid(), title, text, folderId, order: top - 1, createdAt: now, updatedAt: now })
      }
    })
    editing = null
    render()
  }

  // first click arms, second click (within 3s) confirms — no native dialogs
  function confirmArm(key) {
    if (armed === key) { armed = ''; clearTimeout(armTimer); return true }
    armed = key
    clearTimeout(armTimer)
    armTimer = setTimeout(() => { armed = ''; render() }, 3000)
    render()
    return false
  }

  function deletePrompt(p) {
    if (!confirmArm('p:' + p.id)) return
    commit((l, now) => { l.prompts = l.prompts.filter(x => x.id !== p.id); l.deleted[p.id] = now })
  }

  function saveFolder(name) {
    name = (name || '').trim()
    const fe = folderEdit
    folderEdit = null
    if (!name) { render(); return }
    if (fe && fe.id) {
      commit((l, now) => { const t = l.folders.find(x => x.id === fe.id); if (t) { t.name = name; t.updatedAt = now } })
    } else {
      const id = uid()
      commit((l, now) => { l.folders.push({ id, name, createdAt: now, updatedAt: now }) })
      folder = id
      render()
    }
  }

  function deleteFolder(id) {
    const f = lib.folders.find(x => x.id === id)
    if (!f) return
    if (!confirmArm('f:' + id)) return
    commit((l, now) => {
      l.folders = l.folders.filter(x => x.id !== id)
      l.deleted[id] = now
      l.prompts.forEach(p => { if (p.folderId === id) { p.folderId = null; p.updatedAt = now } })
    })
    folder = ALL
    render()
  }

  // drag reorder: move a before/after b in the global order, renumber
  function reorder(aId, bId, after) {
    if (aId === bId) return
    commit((l, now) => {
      const list = l.prompts.slice().sort(byOrder)
      const a = list.find(p => p.id === aId)
      if (!a) return
      list.splice(list.indexOf(a), 1)
      const bi = list.findIndex(p => p.id === bId)
      if (bi < 0) return
      list.splice(after ? bi + 1 : bi, 0, a)
      list.forEach((p, i) => { if (p.order !== i) { p.order = i; p.updatedAt = now } })
      l.prompts = list
    })
  }

  // ── import / export ──
  function exportFile() {
    const data = JSON.stringify({ app: 'prompty', version: VERSION, exportedAt: new Date().toISOString(), ...lib }, null, 2)
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `prompty-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    toast(`Exported ${lib.prompts.length} prompt${lib.prompts.length === 1 ? '' : 's'}`)
  }

  function importText(text) {
    if (typeof text !== 'string' || text.length > MAX_IMPORT_CHARS) { toast('File too large (4 MB max)'); return }
    let raw
    try { raw = JSON.parse(text) } catch { toast('Not a valid JSON file'); return }
    // also accept a bare array of { title, text }
    if (Array.isArray(raw)) {
      const now = Date.now()
      raw = { prompts: raw.map((p, i) => ({ id: uid() + i, title: p && p.title, text: p && (p.text ?? p.prompt ?? p.content), createdAt: now, updatedAt: now })) }
    }
    const incoming = normalize(raw)
    if (!incoming || !incoming.prompts.length && !incoming.folders.length) { toast('No prompts found in file'); return }
    const before = lib.prompts.length
    commit(l => {
      const merged = mergeLibs(l, incoming)
      l.folders = merged.folders
      l.prompts = merged.prompts
      l.deleted = merged.deleted
    })
    const added = lib.prompts.length - before
    toast(added > 0 ? `Imported ${added} new prompt${added === 1 ? '' : 's'}` : 'Library already up to date')
  }

  function importFile() {
    // body-level input: the OS file dialog blurs the window and can close the popover
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.style.display = 'none'
    input.addEventListener('change', async () => {
      const f = input.files && input.files[0]
      input.remove()
      if (!f) return
      if (f.size > MAX_IMPORT_CHARS) { toast('File too large (4 MB max)'); return }
      importText(await f.text())
    }, { once: true })
    document.body.appendChild(input)
    input.click()
  }

  function setLayout(next) {
    ui.$layout.set(next)
    ui.saveSettings()
    menu = null
    if (root) root.dataset.layout = layout()
    render()
  }

  function toggleQuickBar() {
    ui.$quick.set(!ui.$quick.get())
    ui.saveSettings()
    renderMenu()
    toast(ui.$quick.get() ? 'Pinned prompts show above the composer' : 'Composer strip hidden')
  }

  // ── mount (popover / page) ──
  function toast(msg) {
    const t = root && root.querySelector('.pcb-toast')
    if (!t) { pendingToast = msg; return }
    t.textContent = msg
    t.dataset.show = 'true'
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { t.dataset.show = 'false' }, 1600)
  }

  function close() {
    const m = current()
    if (m && typeof m.opts.onClose === 'function') m.opts.onClose()
  }

  // One level back; true when something was dismissed (so Esc must not close the popover).
  function escape() {
    if (menu) { closeMenu(); return true }
    if (folderEdit) { folderEdit = null; render(); return true }
    if (editing) { editing = null; render(); return true }
    if (query) { query = ''; sel = -1; render(); return true }
    return false
  }

  function activate(r) {
    if (root === r) return
    root = r
    menu = null
    render()
  }

  function mount(el, opts = {}) {
    ensureStyle()
    const r = document.createElement('div')
    r.className = ROOT_CLS
    r.dataset.page = opts.page ? 'true' : 'false'
    r.dataset.side = opts.side ? 'true' : 'false'
    r.innerHTML = `<aside class="pcb-drawer" role="dialog" aria-label="${LABEL}"><div class="pcb-body"></div><div class="pcb-menu-layer"></div><div class="pcb-toast"></div></aside>`
    const m = { el, root: r, opts }
    // keep app shortcuts (Enter-to-send…) from firing while typing here
    r.addEventListener('keydown', e => onKeyDown(e, r))
    r.addEventListener('click', e => { activate(r); onClick(e) })
    r.addEventListener('input', e => {
      if (e.target.matches('.pcb-search input')) { query = e.target.value; sel = query.trim() ? 0 : -1; renderList() }
    })
    r.addEventListener('dragstart', onDragStart)
    r.addEventListener('dragover', onDragOver)
    r.addEventListener('dragleave', e => { const c = e.target.closest && e.target.closest('.pcb-card'); if (c) c.classList.remove('pcb-drop-before', 'pcb-drop-after') })
    r.addEventListener('drop', onDrop)
    r.addEventListener('dragend', clearDrag)
    el.appendChild(r)
    m.unglass = watchGlass(r)
    mounts.push(m)
    root = r
    r.dataset.layout = layout()
    render()
    if (pendingToast) { const t = pendingToast; pendingToast = ''; setTimeout(() => toast(t), 50) }
    if (opts.focusSearch !== false && !editing) setTimeout(() => r.querySelector('.pcb-search input')?.focus(), 60)
    return () => unmount(r)
  }

  function unmount(r) {
    const i = mounts.findIndex(m => m.root === r)
    if (i < 0) return
    const [m] = mounts.splice(i, 1)
    if (m.unglass) m.unglass()
    r.remove()
    if (!m.opts.page) { editing = null; folderEdit = null; query = ''; sel = -1 }
    menu = null
    if (root === r) {
      root = mounts.length ? mounts[mounts.length - 1].root : null
      if (root) render()
    }
  }

  function onKeyDown(e, r) {
    activate(r)
    const t = e.target
    if (e.key === 'Enter' && t.matches('.pcb-folder-input')) {
      e.preventDefault()
      saveFolder(t.value)
    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && t.matches('.pcb-textarea, .pcb-form .pcb-input')) {
      e.preventDefault()
      root.querySelector('[data-act="save"]')?.click()
    } else if (t.matches('.pcb-search input') && /^(ArrowDown|ArrowUp|Enter)$/.test(e.key)) {
      const cards = [...root.querySelectorAll('.pcb-list .pcb-card')]
      if (cards.length) {
        e.preventDefault()
        if (e.key === 'ArrowDown') sel = Math.min(sel + 1, cards.length - 1)
        else if (e.key === 'ArrowUp') sel = Math.max(sel - 1, 0)
        else {
          const p = lib.prompts.find(x => x.id === cards[Math.max(sel, 0)].dataset.id)
          if (p) void (e.metaKey || e.ctrlKey ? copyText(p.text) : insertPrompt(p))
        }
        paintSel()
      }
    } else if (e.key === 'Escape' && !current()?.opts.radixEscape) {
      // the popover routes Esc through onEscapeKeyDown instead
      e.preventDefault()
      if (!escape()) close()
    }
    e.stopPropagation()
  }

  function paintSel() {
    const cards = root ? [...root.querySelectorAll('.pcb-list .pcb-card')] : []
    cards.forEach((c, i) => { c.dataset.sel = i === sel ? 'true' : 'false' })
    if (cards[sel]) cards[sel].scrollIntoView({ block: 'nearest' })
  }

  // ── drag reorder ──
  function clearDrag() {
    dragId = null
    root && root.querySelectorAll('.pcb-dragging, .pcb-drop-before, .pcb-drop-after').forEach(c => c.classList.remove('pcb-dragging', 'pcb-drop-before', 'pcb-drop-after'))
  }
  function onDragStart(e) {
    const c = e.target.closest && e.target.closest('.pcb-card[draggable="true"]')
    if (!c) return
    dragId = c.dataset.id
    c.classList.add('pcb-dragging')
    try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', '') } catch {}
  }
  function dropSide(c, e) {
    const r = c.getBoundingClientRect()
    const grid = c.parentElement && c.parentElement.classList.contains('pcb-grid-list')
    return grid ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2
  }
  function onDragOver(e) {
    if (!dragId) return
    const c = e.target.closest && e.target.closest('.pcb-card')
    if (!c || c.dataset.id === dragId) return
    e.preventDefault()
    const after = dropSide(c, e)
    c.classList.toggle('pcb-drop-after', after)
    c.classList.toggle('pcb-drop-before', !after)
  }
  function onDrop(e) {
    if (!dragId) return
    const c = e.target.closest && e.target.closest('.pcb-card')
    const a = dragId
    if (c && c.dataset.id !== a) { e.preventDefault(); const after = dropSide(c, e); clearDrag(); reorder(a, c.dataset.id, after) } else clearDrag()
  }

  // ── menus: folder options, move-to-folder, and "more" (layout, strip, import/export) ──
  function openMenu(kind, id, anchor) {
    if (menu && menu.kind === kind && menu.id === id) return closeMenu()
    armed = ''
    menu = { kind, id, anchor }
    renderMenu()
  }

  function closeMenu() {
    if (!menu) return
    menu = null
    if (armed.startsWith('m:')) armed = ''
    renderMenu()
  }

  const check = on => (on ? `<i class="pcb-mi-check">${ICON.check}</i>` : '')

  function renderMenu() {
    const layer = root && root.querySelector('.pcb-menu-layer')
    if (!layer) return
    root.querySelectorAll('[data-open="true"]').forEach(b => (b.dataset.open = 'false'))
    if (!menu) { layer.innerHTML = ''; return }
    let html = ''
    if (menu.kind === 'more') {
      const lay = layout()
      const fixed = !!(current() && current().opts.layout)
      html = `${fixed ? '' : `<div class="pcb-menu-label">Layout</div>
        <button class="pcb-mi" data-act="set-layout" data-layout="vertical">${ICON.layoutV}<span class="pcb-mi-name">Vertical</span>${check(lay === 'vertical')}</button>
        <button class="pcb-mi" data-act="set-layout" data-layout="horizontal">${ICON.layoutH}<span class="pcb-mi-name">Horizontal</span>${check(lay === 'horizontal')}</button>
        <div class="pcb-mi-sep"></div>`}
        ${ui.canSide && !(current() && current().opts.side) ? `<button class="pcb-mi" data-act="open-side">${ICON.side}<span class="pcb-mi-name">Open in side panel</span></button>
        <div class="pcb-mi-sep"></div>` : ''}
        <button class="pcb-mi" data-act="toggle-quick">${ICON.bar}<span class="pcb-mi-name">Pinned strip above composer</span>${check(ui.$quick.get())}</button>
        <div class="pcb-mi-sep"></div>
        <div class="pcb-menu-label">Library</div>
        <button class="pcb-mi" data-act="export">${ICON.download}<span class="pcb-mi-name">Export JSON file</span></button>
        <button class="pcb-mi" data-act="copy-json">${ICON.copy}<span class="pcb-mi-name">Copy library as JSON</span></button>
        <button class="pcb-mi" data-act="import">${ICON.upload}<span class="pcb-mi-name">Import JSON file…</span></button>`
    } else if (menu.kind === 'folder') {
      const f = lib.folders.find(x => x.id === menu.id)
      if (!f) { menu = null; layer.innerHTML = ''; return }
      const sw = FOLDER_COLORS.map(([key, name, hex]) =>
        `<button class="pcb-swatch" style="--sw:${hex}" data-act="set-color" data-color="${key}" data-on="${f.color === key}" title="${name}" aria-label="${name}"></button>`).join('')
      const delArmed = armed === 'm:del:' + f.id
      html = `<div class="pcb-menu-label">Color</div>
        <div class="pcb-swatches"><button class="pcb-swatch pcb-sw-none" data-act="set-color" data-color="" data-on="${!f.color}" title="Default" aria-label="Default"></button>${sw}</div>
        <div class="pcb-mi-sep"></div>
        <button class="pcb-mi" data-act="menu-pin">${f.pinned ? ICON.pinOn : ICON.pin}<span class="pcb-mi-name">${f.pinned ? 'Unpin folder' : 'Pin folder'}</span></button>
        <button class="pcb-mi" data-act="menu-rename">${ICON.edit}<span class="pcb-mi-name">Rename</span></button>
        <button class="pcb-mi pcb-mi-danger" data-act="menu-delete" data-armed="${delArmed}">${ICON.trash}<span class="pcb-mi-name">${delArmed ? 'Click again to delete' : 'Delete folder'}</span></button>`
    } else {
      const p = lib.prompts.find(x => x.id === menu.id)
      if (!p) { menu = null; layer.innerHTML = ''; return }
      const row = (fid, name, style) => {
        const cur = (p.folderId || '') === fid
        return `<button class="pcb-mi" data-act="move-to" data-folder="${fid}" data-current="${cur}"><i class="pcb-dot" style="${style}"></i><span class="pcb-mi-name" dir="auto">${esc(name)}</span>${cur ? ICON.check : ''}</button>`
      }
      html = `<div class="pcb-menu-label">Move to</div>
        ${row('', 'No folder', '--pcb-fc:transparent;box-shadow:inset 0 0 0 1px var(--ui-text-secondary,#888)')}
        ${pinFirst(lib.folders).map(f => row(f.id, f.name, dotStyle(f.id))).join('')}
        ${lib.folders.length ? '' : '<div class="pcb-menu-label" style="text-transform:none;letter-spacing:0;font-weight:400">No folders yet</div>'}`
    }
    layer.innerHTML = `<div class="pcb-menu" role="menu">${html}</div>`
    // place next to the anchor, kept inside the panel
    const m = layer.firstElementChild
    const d = root.querySelector('.pcb-drawer').getBoundingClientRect()
    if (!menu.anchor || !root.contains(menu.anchor)) {
      const selr = menu.kind === 'folder' ? `[data-act="folder-menu"][data-folder="${menu.id}"]` : menu.kind === 'more' ? '[data-act="more-menu"]' : `[data-act="move-menu"][data-id="${menu.id}"]`
      menu.anchor = root.querySelector(selr)
    }
    const a = menu.anchor ? menu.anchor.getBoundingClientRect() : null
    if (a) {
      const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1
      const mw = m.offsetWidth, mh = m.offsetHeight
      const dw = d.width / z, dh = d.height / z
      let left = (a.right - d.left) / z - mw
      if (left < 8) left = Math.min((a.left - d.left) / z, dw - mw - 8)
      let top = (a.bottom - d.top) / z + 4
      if (top + mh > dh - 8) top = Math.max(8, (a.top - d.top) / z - mh - 4)
      m.style.left = Math.max(8, left) + 'px'
      m.style.top = top + 'px'
      if (menu.anchor.matches('.pcb-tile-more, .pcb-srow-more')) menu.anchor.dataset.open = 'true'
    } else {
      m.style.right = '12px'
      m.style.top = '48px'
    }
  }

  function setFolderColor(id, color) {
    commit((l, now) => { const t = l.folders.find(x => x.id === id); if (t) { t.color = color || undefined; t.updatedAt = now } })
    renderMenu()
  }

  function movePrompt(id, folderId) {
    const p = lib.prompts.find(x => x.id === id)
    if (!p || (p.folderId || '') === folderId) return closeMenu()
    menu = null
    commit((l, now) => { const t = l.prompts.find(x => x.id === id); if (t) { t.folderId = folderId || null; t.updatedAt = now } })
    renderMenu()
    toast(folderId ? `Moved to ${folderName(folderId)}` : 'Moved out of folder')
  }

  function onClick(e) {
    const el = e.target.closest('[data-act]')
    if (el && el.dataset.act === 'pin-folder') e.stopPropagation()
    // an open menu swallows the first click outside it
    if (menu && !e.target.closest('.pcb-menu') && !(el && /^(folder-menu|move-menu|more-menu)$/.test(el.dataset.act))) {
      closeMenu()
      return
    }
    if (!el) return
    const act = el.dataset.act
    switch (act) {
      case 'folder-menu': e.stopPropagation(); openMenu('folder', el.dataset.folder, el); return
      case 'move-menu': openMenu('move', el.dataset.id, el); return
      case 'more-menu': openMenu('more', 'more', el); return
      case 'set-color': if (menu) setFolderColor(menu.id, el.dataset.color); return
      case 'move-to': if (menu && el.dataset.current !== 'true') movePrompt(menu.id, el.dataset.folder); return
      case 'set-layout': setLayout(el.dataset.layout === 'horizontal' ? 'horizontal' : 'vertical'); return
      case 'toggle-layout': setLayout(layout() === 'horizontal' ? 'vertical' : 'horizontal'); return
      case 'toggle-quick': toggleQuickBar(); return
      case 'open-side': menu = null; renderMenu(); ui.openSide(); return
      case 'export': menu = null; renderMenu(); exportFile(); return
      case 'copy-json': menu = null; renderMenu(); void copyText(JSON.stringify({ app: 'prompty', version: VERSION, ...lib }, null, 2), 'Library copied as JSON'); return
      case 'import': menu = null; renderMenu(); importFile(); return
      case 'menu-pin': { const fid = menu.id; menu = null; armed = ''; commit((l, now) => { const t = l.folders.find(x => x.id === fid); if (t) { t.pinned = !t.pinned; t.updatedAt = now } }); renderMenu(); return }
      case 'menu-rename': { const fid = menu.id; menu = null; renderMenu(); folder = fid; query = ''; folderEdit = { id: fid, name: folderName(fid) }; render(); return }
      case 'menu-delete': {
        const fid = menu.id
        if (armed !== 'm:del:' + fid) { armed = 'm:del:' + fid; renderMenu(); return }
        armed = ''; menu = null; renderMenu()
        armed = 'f:' + fid // this click is the confirmation for deleteFolder's two-step guard
        deleteFolder(fid)
        return
      }
    }
    const id = el.dataset.id
    const p = id ? lib.prompts.find(x => x.id === id) : null
    switch (act) {
      case 'close': close(); break
      case 'new': editing = { title: '', text: '', folderId: inFolder(folder) ? folder : NONE }; render(); break
      case 'folder': folder = el.dataset.folder; query = ''; sel = -1; folderEdit = null; render(); break
      case 'home': folder = ALL; query = ''; sel = -1; folderEdit = null; render(); break
      case 'pin': if (p) commit((l, now) => { const t = l.prompts.find(x => x.id === p.id); if (t) { t.pinned = !t.pinned; t.updatedAt = now } }); break
      case 'pin-folder': { const fid = el.dataset.folder; commit((l, now) => { const t = l.folders.find(x => x.id === fid); if (t) { t.pinned = !t.pinned; t.updatedAt = now } }); break }
      case 'add-folder': folderEdit = { name: '' }; render(); break
      case 'save-folder': saveFolder(root.querySelector('.pcb-folder-input')?.value); break
      case 'cancel-folder': folderEdit = null; render(); break
      case 'copy': if (p) void copyText(p.text); break
      case 'insert': if (p) void insertPrompt(p); break
      case 'edit': if (p) { editing = { id: p.id, title: p.title || '', text: p.text, folderId: p.folderId || NONE }; render() } break
      case 'delete': if (p) deletePrompt(p); break
      case 'cancel': editing = null; render(); break
      case 'save': {
        const f = root.querySelector('.pcb-form')
        savePrompt({
          id: editing && editing.id,
          title: f.querySelector('.pcb-input').value,
          text: f.querySelector('.pcb-textarea').value,
          folderId: f.querySelector('.pcb-select').value
        })
        break
      }
    }
  }

  function folderName(id) {
    const f = lib.folders.find(x => x.id === id)
    return f ? f.name : ''
  }

  const pinFirst = arr => arr.filter(x => x.pinned).concat(arr.filter(x => !x.pinned))
  const inFolder = id => !!(id && id !== ALL && id !== NONE && id !== PINNED)

  function matches(p) {
    const q = query.trim().toLowerCase()
    if (!q) return true
    return (p.title || '').toLowerCase().includes(q) || p.text.toLowerCase().includes(q)
  }

  function dotStyle(folderId) {
    const f = lib.folders.find(x => x.id === folderId)
    const c = f && colorHex(f.color)
    return c ? `--pcb-fc:${c}` : ''
  }

  function card(p, showTag) {
    const tag = showTag && p.folderId ? folderName(p.folderId) : ''
    const fc = p.folderId ? colorHex((lib.folders.find(x => x.id === p.folderId) || {}).color) : ''
    return `<div class="pcb-card" data-id="${p.id}" draggable="${query.trim() ? 'false' : 'true'}" data-pinned="${!!p.pinned}"${fc ? ` data-color style="--pcb-fc:${fc}"` : ''}>
      ${p.title || tag ? `<div class="pcb-card-head">
        <div class="pcb-card-title" dir="auto">${esc(p.title || '')}</div>
        ${tag ? `<span class="pcb-tag" dir="auto"><i class="pcb-dot" style="${dotStyle(p.folderId)}"></i><span class="pcb-tag-name">${esc(tag)}</span></span>` : ''}
      </div>` : ''}
      <div class="pcb-card-text" dir="auto">${esc(p.text)}</div>
      <div class="pcb-card-foot">
        <span class="pcb-foot-gap"></span>
        <button class="pcb-ib" data-act="move-menu" data-id="${p.id}" title="Move to folder">${ICON.move}</button>
        <button class="pcb-ib pcb-pin" data-act="pin" data-id="${p.id}" data-on="${!!p.pinned}" title="${p.pinned ? 'Unpin' : 'Pin'}">${p.pinned ? ICON.pinOn : ICON.pin}</button>
        <button class="pcb-ib" data-act="edit" data-id="${p.id}" title="Edit">${ICON.edit}</button>
        ${armed === 'p:' + p.id
          ? `<button class="pcb-link pcb-danger pcb-armed" data-act="delete" data-id="${p.id}">Delete?</button>`
          : `<button class="pcb-ib" data-act="delete" data-id="${p.id}" title="Delete">${ICON.trash}</button>`}
        <button class="pcb-btn" data-act="copy" data-id="${p.id}">${ICON.copy}Copy</button>
        <button class="pcb-btn pcb-primary" data-act="insert" data-id="${p.id}">${ICON.insert}Insert</button>
      </div>
    </div>`
  }

  function tile(f) {
    const n = lib.prompts.filter(p => p.folderId === f.id).length
    const c = colorHex(f.color)
    return `<div class="pcb-tile" data-act="folder" data-folder="${f.id}" data-pinned="${!!f.pinned}"${c ? ` data-color="${f.color}" style="--pcb-fc:${c}"` : ''} role="button" tabindex="0">
      <button class="pcb-ib pcb-tile-more" data-act="folder-menu" data-folder="${f.id}" data-open="${!!(menu && menu.kind === 'folder' && menu.id === f.id)}" title="Folder options">${ICON.dots}</button>
      <button class="pcb-ib pcb-pin pcb-tile-pin" data-act="pin-folder" data-folder="${f.id}" data-on="${!!f.pinned}" title="${f.pinned ? 'Unpin' : 'Pin'}">${f.pinned ? ICON.pinOn : ICON.pin}</button>
      <div class="pcb-tile-icon">${ICON.folderLg}</div>
      <div class="pcb-tile-name" dir="auto">${esc(f.name)}</div>
      <div class="pcb-tile-count">${n} prompt${n === 1 ? '' : 's'}</div>
    </div>`
  }

  const section = (title, html) => `<div class="pcb-sec">${title}</div>${html}`
  const toolBtns = () => `
    <button class="pcb-ib" data-act="toggle-layout" title="${layout() === 'horizontal' ? 'Vertical layout' : 'Horizontal layout'}">${layout() === 'horizontal' ? ICON.layoutV : ICON.layoutH}</button>
    <button class="pcb-ib" data-act="more-menu" title="More">${ICON.dots}</button>`
  const fixedLayout = () => !!(current() && current().opts.layout)
  const closeBtn = () => (current() && current().opts.onClose ? `<button class="pcb-ib" data-act="close" title="Close">${ICON.close}</button>` : '')

  function renderList() {
    const list = root && root.querySelector('.pcb-list')
    if (!list) return
    const q = query.trim()
    const done = html => { list.innerHTML = html; if (sel >= 0) paintSel() }

    if (layout() === 'horizontal') {
      const inView = p => folder === ALL || (folder === PINNED ? p.pinned : folder === NONE ? !p.folderId : p.folderId === folder)
      const items = lib.prompts.filter(p => inView(p) && matches(p))
      const sorted = folder === PINNED ? items : pinFirst(items)
      const empty = q ? 'No prompts match.' : folder === PINNED ? 'No pinned prompts yet.<br>Pin one to keep it on top and in the composer strip.' : inFolder(folder) ? 'This folder is empty.<br>Tap + to add a prompt here.' : 'No prompts yet.<br>Tap + to save your first one.'
      return done(sorted.length ? sorted.map(p => card(p, !inFolder(folder))).join('') : `<div class="pcb-empty">${empty}</div>`)
    }

    // search: flat results (inside the open folder, or everywhere from home)
    if (q) {
      const items = pinFirst(lib.prompts.filter(p => (!inFolder(folder) || p.folderId === folder) && matches(p)))
      return done(items.length ? items.map(p => card(p, !inFolder(folder))).join('') : '<div class="pcb-empty">No prompts match.</div>')
    }
    // inside a folder
    if (inFolder(folder)) {
      const items = pinFirst(lib.prompts.filter(p => p.folderId === folder))
      return done(items.length ? items.map(p => card(p, false)).join('') : '<div class="pcb-empty">This folder is empty.<br>Tap + to add a prompt here.</div>')
    }
    // home: pinned prompts · folder grid · unfiled prompts
    const pinned = lib.prompts.filter(p => p.pinned)
    const loose = lib.prompts.filter(p => !p.folderId && !p.pinned)
    const folderForm = folderEdit && !folderEdit.id
      ? `<div class="pcb-tile pcb-tile-form"><div class="pcb-tile-icon">${ICON.folderLg}</div><input class="pcb-input pcb-folder-input" dir="auto" placeholder="Folder name" value="${esc(folderEdit.name)}"><div class="pcb-tile-actions"><button class="pcb-link" data-act="cancel-folder">Cancel</button><button class="pcb-link" data-act="save-folder">Create</button></div></div>`
      : `<div class="pcb-tile pcb-tile-add" data-act="add-folder" role="button" tabindex="0"><div class="pcb-tile-icon">${ICON.plusLg}</div><div class="pcb-tile-name">New folder</div></div>`
    let html = ''
    if (pinned.length) html += section(`${ICON.pinOn}Pinned`, pinned.map(p => card(p, true)).join(''))
    html += section('Folders', `<div class="pcb-grid">${pinFirst(lib.folders).map(tile).join('')}${folderForm}</div>`)
    if (loose.length) html += section('Prompts', loose.map(p => card(p, false)).join(''))
    else if (!lib.prompts.length) html += '<div class="pcb-empty">No prompts yet.<br>Tap + to save your first one.</div>'
    done(html)
  }

  function sideRow(key, label, count, lead, on) {
    return `<div class="pcb-srow" data-act="folder" data-folder="${key}" data-on="${on}" role="button" tabindex="0">${lead}<span class="pcb-srow-name" dir="auto">${label}</span><span class="pcb-srow-count">${count}</span>${
      inFolder(key) ? `<button class="pcb-ib pcb-srow-more" data-act="folder-menu" data-folder="${key}" data-open="${!!(menu && menu.kind === 'folder' && menu.id === key)}" title="Folder options">${ICON.dots}</button>` : ''}</div>`
  }

  function renderHorizontal(body) {
    if (folder !== ALL && folder !== PINNED && folder !== NONE && !lib.folders.some(f => f.id === folder)) folder = ALL
    const f = inFolder(folder) ? lib.folders.find(x => x.id === folder) : null
    const side = `<div class="pcb-side-label">Library</div>
      ${sideRow(ALL, 'All prompts', lib.prompts.length, ICON.all, folder === ALL)}
      ${sideRow(PINNED, 'Pinned', lib.prompts.filter(p => p.pinned).length, ICON.pinOn, folder === PINNED)}
      ${sideRow(NONE, 'Unfiled', lib.prompts.filter(p => !p.folderId).length, ICON.inbox, folder === NONE)}
      <div class="pcb-side-label">Folders<button class="pcb-ib" data-act="add-folder" title="New folder">${ICON.plus}</button></div>
      ${pinFirst(lib.folders).map(x => sideRow(x.id, esc(x.name), lib.prompts.filter(p => p.folderId === x.id).length, `<i class="pcb-dot" style="${dotStyle(x.id)}"></i>`, folder === x.id)).join('')}
      ${folderEdit && !folderEdit.id ? `<input class="pcb-input pcb-folder-input" dir="auto" placeholder="Folder name" value="${esc(folderEdit.name)}"><div class="pcb-tile-actions"><button class="pcb-link" data-act="cancel-folder">Cancel</button><button class="pcb-link" data-act="save-folder">Create</button></div>` : ''}
      ${lib.folders.length || folderEdit ? '' : '<div class="pcb-srow" data-act="add-folder" style="color:var(--ui-text-secondary,#888)">' + ICON.plus + '<span class="pcb-srow-name">New folder</span></div>'}`
    const title = f
      ? (folderEdit && folderEdit.id
        ? `<input class="pcb-input pcb-folder-input pcb-head-input" dir="auto" value="${esc(folderEdit.name)}"><button class="pcb-link" data-act="save-folder">Save</button>`
        : `<div class="pcb-title" dir="auto"><i class="pcb-dot" style="${dotStyle(f.id)}"></i>${esc(f.name)}</div>`)
      : `<div class="pcb-title">${folder === PINNED ? 'Pinned' : folder === NONE ? 'Unfiled' : LABEL}</div>`
    body.innerHTML = `<div class="pcb-hwrap"><nav class="pcb-side">${side}</nav><section class="pcb-main">
      <div class="pcb-head">${title}
        ${f ? `<button class="pcb-ib" data-act="folder-menu" data-folder="${f.id}" title="Folder options">${ICON.dots}</button>` : ''}
        ${fixedLayout() ? `<button class="pcb-ib" data-act="more-menu" title="More">${ICON.dots}</button>` : toolBtns()}
        <button class="pcb-ib" data-act="new" title="New prompt">${ICON.plus}</button>
        ${closeBtn()}
      </div>
      <label class="pcb-search">${ICON.search}<input dir="auto" placeholder="${f ? 'Search in folder' : 'Search'}  ↑↓ ↵" value="${esc(query)}"></label>
      <div class="pcb-list pcb-grid-list"></div></section></div>`
    renderList()
    if (folderEdit) setTimeout(() => body.querySelector('.pcb-folder-input')?.focus(), 30)
  }

  function render() {
    if (!root) return
    root.dataset.layout = layout()
    const body = root.querySelector('.pcb-body')
    if (inFolder(folder) && !lib.folders.some(f => f.id === folder)) folder = ALL

    if (editing) {
      const opts = [`<option value="${NONE}">No folder</option>`]
        .concat(lib.folders.map(f => `<option value="${f.id}"${editing.folderId === f.id ? ' selected' : ''}>${esc(f.name)}</option>`))
        .join('')
      body.innerHTML = `
        <div class="pcb-head">
          <div class="pcb-title">${editing.id ? 'Edit prompt' : 'New prompt'}</div>
          <button class="pcb-ib" data-act="cancel" title="Back">${ICON.close}</button>
        </div>
        <div class="pcb-form">
          <input class="pcb-input" dir="auto" placeholder="Title (optional)" value="${esc(editing.title)}">
          <select class="pcb-select">${opts}</select>
          <textarea class="pcb-textarea" dir="auto" placeholder="Write or paste your prompt…">${esc(editing.text)}</textarea>
          <div class="pcb-form-foot">
            <button class="pcb-btn" data-act="cancel">Cancel</button>
            <button class="pcb-btn pcb-primary" data-act="save" title="⌘↵">Save</button>
          </div>
        </div>`
      setTimeout(() => body.querySelector('.pcb-textarea')?.focus(), 30)
      renderMenu()
      return
    }

    if (layout() === 'horizontal') { renderHorizontal(body); renderMenu(); return }

    if (folder === PINNED || folder === NONE) folder = ALL
    const f = inFolder(folder) ? lib.folders.find(x => x.id === folder) : null
    const head = f
      ? `<div class="pcb-head">
          <button class="pcb-ib" data-act="home" title="Back">${ICON.back}</button>
          ${folderEdit && folderEdit.id
            ? `<input class="pcb-input pcb-folder-input pcb-head-input" dir="auto" value="${esc(folderEdit.name)}"><button class="pcb-link" data-act="save-folder">Save</button>`
            : `<div class="pcb-title" dir="auto"><i class="pcb-dot" style="${dotStyle(f.id)}"></i>${esc(f.name)}</div>`}
          ${f.pinned ? `<button class="pcb-ib pcb-pin" data-act="pin-folder" data-folder="${f.id}" data-on="true" title="Unpin folder">${ICON.pinOn}</button>` : ''}
          <button class="pcb-ib" data-act="folder-menu" data-folder="${f.id}" title="Folder options">${ICON.dots}</button>
          <button class="pcb-ib" data-act="new" title="New prompt">${ICON.plus}</button>
          ${closeBtn()}
        </div>`
      : `<div class="pcb-head">
          <div class="pcb-title">${LABEL}</div>
          ${toolBtns()}
          <button class="pcb-ib" data-act="new" title="New prompt">${ICON.plus}</button>
          ${closeBtn()}
        </div>`
    body.innerHTML = `${head}
      <label class="pcb-search">${ICON.search}<input dir="auto" placeholder="${f ? 'Search in folder' : 'Search'}  ↑↓ ↵" value="${esc(query)}"></label>
      <div class="pcb-list"></div>`
    renderList()
    renderMenu()
    if (folderEdit) setTimeout(() => body.querySelector('.pcb-folder-input')?.focus(), 30)
  }

  // ── lifecycle ──
  seedIfNew()
  void loadFile().then(seedIfNew)

  return {
    mount,
    escape,
    insertText,
    getLib: () => lib,
    subscribe(f) { listeners.add(f); return () => listeners.delete(f) },
    newFrom(text) {
      editing = { title: '', text: String(text || ''), folderId: inFolder(folder) ? folder : NONE }
      render()
    },
    dispose() {
      cleanups.forEach(f => { try { f() } catch {} })
      clearTimeout(toastTimer)
      clearTimeout(armTimer)
      clearTimeout(fileTimer)
      if (ctx.files && typeof ctx.files.writeText === 'function') void ctx.files.writeText('data', DATA_FILE, JSON.stringify(lib)).catch(() => {})
      mounts.slice().forEach(m => unmount(m.root))
      listeners.clear()
      document.getElementById(STYLE_ID)?.remove()
    }
  }
}

// ── React surfaces ───────────────────────────────────────────────────────────
// The panel is plain DOM owned by the controller; React only hosts it.
function PanelHost({ c, opts, style }) {
  const ref = useRef(null)
  useEffect(() => (ref.current ? c.mount(ref.current, opts) : undefined), [c])
  return jsx('div', { ref, style: { display: 'flex', width: '100%', height: '100%', minHeight: 0, ...style } })
}

const SIZE = {
  vertical: { width: 'min(400px, calc(100vw - 24px))', height: 'min(620px, calc(100vh - 96px))' },
  horizontal: { width: 'min(860px, calc(100vw - 24px))', height: 'min(540px, calc(100vh - 96px))' }
}

function makeChip(c, ui) {
  return function PromptyChip() {
    const open = useValue(ui.$open)
    const lay = useValue(ui.$layout)
    const setOpen = v => ui.$open.set(!!v)
    return jsxs(Popover, {
      open,
      onOpenChange: setOpen,
      children: [
        jsx(PopoverTrigger, {
          asChild: true,
          children: jsx('button', {
            type: 'button',
            className: 'pcb-chip',
            title: `${LABEL} (⌥⌘L)`,
            'aria-label': LABEL,
            dangerouslySetInnerHTML: { __html: ICON.nav }
          })
        }),
        jsx(PopoverContent, {
          side: 'top',
          align: 'end',
          sideOffset: 8,
          className: 'pcb-pop',
          style: SIZE[lay] || SIZE.vertical,
          onEscapeKeyDown: e => { if (c.escape()) e.preventDefault() },
          onOpenAutoFocus: e => e.preventDefault(),
          children: jsx(PanelHost, { c, opts: { onClose: () => setOpen(false), radixEscape: true } })
        })
      ]
    })
  }
}

function makePage(c) {
  return function PromptyPage() {
    return jsx('div', {
      style: { height: '100%', padding: '16px 20px 20px', boxSizing: 'border-box', display: 'flex', minHeight: 0 },
      children: jsx(PanelHost, { c, opts: { page: true, layout: 'horizontal', focusSearch: false } })
    })
  }
}

// Pinned prompts as one-tap chips above the composer (opt-in from ⋯ menu).
function makeQuickBar(c, ui) {
  return function PromptyQuickBar() {
    const on = useValue(ui.$quick)
    const { sessionId } = useComposerSession()
    const [, bump] = useState(0)
    useEffect(() => c.subscribe(() => bump(n => n + 1)), [])
    if (!on) return null
    const lib = c.getLib()
    const pinned = lib.prompts.filter(p => p.pinned).slice(0, 12)
    if (!pinned.length) return null
    const color = p => {
      const f = p.folderId && lib.folders.find(x => x.id === p.folderId)
      return f ? colorHex(f.color) : ''
    }
    ensureStyle()
    return jsxs('div', {
      className: 'pcb-qbar',
      children: [
        ...pinned.map(p =>
          jsxs('button', {
            type: 'button',
            className: 'pcb-qchip',
            title: p.text.slice(0, 280),
            onClick: () => void c.insertText(p.text, sessionId),
            children: [
              jsx('i', { className: 'pcb-dot', style: color(p) ? { '--pcb-fc': color(p) } : undefined }),
              jsx('span', { dir: 'auto', children: p.title || p.text.split('\n')[0].slice(0, 40) })
            ]
          }, p.id)
        ),
        jsx('button', {
          type: 'button',
          className: 'pcb-qchip pcb-qicon',
          title: `Open ${LABEL}`,
          onClick: () => ui.$open.set(true),
          dangerouslySetInnerHTML: { __html: ICON.nav }
        }, '__open')
      ]
    })
  }
}

function makeSide(c) {
  return function PromptySide() {
    return jsx('div', {
      style: { height: '100%', padding: '8px', boxSizing: 'border-box', display: 'flex', minHeight: 0 },
      children: jsx(PanelHost, { c, opts: { page: true, side: true, layout: 'vertical', focusSearch: false } })
    })
  }
}

function FallbackPanel() {
  return jsx('div', { style: { padding: 24, opacity: 0.7 }, children: `${LABEL} needs a newer Hermes Desktop (Popover SDK).` })
}

// ── plugin ───────────────────────────────────────────────────────────────────
export default {
  id: PLUGIN_ID,
  name: `${LABEL} Prompt Manager`,
  version: VERSION,
  description: 'Visual prompt library: coloured folders, pins, search, quick-pick, copy or insert into the composer',
  defaultEnabled: true,
  register(ctx) {
    const saved = ctx.storage.get(SETTINGS_KEY, {}) || {}
    const ui = {
      $open: atom(false),
      $layout: atom(saved.layout === 'horizontal' ? 'horizontal' : 'vertical'),
      $quick: atom(saved.quickBar !== false),
      side: saved.side === true,
      canSide: typeof host.revealPane === 'function',
      saveSettings: () => ctx.storage.set(SETTINGS_KEY, { layout: ui.$layout.get(), quickBar: ui.$quick.get(), side: ui.side })
    }
    const c = createController(ctx, ui)
    const toggle = () => ui.$open.set(!ui.$open.get())
    const Chip = Popover && PopoverContent && PopoverTrigger ? makeChip(c, ui) : null
    const Page = Popover ? makePage(c) : FallbackPanel
    const QuickBar = makeQuickBar(c, ui)
    const reg = def => { try { ctx.register(def) } catch (e) { console.warn('[prompty] register failed', def.area, e) } }

    // Side panel (right dock, next to Files/Terminal). Registered lazily: a user who never asks
    // for it never gets a tab forced into their layout. Once opened it is remembered.
    const SIDE_ID = 'side'
    const SIDE_PANE = `${PLUGIN_ID}:${SIDE_ID}`
    let sideReg = false
    const Side = makeSide(c)
    const registerSide = () => {
      if (sideReg) return
      sideReg = true
      reg({
        area: PANES_AREA,
        id: SIDE_ID,
        title: LABEL,
        data: { placement: 'right', dock: { pane: 'workspace', pos: 'right' }, width: '340px', minWidth: '280px', maxWidth: '620px', tabTitle: () => LABEL, tabTitleText: () => LABEL },
        render: () => jsx(Side, {})
      })
    }
    ui.openSide = () => {
      if (!ui.canSide) return
      ui.$open.set(false)
      registerSide()
      if (!ui.side) { ui.side = true; ui.saveSettings() }
      setTimeout(() => {
        try { if (typeof host.undismissPane === 'function') host.undismissPane(SIDE_PANE) } catch {}
        try { host.revealPane(SIDE_PANE) } catch (e) { console.warn('[prompty] revealPane failed', e) }
      }, 60)
    }
    if (ui.canSide && ui.side) registerSide()
    if (ui.canSide) reg({ area: PALETTE_AREA, id: 'side', data: { id: `${PLUGIN_ID}.side`, label: `${LABEL}: Open in side panel`, keywords: ['prompty', 'side', 'panel', 'pane', 'dock'], run: () => ui.openSide() } })

    if (Chip) reg({ area: STATUSBAR_RIGHT, id: 'chip', order: 40, render: () => jsx(Chip, {}) })
    reg({ area: ROUTES_AREA, id: 'page', title: LABEL, data: { path: ROUTE }, render: () => jsx(Page, {}) })
    reg({ area: SIDEBAR_NAV_AREA, id: 'nav', order: 10, data: { codicon: 'clippy', label: LABEL, path: ROUTE } })
    reg({ area: PALETTE_AREA, id: 'toggle', data: { id: `${PLUGIN_ID}.toggle`, label: `${LABEL}: Open library`, keywords: ['prompt', 'prompty', 'snippet', 'library'], run: toggle } })
    reg({
      area: PALETTE_AREA,
      id: 'layout',
      data: {
        id: `${PLUGIN_ID}.layout`,
        label: `${LABEL}: Switch layout (vertical / horizontal)`,
        keywords: ['prompty', 'layout', 'horizontal', 'vertical'],
        run: () => { ui.$layout.set(ui.$layout.get() === 'horizontal' ? 'vertical' : 'horizontal'); ui.saveSettings(); ui.$open.set(true) }
      }
    })
    reg({ area: KEYBINDS_AREA, id: 'open', data: { id: `${PLUGIN_ID}.open`, category: 'composer', defaults: ['mod+alt+l'], label: `Open ${LABEL}`, run: toggle } })
    reg({ area: COMPOSER_AREAS.top, id: 'quickbar', order: 50, render: () => jsx(QuickBar, {}) })
    reg({
      area: COMPOSER_AREAS.contextMenu,
      id: 'save',
      data: {
        items: ({ selection }) =>
          selection && selection.trim()
            ? [{ label: `Save selection to ${LABEL}`, onSelect: () => { ui.$open.set(true); setTimeout(() => c.newFrom(selection), 80) } }]
            : []
      }
    })

    const cleanup = () => { ui.$open.set(false); c.dispose() }
    if (typeof ctx.onDispose === 'function') ctx.onDispose(cleanup)
    else return cleanup
  }
}
