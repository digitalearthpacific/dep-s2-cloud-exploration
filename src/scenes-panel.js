/** Bottom panel: scene strip (RGB / SCL|QA / mask / masked RGB) + decomposed per-class row. */
import { SCL, PRESETS, QA_CLASSES, LS_PRESETS, DEFAULT_PRESET, maskClouds, maskLandsatClouds, toOps } from './mask.js';
import { rgbImage, sclImage, qaPixelImage, maskImage, medianRgbImage, canvasFor } from './render.js';
import { SENSORS } from './sensors.js';

const MASK_PINK = [255, 0, 255];
const pct = (m) => ((m.reduce((s, v) => s + v, 0) / m.length) * 100).toFixed(1);
// Every values entry always has all three fields, even for a preset written before `close`
// existed or one that never mentions a given class — so a number input never renders blank.
const normalize = (f) => ({ open: 0, close: 0, dilate: 0, ...(f ?? {}) });

function sensorConfig(sensorId) {
  const isLs = sensorId === 'ls';
  return {
    id: sensorId,
    classes: isLs ? QA_CLASSES : SCL.filter((c) => c.value !== 0),
    presets: isLs ? LS_PRESETS : PRESETS,
    maskFn: isLs ? maskLandsatClouds : maskClouds,
    qaArrKey: isLs ? 'qa_pixel' : 'scl',
    qaImgFn: isLs ? qaPixelImage : sclImage,
    rgbRange: SENSORS[sensorId].rgbRange,
    qaLabel: SENSORS[sensorId].qaLabel,
  };
}

export function createScenesPanel(root) {
  const el = {
    status: root.querySelector('#scenes-status'),
    strip: root.querySelector('#strip'),
    decomposed: root.querySelector('#decomposed'),
    classes: root.querySelector('#classes'),
    classRows: root.querySelector('#class-rows'),
    sceneFilterSlider: root.querySelector('#scene-filter-slider'),
    sceneFilterValue: root.querySelector('#scene-filter-value'),
    recalculate: root.querySelector('#recalculate'),
    preset: root.querySelector('#preset'),
    view: root.querySelector('#view'),
    medianCompare: root.querySelector('#median-compare'),
    medianOld: root.querySelector('#median-old'),
    medianNew: root.querySelector('#median-new'),
    medianSlider: root.querySelector('#median-slider'),
    medianHandle: root.querySelector('#median-handle'),
    modal: document.querySelector('#scene-modal'),
    modalTitle: document.querySelector('#modal-title'),
    modalClassRows: document.querySelector('#modal-class-rows'),
    modalMainRow: document.querySelector('#modal-main-row'),
    modalDecomposed: document.querySelector('#modal-decomposed'),
    modalClose: document.querySelector('#modal-close'),
    modalCancel: document.querySelector('#modal-cancel'),
    modalApply: document.querySelector('#modal-apply'),
    medianSideBySide: root.querySelector('#median-side-by-side'),
    compareModal: document.querySelector('#compare-modal'),
    compareTitle: document.querySelector('#compare-title'),
    compareViews: document.querySelector('#compare-views'),
    compareClose: document.querySelector('#compare-close'),
  };
  let cfg = sensorConfig('s2');
  // `values` remembers every class's open/dilate radii even while unchecked, so toggling
  // a class off and back on restores what was there rather than resetting to 0/0.
  // `enabled` is the set of class values currently applied to the mask.
  const state = {
    tiles: [],
    values: {},
    enabled: new Set(),
    selected: null,
    point: null,
    year: null,
    view: 'mask',
  };

  function loadPreset(name) {
    const preset = cfg.presets[name] ?? cfg.presets[DEFAULT_PRESET];
    state.values = Object.fromEntries(cfg.classes.map((c) => [c.value, normalize(preset[c.value])]));
    state.enabled = new Set(Object.keys(preset).map(Number));
  }
  loadPreset(DEFAULT_PRESET);

  const currentFilters = () => Object.fromEntries([...state.enabled].map((v) => [v, state.values[v]]));

  function renderClassRows(container, values, enabled, onChange) {
    const head = document.createElement('div');
    head.className = 'class-row class-head';
    head.innerHTML = `<span></span><span></span><span>${cfg.qaLabel} class</span>`
      + '<span title="Opening radius (px): removes blobs smaller than this, applied first">open</span>'
      + '<span title="Closing radius (px): fills small holes without growing the boundary, applied second">close</span>'
      + '<span title="Dilation radius (px): grows the mask by this, applied last">dilate</span>';
    const rows = cfg.classes.map((c) => {
      const on_ = enabled.has(c.value);
      const row = document.createElement('label');
      row.className = 'class-row' + (on_ ? '' : ' off');
      const on = Object.assign(document.createElement('input'), { type: 'checkbox', checked: on_ });
      const sw = document.createElement('span');
      sw.className = 'swatch'; sw.style.background = c.color;
      const name = document.createElement('span');
      name.textContent = c.name;
      const num = (key) => {
        const i = Object.assign(document.createElement('input'), { type: 'number', min: 0, max: 25, step: 1, value: values[c.value][key], disabled: !enabled.has(c.value) });
        i.addEventListener('change', () => { values[c.value][key] = Math.max(0, Number(i.value) || 0); onChange(); });
        return i;
      };
      on.addEventListener('change', () => {
        on.checked ? enabled.add(c.value) : enabled.delete(c.value);
        renderClassRows(container, values, enabled, onChange);
        onChange();
      });
      row.append(on, sw, name, num('open'), num('close'), num('dilate'));
      return row;
    });
    container.replaceChildren(head, ...rows);
  }

  // ── class / filter editor: one row per SCL/QA class, opening radius then dilation radius ──
  // Unchecking a class disables its inputs but keeps their values (`state.values`), so
  // re-checking it restores what was there instead of resetting to 0/0.
  function renderClassEditor() {
    renderClassRows(el.classRows, state.values, state.enabled, custom);
  }
  const custom = () => { el.preset.value = ''; };
  function renderPresetOptions() {
    el.preset.replaceChildren(
      ...Object.keys(cfg.presets).map((k) => Object.assign(document.createElement('option'), { value: k, textContent: k })),
      Object.assign(document.createElement('option'), { value: '', textContent: 'custom' }),
    );
    el.preset.value = DEFAULT_PRESET;
  }
  renderPresetOptions();
  el.preset.addEventListener('change', () => {
    if (!cfg.presets[el.preset.value]) return;
    loadPreset(el.preset.value);
    renderClassEditor();
  });
  // Live label only — like the class editor above, the filter itself doesn't apply until
  // Recalculate is pressed (a range input fires continuously while dragging; recomputing the
  // median on every tick of that would be far too much work for a slider drag).
  el.sceneFilterSlider.addEventListener('input', () => { el.sceneFilterValue.textContent = el.sceneFilterSlider.value; });
  el.recalculate.addEventListener('click', recomputeAll);
  // Display-only: which of the already-computed masks to draw, not a recompute.
  el.view.addEventListener('change', () => { state.view = el.view.value; renderStrip(); renderDecomposed(); });

  // ── median compare (far left): OLD vs NEW preset, fixed regardless of the live editor above ──
  const setWipe = (pct) => {
    el.medianNew.style.clipPath = `inset(0 0 0 ${pct}%)`;
    el.medianHandle.style.left = `${pct}%`;
  };
  el.medianSlider.addEventListener('input', () => setWipe(el.medianSlider.value));
  setWipe(el.medianSlider.value);
  el.compareClose.addEventListener('click', () => el.compareModal.close());
  el.medianSideBySide.addEventListener('click', () => {
    if (!state.tiles.length) return;
    const sensorName = cfg.id === 'ls' ? 'Landsat' : 'Sentinel-2';
    const loc = state.point ? `${state.point.lon.toFixed(4)}, ${state.point.lat.toFixed(4)}` : '';
    el.compareTitle.textContent = [`${sensorName} RGB Median`, loc, state.year].filter(Boolean).join(' - ');
    const cell = (label, src) => {
      const wrap = document.createElement('div');
      wrap.className = 'modal-cell';
      const c = document.createElement('canvas');
      c.width = src.width; c.height = src.height;
      c.style.width = c.style.height = '380px';
      c.getContext('2d').drawImage(src, 0, 0);
      wrap.append(label, c);
      return wrap;
    };
    el.compareViews.replaceChildren(cell('OLD', el.medianOld), cell('NEW', el.medianNew));
    el.compareModal.showModal();
  });

  // Force the median panel square by pinning both dimensions, in px, to #classes' own
  // rendered height. A CSS `aspect-ratio` on a grid item whose row height AND column width
  // are both auto/content-driven doesn't resolve reliably (each axis can be sized before the
  // other is known) — pin from a sibling that has no such ambiguity instead. Content-driven,
  // not viewport-driven: #classes' height comes from its fixed list of SCL rows.
  new ResizeObserver(() => {
    const h = el.classes.offsetHeight;
    if (h > 0) el.medianCompare.style.width = el.medianCompare.style.height = `${h}px`;
  }).observe(el.classes);

  // Computed once, after every scene has finished loading (see `renderMedian` below) — not
  // per tile as they stream in, so it never shows a partial, still-filling-in composite.
  // Scenes over the "exclude scenes over N% cloud" threshold are dropped from both composites
  // entirely (not just per-pixel masked) — the scene strip is untouched, this only affects
  // which scenes feed the median.
  function updateMedian() {
    const maxCloud = Number(el.sceneFilterSlider.value);
    const included = state.tiles.filter((t) => (t.item.properties['eo:cloud_cover'] ?? 0) <= maxCloud);
    const old = medianRgbImage(included, 'oldMask', cfg.rgbRange);
    const neu = medianRgbImage(included, 'newMask', cfg.rgbRange);
    for (const [canvas, img] of [[el.medianOld, old], [el.medianNew, neu]]) {
      if (!img) continue;
      canvas.width = img.width; canvas.height = img.height;
      canvas.getContext('2d').putImageData(img, 0, 0);
    }
  }

  // ── strip ──
  // ponytail: ~40 ms per 256² tile with the default preset, so ~3 s for a full year on the main thread;
  // move maskClouds into a Worker if filter edits feel sluggish.
  function compute(tile) {
    const t0 = performance.now();
    tile.result = cfg.maskFn(tile[cfg.qaArrKey], tile.size, tile.size, currentFilters());
    tile.ms = performance.now() - t0;
    // The median panel's "NEW" side is *this* mask — whatever the live editor currently
    // produces (NEW preset by default, but tracks any custom tweak once Recalculate is
    // pressed) — not a second, separately-frozen copy that would silently go stale.
    tile.newMask = tile.result.mask;
  }

  // OLD mask for the median-compare panel: the fixed original recipe, computed once per tile
  // at load time. This is the one side of the comparison that's deliberately never editable.
  function computeOldMask(tile) {
    tile.oldMask = cfg.maskFn(tile[cfg.qaArrKey], tile.size, tile.size, cfg.presets.OLD).mask;
  }

  function column(tile) {
    const col = document.createElement('div');
    col.className = 'scene' + (state.selected === tile ? ' selected' : '');
    const p = tile.item.properties;
    const tag = cfg.id === 'ls'
      ? (p['landsat:collection_category'] ?? '')
      : `PB ${p['s2:processing_baseline']}`;
    const head = document.createElement('div');
    head.className = 'scene-head';
    head.innerHTML = `<b>${p.datetime.slice(0, 10)}</b><br>${tag} · ${Math.round(p['eo:cloud_cover'])}% cloud<br>masked ${pct(tile.result.mask)}%`;
    const inspect = Object.assign(document.createElement('button'), {
      type: 'button', className: 'scene-inspect', textContent: '⤢', title: 'Inspect single scene',
    });
    inspect.addEventListener('click', (e) => { e.stopPropagation(); openInspectModal(tile); });
    head.append(inspect);
    col.append(head);
    col.append(canvasFor(cfg.qaImgFn(tile)));
    col.append(canvasFor(rgbImage(tile, { ...cfg.rgbRange, mask: tile.result.mask, maskColor: state.view === 'masked' ? null : MASK_PINK })));
    col.addEventListener('click', () => { state.selected = state.selected === tile ? null : tile; renderStrip(); renderDecomposed(); });
    return col;
  }

  function renderStrip() {
    el.strip.replaceChildren(...state.tiles.map(column));
  }

  function decomposedCells(tile, perClass, values, px = 160) {
    const byVal = Object.fromEntries(cfg.classes.map((c) => [c.value, c]));
    return Object.entries(perClass).map(([v, m]) => {
      const c = byVal[Number(v)];
      const cell = document.createElement('div');
      cell.className = 'scene';
      cell.innerHTML = `<div class="scene-head"><b>${c.name}</b><br>${toOps(values[v]).map(([o, r]) => `${o} ${r}`).join(', ') || 'no morphology'}<br>${pct(m)}%</div>`;
      cell.append(canvasFor(maskImage(m, tile.size, hexToRgb(c.color)), px));
      return cell;
    });
  }

  function renderDecomposed() {
    const tile = state.selected;
    if (!tile) { el.decomposed.replaceChildren(); return; }
    const cells = decomposedCells(tile, tile.result.perClass, state.values);
    const title = document.createElement('div');
    title.className = 'scene-head';
    title.innerHTML = `<b>${tile.item.properties.datetime.slice(0, 10)}</b><br>decomposed<br>${tile.ms.toFixed(0)} ms`;
    el.decomposed.replaceChildren(title, ...cells);
  }

  let modalDraft = null;

  function renderModalViews() {
    if (!modalDraft) return;
    const { tile, values, enabled } = modalDraft;
    const filters = Object.fromEntries([...enabled].map((v) => [v, values[v]]));
    const res = cfg.maskFn(tile[cfg.qaArrKey], tile.size, tile.size, filters);
    const p = tile.item.properties;
    el.modalTitle.textContent = `${p.datetime.slice(0, 10)} · ${Math.round(p['eo:cloud_cover'])}% cloud · masked ${pct(res.mask)}%`;
    const cell = (label, img) => {
      const wrap = document.createElement('div');
      wrap.className = 'modal-cell';
      wrap.append(label, canvasFor(img, 220));
      return wrap;
    };
    el.modalMainRow.replaceChildren(
      cell('RGB', rgbImage(tile, cfg.rgbRange)),
      cell(cfg.qaLabel, cfg.qaImgFn(tile)),
      cell('Masked', rgbImage(tile, { ...cfg.rgbRange, mask: res.mask, maskColor: state.view === 'masked' ? null : MASK_PINK })),
    );
    el.modalDecomposed.replaceChildren(...decomposedCells(tile, res.perClass, values, 140));
  }

  function openInspectModal(tile) {
    modalDraft = {
      tile,
      values: structuredClone(state.values),
      enabled: new Set(state.enabled),
    };
    renderClassRows(el.modalClassRows, modalDraft.values, modalDraft.enabled, renderModalViews);
    renderModalViews();
    el.modal.showModal();
  }

  el.modalClose.addEventListener('click', () => el.modal.close());
  el.modalCancel.addEventListener('click', () => el.modal.close());
  el.modalApply.addEventListener('click', () => {
    if (!modalDraft) return;
    state.values = modalDraft.values;
    state.enabled = modalDraft.enabled;
    custom();
    renderClassEditor();
    recomputeAll();
    el.modal.close();
  });

  // The one place that actually re-masks every loaded scene and redraws the median compare —
  // deliberately not wired to every checkbox/number-input change (that was ~40ms × up to ~100
  // tiles per keystroke); the "Recalculate" button below the class list triggers this instead.
  function recomputeAll() {
    for (const t of state.tiles) compute(t);
    renderStrip();
    renderDecomposed();
    updateMedian();
  }

  renderClassEditor();

  return {
    setSensor(sensorId) {
      cfg = sensorConfig(sensorId);
      loadPreset(DEFAULT_PRESET);
      renderPresetOptions();
      renderClassEditor();
    },
    setStatus(text) { el.status.textContent = text; },
    reset({ point = null, year = null } = {}) {
      state.tiles = []; state.selected = null; state.point = point; state.year = year;
      renderStrip(); renderDecomposed();
      for (const canvas of [el.medianOld, el.medianNew]) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    },
    addTile(tile) {
      compute(tile);
      computeOldMask(tile);
      state.tiles.push(tile);
      state.tiles.sort((a, b) => a.item.properties.datetime.localeCompare(b.item.properties.datetime));
      renderStrip();
    },
    // Call once all scenes for this point/year have loaded (or failed/aborted) — draws the
    // OLD vs NEW median composite from whatever tiles did make it in.
    renderMedian: updateMedian,
  };
}

const hexToRgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
