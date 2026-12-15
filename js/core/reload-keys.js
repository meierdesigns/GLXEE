"use strict";

// Strip the cache-bust query param left over from a hard reload so it
// doesn't linger in the address bar.
if (location.search.includes('_cb=')) {
    const u = new URL(location.href);
    u.searchParams.delete('_cb');
    history.replaceState(null, '', u.toString());
}

// Reload keys inside embedded browsers (VS Code's browser keeps F5 /
// Ctrl+R / Ctrl+Shift+R for itself): when the page does get the key,
// reload here. Capture phase, so no menu handler can swallow it first.
window.addEventListener('keydown', (e) => {
    const hard = (e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.key === 'r' || e.key === 'R');
    const soft = e.key === 'F5'
        || ((e.key === 'F4' || e.code === 'F4') && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey)
        || ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'r' || e.key === 'R'));
    if (!hard && !soft) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    // F4 = full reset: forget the running session + menu position so the
    // boot intro and the start screen come up again.
    if (e.key === 'F4' || e.code === 'F4') {
        try {
            sessionStorage.removeItem('vf_app_running_v1');
            sessionStorage.removeItem('vf_menu_state_v1');
            localStorage.removeItem('vf_start_menu_state_v1');
            localStorage.removeItem('vf-build');
            localStorage.removeItem('vf-boot-id');
            sessionStorage.removeItem('vf-booted');
        } catch (err) { /* storage blocked */ }
    }
    // Ctrl/Cmd+Shift+R = hard cache wipe (local browser only). /__cache-clear is
    // local-dev only — hosted builds (itch.io) never POST/GET against the CDN.
    if (hard) {
        try {
            localStorage.removeItem('vf-build');
            localStorage.removeItem('vf-boot-id');
            sessionStorage.removeItem('vf-booted');
        } catch (err) { /* storage blocked */ }
        const go = () => {
            const u = new URL(location.href);
            u.searchParams.set('_cb', String(Date.now()));
            location.replace(u.toString());
        };
        const host = location.hostname || '';
        const localDev = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
        if (localDev) {
            fetch('/__cache-clear', { cache: 'no-store', credentials: 'same-origin' })
                .then(() => go(), () => go());
        } else {
            go();
        }
        return;
    }
    // Reload at once: waiting lets the running game write its state back.
    window.location.reload();
}, true);

// Arrow keys steer the game, never the browser: no page / panel scrolling.
// Bubble phase, so the app's own handlers have already run. Text fields,
// selects and sliders keep their arrows.
window.addEventListener('keydown', (e) => {
    if (!e.key || e.key.indexOf('Arrow') !== 0 || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    e.preventDefault();
});
// Embedded (iframe): a click hands the keyboard to the game, not the host page.
window.addEventListener('pointerdown', () => { if (window.self !== window.top) window.focus(); }, true);
