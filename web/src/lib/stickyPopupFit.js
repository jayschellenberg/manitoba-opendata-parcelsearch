/*
 * Keep a sticky (click) popup inside the map and clear of the place
 * search box, ported from the Winnipeg app's fitResultPopup (map.js,
 * 2026-12-03).
 *
 * MapLibre's own placement only knows the map's edges, and only by the
 * popup's size: on a short map (browser zoom at 200% leaves it a few
 * hundred CSS px tall) a tall parcel popup ran past the bottom edge and
 * its Assessment / MLS Area lines and links were cut off. When the
 * default placement already fits it is left alone, so the full-size map
 * looks as it did. Otherwise: the side of the point with more room, the
 * height capped to that room, and the content scrolls inside.
 *
 * Refit (a) on opening, (b) after every setHTML (async content can
 * make it taller), and (c) on map 'resize', which browser zoom and window
 * resizes fire: without (c) a popup opened at 100% kept that placement at
 * 200% until it was closed and reopened.
 */

const TIP = 14;        // the popup's tip, plus a hair
const MIN_HEIGHT = 96;

/**
 * Pure placement. All boxes are in map-container pixels.
 * @param {{x:number,y:number}} pos  the popup's point
 * @param {{W:number,H:number}} map  map size
 * @param {number} w                 popup content width
 * @param {{left:number,right:number,bottom:number}|null} avoid  a box to stay
 *        below when the popup would sit under it (the place search)
 * @returns {{anchor:string, maxHeight:number}}
 */
export function stickyPopupPlacement(pos, { W, H }, w, avoid = null) {
  // Horizontal: centred on the point as MapLibre does, unless that runs
  // off an edge; then to whichever side of the point it fits.
  const sides = [['', pos.x - w / 2], ['-left', pos.x], ['-right', pos.x - w]];
  const [side, x0] = sides.find(([, x]) => x >= 0 && x + w <= W) ?? sides[0];
  const underAvoid = !!avoid && x0 < avoid.right + 6 && x0 + w > avoid.left - 6;
  const ceiling = underAvoid ? avoid.bottom + 6 : 0;
  const above = pos.y - ceiling;
  const below = H - pos.y;
  return {
    anchor: `${below >= above ? 'top' : 'bottom'}${side}`,
    maxHeight: Math.max(MIN_HEIGHT, Math.max(above, below) - TIP - 6),
  };
}

/**
 * Wire one sticky popup. Returns `fit()`: call it after every setHTML
 * while the popup is open. Opening (addTo) is caught by the 'open' event.
 */
export function fitStickyPopup(map, popup, { avoidSelector = '.place-search' } = {}) {
  const contentEl = () => popup.getElement()?.querySelector('.maplibregl-popup-content');

  const fitNow = () => {
    const content = contentEl();
    if (!content || !popup.isOpen()) return;
    const lngLat = popup.getLngLat();
    // Start from MapLibre's own placement: an earlier fit's anchor and
    // height would otherwise stick to a map that has since grown.
    content.style.maxHeight = '';
    content.style.overflowY = '';
    popup.options.anchor = undefined;
    popup.setLngLat(lngLat);

    const hostEl = map.getContainer();
    const host = hostEl.getBoundingClientRect();
    const avoidEl = avoidSelector ? hostEl.querySelector(avoidSelector) : null;
    const a = avoidEl?.getBoundingClientRect();
    const find = a && a.width > 0 ? a : null;
    const hits = (r, b) => !!b
      && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
    const now = content.getBoundingClientRect();
    const outside = now.top < host.top || now.bottom > host.bottom
      || now.left < host.left || now.right > host.right;
    if (!outside && !hits(now, find)) return;

    const { anchor, maxHeight } = stickyPopupPlacement(
      map.project(lngLat),
      { W: host.width, H: host.height },
      now.width,
      find && { left: find.left - host.left, right: find.right - host.left, bottom: find.bottom - host.top },
    );
    content.style.maxHeight = `${maxHeight}px`;
    content.style.overflowY = 'auto';
    popup.options.anchor = anchor;
    popup.setLngLat(lngLat);
  };

  // Open and setHTML fit at once (measuring forces the layout), so the
  // popup never shows a frame hanging off the map. A resize fits a frame
  // later, so the map and the search box have their new layout.
  let frame = 0;
  popup.on('open', fitNow);
  map.on('resize', () => {
    if (!popup.isOpen()) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fitNow);
  });
  return fitNow;
}
