// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Hassan Tavangar
// Prompty — a minimal prompt library in a side drawer.
// Rail icon (Plugins group) toggles a drawer next to the rail; every prompt can be
// copied or inserted into the active composer.
//
// Storage (no setup, no hard-coded path): Hermes' built-in machine preference store,
// i.e. <HERMES_HOME>/ui-preferences.json on the machine that runs Hermes — ~/.hermes on
// Linux/macOS, %LOCALAPPDATA%\\hermes on Windows, resolved by Hermes itself. Desktop and
// every Webapp client (phone, iPad) read the same file. The library is split across
// several keys (each value is capped by the store) and merged per item, so edits made
// on two devices never overwrite each other. ctx.storage keeps an offline copy; on a
// Hermes build without the shared store the plugin simply stays local.
import * as sdk from '@hermes/plugin-sdk'
import { useEffect } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

// feature-detected so an older/newer SDK never breaks the module at import time
const host = sdk.host || {}
const ROUTES_AREA = sdk.ROUTES_AREA || 'routes'
const SIDEBAR_NAV_AREA = sdk.SIDEBAR_NAV_AREA || 'sidebar.nav'
const PALETTE_AREA = sdk.PALETTE_AREA || 'palette'
async function writeClipboardText(text) {
  if (typeof sdk.writeClipboardText === 'function') return sdk.writeClipboardText(text)
  return navigator.clipboard.writeText(text)
}

const PLUGIN_ID = 'prompty'
const LABEL = 'Prompty'
const ROUTE = '/prompty'
const PREF_KEY = 'hermes.desktop.prompty.v1'
const PART_KEY = i => `${PREF_KEY}.part${i}`
const PART_CHARS = 180000 // store caps one value at 256K chars
const MAX_PARTS = 8 // ~1.4 MB, well under the store's 2 MB total
const TOMBSTONE_DAYS = 90
const CACHE_KEY = 'library'
const ROOT_ID = 'pcb-root'
const STYLE_ID = 'pcb-style'
const ALL = '__all__'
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
const NONE = '__none__'

const ICON = {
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

const CSS = `
#${ROOT_ID}{position:fixed;inset:0;z-index:2147483000;pointer-events:none;direction:ltr;font-family:var(--dt-font-sans,inherit);}
#${ROOT_ID} *{box-sizing:border-box;}
#${ROOT_ID} .pcb-scrim{position:absolute;inset:0;background:transparent;pointer-events:none;}
#${ROOT_ID} .pcb-drawer{position:absolute;top:8px;bottom:8px;left:var(--pcb-left,64px);width:min(360px,calc(100vw - var(--pcb-left,64px) - 8px));
  display:flex;flex-direction:column;pointer-events:auto;border-radius:14px;overflow:hidden;
  background:var(--ui-bg-elevated,#151515);color:var(--ui-text-primary,#eee);
  border:1px solid var(--ui-stroke-secondary,rgba(255,255,255,.08));
  box-shadow:0 18px 48px rgba(0,0,0,.35),0 2px 8px rgba(0,0,0,.2);
  transform:translateX(-12px);opacity:0;visibility:hidden;transition:transform .18s ease,opacity .18s ease,visibility 0s linear .18s;}
#${ROOT_ID}[data-open='true'] .pcb-drawer{transform:none;opacity:1;visibility:visible;transition:transform .18s ease,opacity .18s ease;}
/* Electron hit-tests the window's native drag band THROUGH the DOM (no-drag/z-index can't help),
   so the drawer must start below it: portal rail drag = 79px, classic titlebar = 34+3px. */
#${ROOT_ID} .pcb-drawer{top:42px;}
:root[data-shell='portal'] #${ROOT_ID} .pcb-drawer{top:84px;}
@media (max-width:640px){#${ROOT_ID} .pcb-drawer,:root[data-shell='portal'] #${ROOT_ID} .pcb-drawer{top:8px;left:8px;right:8px;width:auto;}}
#${ROOT_ID} .pcb-head{display:flex;align-items:center;gap:6px;padding:14px 14px 10px;}
#${ROOT_ID} .pcb-title{flex:1;font-size:15px;font-weight:600;letter-spacing:-.01em;}
#${ROOT_ID} .pcb-ib{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:8px;border:0;background:transparent;
  color:var(--ui-text-secondary,#999);cursor:pointer;transition:background .12s,color .12s;}
#${ROOT_ID} .pcb-ib:hover{background:var(--ui-control-active-background,rgba(255,255,255,.07));color:var(--ui-text-primary,#eee);}
#${ROOT_ID} .pcb-search{margin:0 14px 10px;display:flex;align-items:center;gap:8px;height:32px;padding:0 10px;border-radius:9px;
  background:var(--ui-control-active-background,rgba(255,255,255,.05));color:var(--ui-text-secondary,#999);}
#${ROOT_ID} .pcb-search input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:var(--ui-text-primary,#eee);font:inherit;font-size:13px;unicode-bidi:plaintext;}
#${ROOT_ID} .pcb-folderbar{display:flex;align-items:center;gap:4px;padding:0 14px 8px;font-size:11px;color:var(--ui-text-secondary,#999);}
#${ROOT_ID} .pcb-folderbar span{flex:1;}
#${ROOT_ID} .pcb-link{border:0;background:transparent;color:var(--ui-text-secondary,#999);font:inherit;font-size:11px;cursor:pointer;padding:2px 6px;border-radius:6px;}
#${ROOT_ID} .pcb-link:hover{color:var(--ui-text-primary,#eee);background:var(--ui-control-active-background,rgba(255,255,255,.06));}
#${ROOT_ID} .pcb-link.pcb-danger:hover,#${ROOT_ID} .pcb-link.pcb-armed{color:#ff6b6b;}
#${ROOT_ID} .pcb-folder-input{height:28px;padding:4px 8px;font-size:12px;}
#${ROOT_ID} .pcb-list{flex:1;min-height:0;overflow-y:auto;padding:2px 10px 12px;border-top:1px solid var(--ui-stroke-tertiary,rgba(255,255,255,.05));}
#${ROOT_ID} .pcb-list{scrollbar-width:thin;scrollbar-color:var(--ui-stroke-secondary,rgba(255,255,255,.12)) transparent;}
#${ROOT_ID} .pcb-list::-webkit-scrollbar{width:6px;}
#${ROOT_ID} .pcb-list::-webkit-scrollbar-track{background:transparent;}
#${ROOT_ID} .pcb-list::-webkit-scrollbar-thumb{background:var(--ui-stroke-secondary,rgba(255,255,255,.12));border-radius:3px;}
#${ROOT_ID} .pcb-sec{display:flex;align-items:center;gap:6px;padding:14px 4px 4px;font-size:10.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--ui-text-secondary,#888);opacity:.8;}
#${ROOT_ID} .pcb-sec svg{width:11px;height:11px;}
#${ROOT_ID} .pcb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px;padding-top:6px;}
#${ROOT_ID} .pcb-tile{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:104px;padding:14px 8px 10px;border-radius:12px;cursor:pointer;
  background:var(--ui-control-active-background,rgba(255,255,255,.035));border:1px solid var(--ui-stroke-tertiary,rgba(255,255,255,.05));color:var(--ui-text-primary,#eee);transition:background .12s,border-color .12s,transform .12s;outline:0;}
#${ROOT_ID} .pcb-tile:hover,#${ROOT_ID} .pcb-tile:focus-visible{border-color:var(--ui-stroke-secondary,rgba(255,255,255,.12));transform:translateY(-1px);}
#${ROOT_ID} .pcb-tile-icon{color:var(--dt-primary,var(--ui-text-primary,#eee));display:flex;}
#${ROOT_ID} .pcb-tile-name{max-width:100%;font-size:12.5px;font-weight:600;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;unicode-bidi:plaintext;}
#${ROOT_ID} .pcb-tile-count{font-size:10.5px;color:var(--ui-text-secondary,#888);}
#${ROOT_ID} .pcb-tile-pin{position:absolute;top:4px;right:4px;width:24px !important;height:24px !important;opacity:0;}
#${ROOT_ID} .pcb-tile:hover .pcb-tile-pin,#${ROOT_ID} .pcb-tile-pin[data-on='true']{opacity:1;}
@media (hover:none){#${ROOT_ID} .pcb-tile-pin{opacity:1;}}
#${ROOT_ID} .pcb-tile-add{background:transparent;border-style:dashed;color:var(--ui-text-secondary,#888);}
#${ROOT_ID} .pcb-tile-add .pcb-tile-icon{color:var(--ui-text-secondary,#888);}
#${ROOT_ID} .pcb-tile-add .pcb-tile-name{font-weight:500;}
#${ROOT_ID} .pcb-tile-form{cursor:default;grid-column:span 2;}
#${ROOT_ID} .pcb-tile-actions{display:flex;gap:4px;}
#${ROOT_ID} .pcb-head-input{flex:1;height:28px;padding:4px 8px;}
#${ROOT_ID} .pcb-pin[data-on='true']{color:var(--dt-primary,var(--ui-text-primary,#eee));opacity:1 !important;}
#${ROOT_ID} .pcb-tag{display:inline-flex;align-items:center;gap:4px;}
#${ROOT_ID} .pcb-tile[data-color] .pcb-tile-icon{color:var(--pcb-fc);}
#${ROOT_ID} .pcb-card-head{display:flex;align-items:center;gap:8px;margin-bottom:3px;}
#${ROOT_ID} .pcb-card-head .pcb-card-title{flex:1;min-width:0;margin-bottom:0;}
#${ROOT_ID} .pcb-card-head .pcb-tag{flex:0 1 auto;max-width:48%;min-width:0;padding:2px 8px 2px 7px;border-radius:999px;background:var(--ui-control-active-background,rgba(255,255,255,.05));opacity:1;}
#${ROOT_ID} .pcb-card-head .pcb-tag{overflow:hidden;text-overflow:ellipsis;}
#${ROOT_ID} .pcb-foot-gap{flex:1;}
#${ROOT_ID} .pcb-tag-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
#${ROOT_ID} .pcb-card[data-color]{background:color-mix(in srgb,var(--pcb-fc) 11%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--pcb-fc) 20%,transparent);}
#${ROOT_ID} .pcb-card[data-color]:hover{background:color-mix(in srgb,var(--pcb-fc) 16%,transparent);}
#${ROOT_ID} .pcb-card[data-color] .pcb-tag{color:color-mix(in srgb,var(--pcb-fc) 70%,var(--ui-text-primary,#eee));background:color-mix(in srgb,var(--pcb-fc) 16%,transparent);}
#${ROOT_ID} .pcb-tile-more{position:absolute;top:4px;left:4px;width:24px !important;height:24px !important;opacity:0;}
#${ROOT_ID} .pcb-tile:hover .pcb-tile-more,#${ROOT_ID} .pcb-tile-more[data-open='true']{opacity:1;}
@media (hover:none){#${ROOT_ID} .pcb-tile-more{opacity:1;}}
#${ROOT_ID} .pcb-dot{display:inline-block;width:7px;height:7px;border-radius:50%;flex-shrink:0;background:var(--pcb-fc,var(--ui-text-secondary,#888));}
#${ROOT_ID} .pcb-title .pcb-dot{width:8px;height:8px;margin-right:7px;vertical-align:1px;}
#${ROOT_ID} .pcb-menu-layer{position:absolute;inset:0;pointer-events:none;z-index:5;}
#${ROOT_ID} .pcb-menu{position:absolute;pointer-events:auto;min-width:190px;max-width:240px;max-height:min(360px,calc(100% - 16px));overflow-y:auto;padding:6px;border-radius:12px;
  background:var(--ui-bg-elevated,#1a1a1a);border:1px solid var(--ui-stroke-secondary,rgba(255,255,255,.1));box-shadow:0 14px 36px rgba(0,0,0,.38),0 2px 6px rgba(0,0,0,.2);
  animation:pcb-pop .12s ease-out;}
@keyframes pcb-pop{from{opacity:0;transform:translateY(-4px) scale(.98);}to{opacity:1;transform:none;}}
#${ROOT_ID} .pcb-menu-label{padding:6px 8px 4px;font-size:10px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--ui-text-secondary,#888);opacity:.8;}
#${ROOT_ID} .pcb-swatches{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;padding:4px 8px 8px;}
#${ROOT_ID} .pcb-swatch{position:relative;width:24px;height:24px;border-radius:50%;border:0;padding:0;cursor:pointer;background:var(--sw);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);transition:transform .1s;}
#${ROOT_ID} .pcb-swatch:hover{transform:scale(1.1);}
#${ROOT_ID} .pcb-swatch[data-on='true']{box-shadow:0 0 0 2px var(--ui-bg-elevated,#1a1a1a),0 0 0 3.5px var(--sw);}
#${ROOT_ID} .pcb-swatch.pcb-sw-none{background:transparent;box-shadow:inset 0 0 0 1px var(--ui-stroke-secondary,rgba(255,255,255,.2));}
#${ROOT_ID} .pcb-swatch.pcb-sw-none::after{content:'';position:absolute;left:4px;right:4px;top:50%;height:1px;background:var(--ui-text-secondary,#888);transform:rotate(-45deg);}
#${ROOT_ID} .pcb-swatch.pcb-sw-none[data-on='true']{box-shadow:0 0 0 2px var(--ui-bg-elevated,#1a1a1a),0 0 0 3.5px var(--ui-text-secondary,#888);}
#${ROOT_ID} .pcb-mi{display:flex;align-items:center;gap:9px;width:100%;height:32px;padding:0 9px;border:0;border-radius:8px;background:transparent;color:var(--ui-text-primary,#eee);
  font:inherit;font-size:12.5px;text-align:left;cursor:pointer;unicode-bidi:plaintext;}
#${ROOT_ID} .pcb-mi:hover{background:var(--ui-control-active-background,rgba(255,255,255,.06));}
#${ROOT_ID} .pcb-mi svg{flex-shrink:0;color:var(--ui-text-secondary,#999);}
#${ROOT_ID} .pcb-mi span.pcb-mi-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
#${ROOT_ID} .pcb-mi[data-current='true']{color:var(--ui-text-secondary,#999);cursor:default;}
#${ROOT_ID} .pcb-mi[data-current='true']:hover{background:transparent;}
#${ROOT_ID} .pcb-mi.pcb-mi-danger{color:#e58f8f;}
#${ROOT_ID} .pcb-mi.pcb-mi-danger svg{color:#e58f8f;}
#${ROOT_ID} .pcb-mi.pcb-mi-danger[data-armed='true']{background:rgba(229,143,143,.12);}
#${ROOT_ID} .pcb-mi-sep{height:1px;margin:5px 4px;background:var(--ui-stroke-tertiary,rgba(255,255,255,.06));}
#${ROOT_ID} .pcb-card{position:relative;padding:10px 10px 8px;margin-top:6px;border-radius:10px;cursor:default;transition:background .12s;}
#${ROOT_ID} .pcb-card:hover{background:var(--ui-control-active-background,rgba(255,255,255,.05));}
#${ROOT_ID} .pcb-card-title{font-size:13px;font-weight:600;margin-bottom:3px;unicode-bidi:plaintext;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
#${ROOT_ID} .pcb-card-text{font-size:12.5px;line-height:1.55;color:var(--ui-text-secondary,#aaa);white-space:pre-wrap;word-break:break-word;unicode-bidi:plaintext;
  display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;}
#${ROOT_ID} .pcb-card-foot{display:flex;align-items:center;gap:4px;margin-top:8px;}
#${ROOT_ID} .pcb-tag{flex:1;min-width:0;font-size:10.5px;color:var(--ui-text-secondary,#888);opacity:.75;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;unicode-bidi:plaintext;}
#${ROOT_ID} .pcb-btn{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 9px;border-radius:7px;border:1px solid var(--ui-stroke-secondary,rgba(255,255,255,.08));
  background:transparent;color:var(--ui-text-primary,#eee);font:inherit;font-size:11.5px;cursor:pointer;transition:background .12s,border-color .12s;}
#${ROOT_ID} .pcb-btn:hover{background:var(--ui-control-active-background,rgba(255,255,255,.07));}
#${ROOT_ID} .pcb-btn.pcb-primary{background:var(--ui-text-primary,#eee);color:var(--ui-bg-elevated,#151515);border-color:transparent;}
#${ROOT_ID} .pcb-btn.pcb-primary:hover{opacity:.88;}
#${ROOT_ID} .pcb-card .pcb-ib{width:26px;height:26px;opacity:0;}
#${ROOT_ID} .pcb-card:hover .pcb-ib,#${ROOT_ID} .pcb-card:focus-within .pcb-ib{opacity:1;}
@media (hover:none){#${ROOT_ID} .pcb-card .pcb-ib{opacity:1;}}
#${ROOT_ID} .pcb-empty{padding:40px 20px;text-align:center;font-size:12.5px;line-height:1.6;color:var(--ui-text-secondary,#888);}
#${ROOT_ID} .pcb-form{display:flex;flex-direction:column;gap:8px;padding:12px 14px 14px;flex:1;min-height:0;border-top:1px solid var(--ui-stroke-tertiary,rgba(255,255,255,.05));}
#${ROOT_ID} .pcb-input,#${ROOT_ID} .pcb-textarea,#${ROOT_ID} .pcb-select{width:100%;border-radius:9px;border:1px solid var(--ui-stroke-secondary,rgba(255,255,255,.08));
  background:var(--ui-control-active-background,rgba(255,255,255,.04));color:var(--ui-text-primary,#eee);font:inherit;font-size:13px;outline:0;padding:8px 10px;unicode-bidi:plaintext;}
#${ROOT_ID} .pcb-input:focus,#${ROOT_ID} .pcb-textarea:focus,#${ROOT_ID} .pcb-select:focus{border-color:var(--ui-text-secondary,#888);}
#${ROOT_ID} .pcb-textarea{flex:1;min-height:160px;resize:none;line-height:1.6;}
#${ROOT_ID} .pcb-select{appearance:none;cursor:pointer;}
#${ROOT_ID} .pcb-select option{background:var(--ui-bg-elevated,#151515);color:var(--ui-text-primary,#eee);}
#${ROOT_ID} .pcb-form-foot{display:flex;justify-content:flex-end;gap:6px;}
#${ROOT_ID} .pcb-toast{position:absolute;left:50%;bottom:16px;transform:translate(-50%,8px);opacity:0;pointer-events:none;padding:6px 12px;border-radius:8px;font-size:12px;
  background:var(--ui-text-primary,#eee);color:var(--ui-bg-elevated,#151515);transition:opacity .15s,transform .15s;}
#${ROOT_ID} .pcb-toast[data-show='true']{opacity:1;transform:translate(-50%,0);}
#${ROOT_ID} .pcb-sync{font-size:10.5px;color:var(--ui-text-secondary,#888);opacity:.7;padding:0 4px;}
[data-slot='global-nav'] .portal-nav-row[data-pcb-open='true']{background-color:var(--portal-nav-fill-selected);color:var(--portal-nav-ink-active);}
`

// ── data ────────────────────────────────────────────────────────────────────
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
const emptyLib = () => ({ v: 2, folders: [], prompts: [], deleted: {}, updatedAt: 0 })

function normalize(raw) {
  try {
    const d = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!d || typeof d !== 'object') return null
    const stamp = x => ({ ...x, updatedAt: Number(x.updatedAt) || Number(d.updatedAt) || 0 })
    const deleted = {}
    if (d.deleted && typeof d.deleted === 'object') {
      for (const [k, v] of Object.entries(d.deleted)) if (Number(v)) deleted[k] = Number(v)
    }
    return {
      v: 2,
      folders: Array.isArray(d.folders)
        ? d.folders.filter(f => f && f.id && typeof f.name === 'string').map(stamp).map(f => (f.color && !colorHex(f.color) ? { ...f, color: undefined } : f))
        : [],
      prompts: Array.isArray(d.prompts) ? d.prompts.filter(p => p && p.id && typeof p.text === 'string').map(stamp) : [],
      deleted,
      updatedAt: Number(d.updatedAt) || 0
    }
  } catch {
    return null
  }
}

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
  const byNewest = (x, y) => (y.createdAt || y.updatedAt) - (x.createdAt || x.updatedAt)
  return {
    v: 2,
    folders: pick(a.folders, b.folders),
    prompts: pick(a.prompts, b.prompts).sort(byNewest),
    deleted,
    updatedAt: Math.max(a.updatedAt, b.updatedAt)
  }
}

const sig = l => JSON.stringify([l.folders, l.prompts, l.deleted])

// store snapshot -> library (null when absent or a write is half-visible)
function readStore(values) {
  if (!values) return null
  const meta = values[PREF_KEY]
  if (typeof meta !== 'string') return null
  let m
  try { m = JSON.parse(meta) } catch { return null }
  if (!m || !m.parts) return normalize(m) // v1: whole library in one key
  let raw = ''
  for (let i = 0; i < m.parts; i++) {
    const part = values[PART_KEY(i)]
    if (typeof part !== 'string') return null
    raw += part
  }
  return normalize(raw)
}

// library -> store write payload (stale parts are deleted with null)
function toStore(lib, prevParts) {
  const raw = JSON.stringify(lib)
  const parts = Math.max(1, Math.ceil(raw.length / PART_CHARS))
  if (parts > MAX_PARTS) throw new Error('too-large')
  const values = { [PREF_KEY]: JSON.stringify({ v: 2, parts, updatedAt: lib.updatedAt }) }
  for (let i = 0; i < parts; i++) values[PART_KEY(i)] = raw.slice(i * PART_CHARS, (i + 1) * PART_CHARS)
  for (let i = parts; i < Math.max(prevParts, MAX_PARTS); i++) values[PART_KEY(i)] = null
  return values
}

function bridge() {
  const b = typeof window !== 'undefined' && window.hermesDesktop && window.hermesDesktop.uiPreferences
  return b && typeof b.write === 'function' ? b : null
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

// ── controller (one per register) ─────────────────────────────────────────────
function createController(ctx) {
  let lib = normalize(ctx.storage.get(CACHE_KEY, null)) || emptyLib()
  let open = false
  let folder = ALL
  let query = ''
  let editing = null // null | { id?, title, text, folderId }
  let folderEdit = null // null | { id?, name }
  let menu = null // null | { kind: 'folder' | 'move', id, anchor }
  let armed = '' // two-step delete: key of the armed button
  let armTimer = 0
  let syncState = 'local'
  let root = null
  let toastTimer = 0
  const cleanups = []

  // shared store
  // Merge a store snapshot into the local library; returns true when the UI must re-render.
  // Pushes back when the local copy holds something the store lacks.
  function adopt(snapshot) {
    const remote = readStore(snapshot && snapshot.values)
    if (!remote) return false
    const merged = mergeLibs(lib, remote)
    const changed = sig(merged) !== sig(lib)
    lib = merged
    ctx.storage.set(CACHE_KEY, lib)
    if (sig(merged) !== sig(remote)) void push()
    return changed
  }

  let lastParts = MAX_PARTS
  async function pull() {
    const b = bridge()
    if (!b) return
    try {
      const snap = await b.read()
      syncState = 'synced'
      if (readStore(snap && snap.values)) adopt(snap)
      // seed only when the store has no library at all (a half-visible write must not be overwritten)
      else if (!(snap && snap.values && snap.values[PREF_KEY]) && lib.prompts.length + lib.folders.length > 0) await push()
      render()
    } catch {
      syncState = 'offline'
      render()
    }
  }

  let pushing = null
  let pushAgain = false
  async function push() {
    ctx.storage.set(CACHE_KEY, lib)
    const b = bridge()
    if (!b) return
    if (pushing) { pushAgain = true; return pushing }
    pushing = (async () => {
      do {
        pushAgain = false
        try {
          await b.write({ values: toStore(lib, lastParts) })
          lastParts = Math.max(1, Math.ceil(JSON.stringify(lib).length / PART_CHARS))
          syncState = 'synced'
        } catch (e) {
          syncState = 'offline'
          toast(e && e.message === 'too-large' ? 'Library too large to sync — saved on this device' : 'Sync failed — saved on this device')
        }
      } while (pushAgain)
      pushing = null
      renderSync()
    })()
    return pushing
  }

  function commit(mutator) {
    mutator(lib, Date.now())
    lib.updatedAt = Date.now()
    render()
    void push()
  }

  // actions
  async function copyPrompt(p) {
    try {
      await writeClipboardText(p.text)
      toast('Copied')
    } catch {
      try {
        await navigator.clipboard.writeText(p.text)
        toast('Copied')
      } catch {
        toast('Copy failed')
      }
    }
  }

  async function insertPrompt(p) {
    let ok = false
    try {
      ok = !!(host.composer && typeof host.composer.insertText === 'function') && (await host.composer.insertText(null, p.text, { mode: 'block' }))
    } catch {
      ok = false
    }
    if (ok) {
      setOpen(false)
    } else {
      toast('No active composer — copied instead')
      try { await writeClipboardText(p.text) } catch {}
    }
  }

  function savePrompt(form) {
    const text = form.text.trim()
    if (!text) {
      toast('Prompt is empty')
      return
    }
    const title = form.title.trim()
    const folderId = form.folderId && form.folderId !== NONE ? form.folderId : null
    commit(l => {
      if (form.id) {
        const p = l.prompts.find(x => x.id === form.id)
        if (p) Object.assign(p, { title, text, folderId, updatedAt: Date.now() })
      } else {
        const now = Date.now()
        l.prompts.unshift({ id: uid(), title, text, folderId, createdAt: now, updatedAt: now })
      }
    })
    editing = null
    render()
  }

  // first click arms, second click (within 3s) confirms — no native dialogs (Electron lacks prompt())
  function confirmArm(key) {
    if (armed === key) {
      armed = ''
      clearTimeout(armTimer)
      return true
    }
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

  // ui
  function toast(msg) {
    const t = root && root.querySelector('.pcb-toast')
    if (!t) return
    t.textContent = msg
    t.dataset.show = 'true'
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { t.dataset.show = 'false' }, 1400)
  }

  function railButton() {
    return document.querySelector(`[data-slot='global-nav'] .portal-nav-row[aria-label='${LABEL}']`)
  }

  function placeDrawer() {
    if (!root) return
    const nav = document.querySelector("[data-slot='global-nav']")
    const r = nav ? nav.getBoundingClientRect() : null
    const zoom = parseFloat(getComputedStyle(document.documentElement).zoom) || 1
    const left = r && r.width > 0 ? Math.round(r.right / zoom) + 8 : 8
    root.style.setProperty('--pcb-left', `${left}px`)
  }

  function setOpen(next) {
    open = next
    if (!open) { editing = null; folderEdit = null; menu = null }
    ensureRoot()
    placeDrawer()
    root.dataset.open = open ? 'true' : 'false'
    const btn = railButton()
    if (btn) btn.dataset.pcbOpen = open ? 'true' : 'false'
    if (open) {
      render()
      void pull()
      setTimeout(() => root && root.querySelector('.pcb-search input')?.focus(), 60)
    }
  }

  function ensureRoot() {
    if (root && document.body.contains(root)) return
    if (!document.getElementById(STYLE_ID)) {
      const st = document.createElement('style')
      st.id = STYLE_ID
      st.textContent = CSS
      document.head.appendChild(st)
    }
    root = document.createElement('div')
    root.id = ROOT_ID
    root.dataset.open = 'false'
    root.innerHTML = `<div class="pcb-scrim"></div><aside class="pcb-drawer" role="dialog" aria-label="${LABEL}"><div class="pcb-body"></div><div class="pcb-menu-layer"></div><div class="pcb-toast"></div></aside>`
    root.querySelector('.pcb-body').style.cssText = 'display:flex;flex-direction:column;flex:1;min-height:0;'
    // keep app shortcuts (Ctrl+K, Enter-to-send…) from firing while typing here
    root.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.matches('.pcb-folder-input')) {
        e.preventDefault()
        saveFolder(e.target.value)
      } else if (e.key === 'Escape') {
        e.preventDefault()
        if (menu) closeMenu()
        else if (folderEdit) { folderEdit = null; render() } else if (editing) { editing = null; render() } else setOpen(false)
      }
      e.stopPropagation()
    })
    root.addEventListener('click', onClick)
    root.addEventListener('input', e => {
      if (e.target.matches('.pcb-search input')) {
        query = e.target.value
        renderList()
      }
    })
    document.body.appendChild(root)
  }

  // ── menus: folder options (color/pin/rename/delete) and move-to-folder ──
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

  function renderMenu() {
    const layer = root && root.querySelector('.pcb-menu-layer')
    if (!layer) return
    root.querySelectorAll('.pcb-tile-more[data-open="true"]').forEach(b => (b.dataset.open = 'false'))
    if (!menu) { layer.innerHTML = ''; return }
    let html = ''
    if (menu.kind === 'folder') {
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
    // place next to the anchor, kept inside the drawer
    const m = layer.firstElementChild
    const d = root.querySelector('.pcb-drawer').getBoundingClientRect()
    // re-renders replace the button that opened the menu: find its fresh twin
    if (!menu.anchor || !document.body.contains(menu.anchor)) {
      const sel = menu.kind === 'folder' ? `[data-act="folder-menu"][data-folder="${menu.id}"]` : `[data-act="move-menu"][data-id="${menu.id}"]`
      menu.anchor = root.querySelector(sel)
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
      if (menu.anchor.classList.contains('pcb-tile-more')) menu.anchor.dataset.open = 'true'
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
    if (menu && !e.target.closest('.pcb-menu') && !(el && /^(folder-menu|move-menu)$/.test(el.dataset.act))) {
      closeMenu()
      return
    }
    if (!el) return
    const act = el.dataset.act
    switch (act) {
      case 'folder-menu': e.stopPropagation(); openMenu('folder', el.dataset.folder, el); return
      case 'move-menu': openMenu('move', el.dataset.id, el); return
      case 'set-color': if (menu) setFolderColor(menu.id, el.dataset.color); return
      case 'move-to': if (menu && el.dataset.current !== 'true') movePrompt(menu.id, el.dataset.folder); return
      case 'menu-pin': { const fid = menu.id; menu = null; armed = ''; commit((l, now) => { const t = l.folders.find(x => x.id === fid); if (t) { t.pinned = !t.pinned; t.updatedAt = now } }); renderMenu(); return }
      case 'menu-rename': { const fid = menu.id; menu = null; renderMenu(); folder = fid; query = ''; folderEdit = { id: fid, name: folderName(fid) }; render(); return }
      case 'menu-delete': {
        const fid = menu.id
        if (armed !== 'm:del:' + fid) { armed = 'm:del:' + fid; renderMenu(); return }
        armed = ''; menu = null; renderMenu()
        armed = 'f:' + fid // satisfy deleteFolder's two-step guard: this click is the confirmation
        deleteFolder(fid)
        return
      }
    }
    const id = el.dataset.id
    const p = id ? lib.prompts.find(x => x.id === id) : null
    switch (act) {
      case 'close': setOpen(false); break
      case 'new': editing = { title: '', text: '', folderId: folder !== ALL ? folder : NONE }; render(); break
      case 'folder': folder = el.dataset.folder; query = ''; folderEdit = null; render(); break
      case 'home': folder = ALL; query = ''; folderEdit = null; render(); break
      case 'pin': if (p) commit((l, now) => { const t = l.prompts.find(x => x.id === p.id); if (t) { t.pinned = !t.pinned; t.updatedAt = now } }); break
      case 'pin-folder': { const fid = el.dataset.folder; commit((l, now) => { const t = l.folders.find(x => x.id === fid); if (t) { t.pinned = !t.pinned; t.updatedAt = now } }); break }
      case 'add-folder': folderEdit = { name: '' }; render(); break
      case 'rename-folder': folderEdit = { id: folder, name: folderName(folder) }; render(); break
      case 'save-folder': saveFolder(root.querySelector('.pcb-folder-input')?.value); break
      case 'cancel-folder': folderEdit = null; render(); break
      case 'delete-folder': deleteFolder(folder); break
      case 'copy': if (p) void copyPrompt(p); break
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
  const inFolder = id => !!(id && id !== ALL && id !== NONE)

  function matches(p) {
    const q = query.trim().toLowerCase()
    if (!q) return true
    return (p.title || '').toLowerCase().includes(q) || p.text.toLowerCase().includes(q)
  }

  function syncLabel() {
    return syncState === 'synced' ? 'Synced' : syncState === 'offline' ? 'Offline' : ''
  }

  function renderSync() {
    const s = root && root.querySelector('.pcb-sync')
    if (s) s.textContent = syncLabel()
  }

  function dotStyle(folderId) {
    const f = lib.folders.find(x => x.id === folderId)
    const c = f && colorHex(f.color)
    return c ? `--pcb-fc:${c}` : ''
  }

  function card(p, showTag) {
    const tag = showTag && p.folderId ? folderName(p.folderId) : ''
    const fc = p.folderId ? colorHex((lib.folders.find(x => x.id === p.folderId) || {}).color) : ''
    return `<div class="pcb-card" data-pinned="${!!p.pinned}"${fc ? ` data-color style="--pcb-fc:${fc}"` : ''}>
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

  function renderList() {
    const list = root && root.querySelector('.pcb-list')
    if (!list) return
    const q = query.trim()

    // search: flat results (inside the open folder, or everywhere from home)
    if (q) {
      const items = pinFirst(lib.prompts.filter(p => (!inFolder(folder) || p.folderId === folder) && matches(p)))
      list.innerHTML = items.length ? items.map(p => card(p, !inFolder(folder))).join('') : '<div class="pcb-empty">No prompts match.</div>'
      return
    }

    // inside a folder
    if (inFolder(folder)) {
      const items = pinFirst(lib.prompts.filter(p => p.folderId === folder))
      list.innerHTML = items.length ? items.map(p => card(p, false)).join('') : '<div class="pcb-empty">This folder is empty.<br>Tap + to add a prompt here.</div>'
      return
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
    list.innerHTML = html
  }

  function render() {
    if (!root) return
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
            <button class="pcb-btn pcb-primary" data-act="save">Save</button>
          </div>
        </div>`
      setTimeout(() => body.querySelector('.pcb-textarea')?.focus(), 30)
      return
    }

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
          <button class="pcb-ib" data-act="close" title="Close">${ICON.close}</button>
        </div>`
      : `<div class="pcb-head">
          <div class="pcb-title">${LABEL}</div>
          <span class="pcb-sync">${syncLabel()}</span>
          <button class="pcb-ib" data-act="new" title="New prompt">${ICON.plus}</button>
          <button class="pcb-ib" data-act="close" title="Close">${ICON.close}</button>
        </div>`
    body.innerHTML = `${head}
      <label class="pcb-search">${ICON.search}<input dir="auto" placeholder="${f ? 'Search in folder' : 'Search'}" value="${esc(query)}"></label>
      <div class="pcb-list"></div>`
    renderList()
    if (folderEdit) setTimeout(() => body.querySelector('.pcb-folder-input')?.focus(), 30)
  }

  // rail click → toggle drawer instead of navigating to the fallback page
  const onRailClick = e => {
    const btn = e.target && e.target.closest && e.target.closest(`[data-slot='global-nav'] .portal-nav-row[aria-label='${LABEL}']`)
    if (!btn) return
    e.preventDefault()
    e.stopPropagation()
    e.stopImmediatePropagation()
    setOpen(!open)
  }
  window.addEventListener('click', onRailClick, true)
  cleanups.push(() => window.removeEventListener('click', onRailClick, true))

  // outside click closes the drawer but still reaches the app (non-modal, like a sidebar)
  const onOutside = e => {
    if (!open || !root) return
    const t = e.target
    if (root.querySelector('.pcb-drawer').contains(t)) return
    if (t && t.closest && t.closest(`[data-slot='global-nav'] .portal-nav-row[aria-label='${LABEL}']`)) return
    setOpen(false)
  }
  document.addEventListener('pointerdown', onOutside, true)
  cleanups.push(() => document.removeEventListener('pointerdown', onOutside, true))

  const onResize = () => open && placeDrawer()
  window.addEventListener('resize', onResize)
  cleanups.push(() => window.removeEventListener('resize', onResize))

  // live updates from other devices / windows
  const b = bridge()
  if (b && typeof b.onChanged === 'function') {
    try {
      const off = b.onChanged(snap => { if (adopt(snap) && open && !editing) render() })
      if (typeof off === 'function') cleanups.push(off)
    } catch {}
  }
  void pull()

  return {
    toggle: () => setOpen(!open),
    open: () => setOpen(true),
    dispose() {
      cleanups.forEach(f => { try { f() } catch {} })
      clearTimeout(toastTimer)
      clearTimeout(armTimer)
      root?.remove()
      document.getElementById(STYLE_ID)?.remove()
      const btn = railButton()
      if (btn) delete btn.dataset.pcbOpen
    }
  }
}

// Fallback page: only reached if the rail click was not intercepted (e.g. classic sidebar).
function FallbackPage({ controller }) {
  useEffect(() => {
    controller.open()
  }, [controller])
  return jsxs('div', {
    className: 'flex h-full flex-col items-center justify-center gap-3',
    style: { color: 'var(--ui-text-secondary)', fontSize: 13 },
    children: [
      jsx('div', { children: 'Prompty opens in the side drawer.' }),
      jsx('button', {
        type: 'button',
        onClick: () => controller.open(),
        style: { padding: '6px 12px', borderRadius: 8, border: '1px solid var(--ui-stroke-secondary)', background: 'transparent', color: 'var(--ui-text-primary)', cursor: 'pointer' },
        children: 'Open Prompty'
      })
    ]
  })
}

export default {
  id: PLUGIN_ID,
  name: 'Prompty',
  version: '0.1.0',
  description: 'Save prompts in folders; copy or insert them from a side drawer. Synced across devices.',
  defaultEnabled: true,
  register(ctx) {
    const controller = createController(ctx)
    ctx.onDispose(() => controller.dispose())

    ctx.register({ area: ROUTES_AREA, id: 'page', title: LABEL, data: { path: ROUTE }, render: () => jsx(FallbackPage, { controller }) })
    ctx.register({ area: SIDEBAR_NAV_AREA, id: 'nav', order: 10, data: { codicon: 'clippy', label: LABEL, path: ROUTE } })
    ctx.register({
      area: PALETTE_AREA,
      id: 'toggle',
      data: { id: `${PLUGIN_ID}.toggle`, label: 'Prompty: Toggle drawer', keywords: ['prompty', 'prompt', 'clipboard', 'snippet'], run: () => controller.toggle() }
    })
  }
}
