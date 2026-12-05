"use strict";

// Left-drag on empty shop/station space scrolls the nearest scrollable pane (mouse only; touch already pans).
(function dragScroll() {
    if (window._vfDragScroll) return;
    window._vfDragScroll = true;
    const ROOTS = '.home-station-overlay, [class*="vf-iss"], .hs-res-buy-modal, #devLibraryOverlay';
    const SKIP = 'button, a, input, select, textarea, label, canvas, [draggable="true"], [data-drag-key], .hs-storage-cell, .hs-slider, [role="slider"], [contenteditable], .dl-dual, .dl-dual-h, .dl-switch, .dl-secbtn, .dl-pick, .dl-slider, .dl-prev-ctl';
    const scrollable = (el, root) => {
        for (let n = el; n && n !== document.body; n = n.parentElement) {
            const cs = getComputedStyle(n);
            const y = /(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 1;
            const x = /(auto|scroll)/.test(cs.overflowX) && n.scrollWidth > n.clientWidth + 1;
            if (y || x) return n;
        }
        return null;
    };
    document.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.pointerType !== 'mouse' || !e.target.closest) return;
        const root = e.target.closest(ROOTS);
        if (!root || e.target.closest(SKIP)) return;
        const pane = scrollable(e.target, root);
        if (!pane) return;
        const sx = e.clientX, sy = e.clientY, l0 = pane.scrollLeft, t0 = pane.scrollTop;
        let moved = false;
        const move = (m) => {
            const dx = m.clientX - sx, dy = m.clientY - sy;
            if (!moved && Math.hypot(dx, dy) < 6) return;
            if (!moved) { moved = true; document.body.classList.add('vf-drag-scrolling'); }
            pane.scrollLeft = l0 - dx;
            pane.scrollTop = t0 - dy;
            m.preventDefault();
        };
        const up = () => {
            window.removeEventListener('pointermove', move, true);
            window.removeEventListener('pointerup', up, true);
            window.removeEventListener('pointercancel', up, true);
            document.body.classList.remove('vf-drag-scrolling');
            if (moved) {
                const stop = (c) => { c.stopPropagation(); c.preventDefault(); };
                window.addEventListener('click', stop, { capture: true, once: true });
                setTimeout(() => window.removeEventListener('click', stop, true), 0);
            }
        };
        window.addEventListener('pointermove', move, true);
        window.addEventListener('pointerup', up, true);
        window.addEventListener('pointercancel', up, true);
    }, true);
})();
