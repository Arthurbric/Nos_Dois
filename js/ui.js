/* =========================================================================
   Combinou — componentes de interface: toast, modal, teclado de PIN e efeitos
   ========================================================================= */
(function (CB) {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const G = () => window.gsap;

  /* ------------------------------ Toast ------------------------------ */
  function toast(msg, { icon = '', ms = 2600 } = {}) {
    let wrap = document.querySelector('.toasts');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'toasts';
      wrap.setAttribute('role', 'status');
      document.body.appendChild(wrap);
    }
    const t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = `${icon ? `<span class="toast-icon">${icon}</span>` : ''}<span>${esc(msg)}</span>`;
    wrap.appendChild(t);
    if (G()) G().fromTo(t, { y: -24, opacity: 0, scale: 0.96 }, { y: 0, opacity: 1, scale: 1, duration: 0.35, ease: 'back.out(1.6)' });
    setTimeout(() => {
      if (G()) G().to(t, { y: -12, opacity: 0, duration: 0.25, onComplete: () => t.remove() });
      else t.remove();
    }, ms);
  }

  /* ------------------------------ Modal ------------------------------ */
  /**
   * actions: [{ label, value, kind: 'primary'|'ghost'|'danger' }]
   * value pode ser uma função (sheet) => valor; se retornar undefined o modal continua aberto.
   */
  function modal({ title, body = '', actions = [{ label: 'OK', value: true, kind: 'primary' }], dismissValue = null, onMount, className = '' }) {
    return new Promise((resolve) => {
      const ov = document.createElement('div');
      ov.className = 'overlay';
      ov.innerHTML = `
        <div class="sheet ${className}" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
          <div class="sheet-grip" aria-hidden="true"></div>
          ${title ? `<h3 class="sheet-title" id="sheet-title">${title}</h3>` : ''}
          <div class="sheet-body">${body}</div>
          <div class="sheet-actions">
            ${actions.map((a, i) => `<button type="button" class="btn ${a.kind ? 'btn-' + a.kind : 'btn-ghost'}" data-i="${i}">${esc(a.label)}</button>`).join('')}
          </div>
        </div>`;
      document.body.appendChild(ov);
      document.body.classList.add('has-overlay');
      const sheet = ov.querySelector('.sheet');
      let closed = false;

      const close = (v) => {
        if (closed) return;
        closed = true;
        document.removeEventListener('keydown', onKey);
        const done = () => { ov.remove(); if (!document.querySelector('.overlay')) document.body.classList.remove('has-overlay'); };
        if (G()) {
          G().to(sheet, { y: 40, opacity: 0, duration: 0.2, ease: 'power2.in' });
          G().to(ov, { opacity: 0, duration: 0.22, onComplete: done });
        } else done();
        resolve(v);
      };
      const onKey = (e) => { if (e.key === 'Escape') close(dismissValue); };
      document.addEventListener('keydown', onKey);

      ov.addEventListener('click', (e) => {
        if (e.target === ov) return close(dismissValue);
        const b = e.target.closest('[data-i]');
        if (!b) return;
        const a = actions[Number(b.dataset.i)];
        const v = typeof a.value === 'function' ? a.value(sheet) : a.value;
        if (v !== undefined) close(v);
      });
      sheet.addEventListener('submit', (e) => {
        e.preventDefault();
        const primary = sheet.querySelector('.btn-primary');
        if (primary) primary.click();
      });

      if (G()) {
        G().fromTo(ov, { opacity: 0 }, { opacity: 1, duration: 0.2 });
        G().fromTo(sheet, { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, ease: 'power3.out' });
      }
      if (onMount) onMount(sheet, close);
      const first = sheet.querySelector('input, textarea, select');
      if (first && window.innerWidth > 700) setTimeout(() => first.focus(), 60);
    });
  }

  function confirm(title, text, { ok = 'Confirmar', cancel = 'Cancelar', danger = false } = {}) {
    return modal({
      title: esc(title),
      body: `<p>${text}</p>`,
      actions: [
        { label: cancel, value: false, kind: 'ghost' },
        { label: ok, value: true, kind: danger ? 'danger' : 'primary' },
      ],
      dismissValue: false,
    });
  }

  /* ---------------------------- Teclado de PIN ---------------------------- */
  /**
   * mode 'verify': resolve true/false.
   * mode 'create': pede duas vezes e resolve com o PIN (string) ou null.
   */
  let pinFails = 0;
  let pinLockedUntil = 0;
  const lockLeft = () => Math.ceil((pinLockedUntil - Date.now()) / 1000);

  function pin({ title, subtitle = '', expected = null, mode = 'verify', avatar = '🔒', canCancel = true }) {
    return new Promise((resolve) => {
      let buf = '';
      let first = null;
      const ov = document.createElement('div');
      ov.className = 'overlay overlay-pin';
      ov.innerHTML = `
        <div class="pinpad" role="dialog" aria-modal="true" aria-label="${esc(title)}">
          ${canCancel ? '<button type="button" class="icon-btn pin-close" data-k="close" aria-label="Cancelar">✕</button>' : ''}
          <div class="pin-avatar">${avatar}</div>
          <h3 class="pin-title">${esc(title)}</h3>
          <p class="pin-sub">${subtitle}</p>
          <div class="pin-dots" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
          <p class="pin-msg" aria-live="assertive"></p>
          <div class="pin-keys">
            ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" class="pin-key" data-k="${n}">${n}</button>`).join('')}
            <span></span>
            <button type="button" class="pin-key" data-k="0">0</button>
            <button type="button" class="pin-key pin-key-soft" data-k="del" aria-label="Apagar">⌫</button>
          </div>
        </div>`;
      document.body.appendChild(ov);
      document.body.classList.add('has-overlay');
      const pad = ov.querySelector('.pinpad');
      const dots = [...ov.querySelectorAll('.pin-dots i')];
      const msg = ov.querySelector('.pin-msg');
      const titleEl = ov.querySelector('.pin-title');
      let locked = false;

      const paint = () => dots.forEach((d, i) => d.classList.toggle('on', i < buf.length));
      const close = (v) => {
        document.removeEventListener('keydown', onKey);
        const done = () => { ov.remove(); if (!document.querySelector('.overlay')) document.body.classList.remove('has-overlay'); };
        if (G()) G().to(ov, { opacity: 0, duration: 0.2, onComplete: done }); else done();
        resolve(v);
      };
      const fail = (text) => {
        msg.textContent = text;
        if (navigator.vibrate) navigator.vibrate([30, 40, 30]);
        if (G()) G().fromTo(pad.querySelector('.pin-dots'), { x: -10 }, { x: 0, duration: 0.5, ease: 'elastic.out(1.2, 0.3)' });
        buf = '';
        setTimeout(paint, 150);
      };
      const check = () => {
        if (mode === 'verify') {
          if (buf === String(expected)) {
            pinFails = 0;
            locked = true;
            dots.forEach((d) => d.classList.add('ok'));
            setTimeout(() => close(true), 220);
          } else if (++pinFails >= 5) {
            pinFails = 0;
            pinLockedUntil = Date.now() + 30000;
            fail('Muitas tentativas. Espere 30 segundos.');
          } else fail(`PIN incorreto. Tente de novo (${5 - pinFails} ${5 - pinFails === 1 ? 'tentativa' : 'tentativas'}).`);
          return;
        }
        // mode create
        if (first === null) {
          first = buf; buf = '';
          titleEl.textContent = 'Confirme o PIN';
          msg.textContent = '';
          setTimeout(paint, 120);
        } else if (buf === first) {
          locked = true;
          dots.forEach((d) => d.classList.add('ok'));
          setTimeout(() => close(buf), 220);
        } else {
          first = null;
          titleEl.textContent = title;
          fail('Os PINs não conferem. Comece de novo.');
        }
      };
      const press = (k) => {
        if (locked) return;
        if (k === 'close') return close(mode === 'verify' ? false : null);
        if (k === 'del') { buf = buf.slice(0, -1); paint(); return; }
        if (mode === 'verify' && lockLeft() > 0) { msg.textContent = `Muitas tentativas. Espere ${lockLeft()} s.`; return; }
        if (buf.length >= 4) return;
        buf += k;
        msg.textContent = '';
        paint();
        if (buf.length === 4) setTimeout(check, 140);
      };
      const onKey = (e) => {
        if (/^[0-9]$/.test(e.key)) press(e.key);
        else if (e.key === 'Backspace') press('del');
        else if (e.key === 'Escape' && canCancel) press('close');
      };
      document.addEventListener('keydown', onKey);
      ov.addEventListener('click', (e) => {
        const b = e.target.closest('[data-k]');
        if (b) press(b.dataset.k);
      });
      if (G()) {
        G().fromTo(ov, { opacity: 0 }, { opacity: 1, duration: 0.2 });
        G().fromTo(pad, { y: 30, scale: 0.97 }, { y: 0, scale: 1, duration: 0.45, ease: 'power3.out' });
        G().fromTo(ov.querySelectorAll('.pin-key'), { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3, stagger: 0.02, delay: 0.05 });
      }
    });
  }

  /* ------------------------------ Efeitos ------------------------------ */
  const PALETTES = {
    comida: ['#FFB347', '#FF6B5E', '#FFE29A', '#FF8FAB'],
    saida: ['#5AC8FA', '#6A5CFF', '#B3E5FF', '#FF8FAB'],
    jogo: ['#3DDC97', '#00C2A8', '#C6F68D', '#FFD166'],
    surpresa: ['#FF8FC7', '#B98BFF', '#FFD6E8', '#FFE29A'],
    picante: ['#D4AF6A', '#8E1E3C', '#F3E3C0', '#5A0F24'],
  };

  const fx = {
    reduceMotion,
    screenIn(root) {
      if (!G() || reduceMotion()) return;
      G().fromTo(root, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power1.out' });
      const els = root.querySelectorAll('.reveal');
      if (els.length) {
        G().fromTo(els, { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.55, stagger: 0.055, ease: 'power3.out', clearProps: 'transform,opacity' });
      }
    },
    pop(el) {
      if (!G() || !el || reduceMotion()) return;
      G().fromTo(el, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.7, ease: 'elastic.out(1, 0.55)' });
    },
    confetti(cat, big = false) {
      if (typeof window.confetti !== 'function' || reduceMotion()) return;
      const colors = PALETTES[cat] || PALETTES.surpresa;
      const elegant = cat === 'picante';
      const base = { colors, disableForReducedMotion: true, zIndex: 60 };
      if (elegant) {
        window.confetti({ ...base, particleCount: big ? 70 : 40, spread: 80, startVelocity: 28, gravity: 0.6, scalar: 0.8, ticks: 260, shapes: ['circle'], origin: { y: 0.55 } });
        return;
      }
      window.confetti({ ...base, particleCount: big ? 140 : 90, spread: 75, origin: { y: 0.6 } });
      if (big) {
        setTimeout(() => window.confetti({ ...base, particleCount: 60, angle: 60, spread: 60, origin: { x: 0, y: 0.7 } }), 220);
        setTimeout(() => window.confetti({ ...base, particleCount: 60, angle: 120, spread: 60, origin: { x: 1, y: 0.7 } }), 380);
      }
    },
    countUp(el, to, duration = 1.2) {
      if (!el) return;
      if (!G() || reduceMotion()) { el.textContent = to; return; }
      const o = { v: 0 };
      G().to(o, { v: to, duration, ease: 'power2.out', onUpdate: () => { el.textContent = Math.round(o.v); } });
    },
    ring(circle, pct, duration = 1.3) {
      if (!circle) return;
      const r = Number(circle.getAttribute('r'));
      const c = 2 * Math.PI * r;
      circle.style.strokeDasharray = `${c}`;
      const end = c * (1 - pct / 100);
      if (!G() || reduceMotion()) { circle.style.strokeDashoffset = `${end}`; return; }
      G().fromTo(circle, { strokeDashoffset: c }, { strokeDashoffset: end, duration, ease: 'power2.out' });
    },
  };

  CB.ui = { esc, toast, modal, confirm, pin };
  CB.fx = fx;
})(window.CB = window.CB || {});
