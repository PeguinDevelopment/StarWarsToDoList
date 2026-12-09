/* Eigene SVG-Grafiken: Planeten, Schiffs-Baupläne (je Klasse eine schlichte Silhouette), Droide N3-RD, Sternenfeld. */
(() => {
  'use strict';
  let gid = 0;

  // Planet mit Verlauf, Wolken-/Gasbändern und optionalem Status-Ring (0..1)
  function planet(p, size = 64, opts = {}) {
    const id = 'pg' + (++gid), r = 40;
    const ring = opts.progress != null ? Math.max(0, Math.min(1, opts.progress)) : null;
    const C = 2 * Math.PI * 46;
    const bands = p.gas
      ? [18, 30, 44, 58].map((y, i) => `<ellipse cx="50" cy="${y + 4}" rx="44" ry="${3 + (i % 2) * 2}" fill="${p.c2}" opacity=".35"/>`).join('')
      : [0, 1, 2].map(i => `<path d="M${18 + i * 9} ${36 + i * 13} q 16 -7 ${30 - i * 3} 0 t ${26} 2" stroke="${p.c1}" stroke-width="${3 - i * .6}" fill="none" opacity=".45" stroke-linecap="round"/>`).join('');
    return `<svg class="planet" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">
      <defs>
        <radialGradient id="${id}" cx="35%" cy="32%" r="75%"><stop offset="0" stop-color="${p.c1}"/><stop offset=".7" stop-color="${p.c2}"/><stop offset="1" stop-color="#05060a"/></radialGradient>
        <clipPath id="${id}c"><circle cx="50" cy="50" r="${r}"/></clipPath>
      </defs>
      ${opts.owned ? `<circle cx="50" cy="50" r="49" fill="none" stroke="var(--accent)" stroke-width="1.2" stroke-dasharray="2 3" opacity=".8"/>` : ''}
      <circle cx="50" cy="50" r="${r}" fill="url(#${id})"/>
      <g clip-path="url(#${id}c)">${bands}<circle cx="64" cy="62" r="40" fill="#000" opacity=".28"/></g>
      ${ring != null ? `<circle cx="50" cy="50" r="46" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="4"/>
        <circle cx="50" cy="50" r="46" fill="none" stroke="var(--accent)" stroke-width="4" stroke-linecap="round"
          stroke-dasharray="${(C * ring).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 50 50)"/>` : ''}
    </svg>`;
  }

  // Schiffs-Baupläne: eigene, schlichte Silhouetten je Klasse (von oben, Bug nach oben)
  const HULLS = {
    jaeger: `<path d="M50 8 L56 40 L56 70 L50 82 L44 70 L44 40 Z"/><path d="M44 52 L14 76 L14 82 L44 68 Z M56 52 L86 76 L86 82 L56 68 Z"/>
             <path d="M47 30 h6 v10 h-6 z" class="hl"/><path d="M14 60 v24 M86 60 v24" class="ln"/>`,
    abfang: `<path d="M50 10 L62 56 L80 66 L74 74 L56 70 L50 84 L44 70 L26 74 L20 66 L38 56 Z"/><circle cx="50" cy="44" r="6" class="hl"/>`,
    bomber: `<path d="M44 10 h12 v58 h-12 z"/><path d="M22 40 h10 v44 h-10 z M68 40 h10 v44 h-10 z"/><path d="M32 54 h36 v10 h-36 z"/>
             <path d="M46 16 h8 v10 h-8 z" class="hl"/><path d="M27 84 v6 M73 84 v6" class="ln"/>`,
    frachter: `<path d="M30 22 h40 l8 10 v40 l-8 10 h-40 l-8 -10 v-40 z"/><path d="M70 30 h16 v14 h-16 z"/><path d="M34 82 h32 v6 h-32 z" class="hl"/>
               <path d="M38 34 h24 v26 h-24 z" class="ln"/>`,
    korvette: `<path d="M44 6 h12 l4 10 v40 h-20 v-40 z"/><path d="M34 56 h32 v14 h-32 z"/><path d="M28 70 h44 v18 h-44 z"/>
               <path d="M32 88 v6 M41 88 v6 M50 88 v6 M59 88 v6 M68 88 v6" class="ln"/><path d="M47 14 h6 v6 h-6 z" class="hl"/>`,
    grosskampf: `<path d="M50 4 L84 86 L16 86 Z"/><path d="M42 58 h16 v12 h-16 z M38 70 h24 v8 h-24 z" class="hl"/>
                 <path d="M50 14 L50 56 M34 66 L50 30 M66 66 L50 30" class="ln"/><path d="M24 86 v6 M40 86 v6 M60 86 v6 M76 86 v6" class="ln"/>`,
  };
  function ship(cls, size = 56, cls2 = '') {
    return `<svg class="ship ${cls2}" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true"><g class="hull">${HULLS[cls] || HULLS.jaeger}</g></svg>`;
  }

  // N3-RD: eigener Ingenieurs-Droide – runder Kopf, ein großes Linsenauge, Antenne, Werkzeugarm
  function droid(size = 64, mood = 'ok') {
    const eye = mood === 'happy' ? '#7dff9a' : 'var(--accent)';
    return `<svg class="droid" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">
      <line x1="62" y1="16" x2="70" y2="4" stroke="#9fb3c8" stroke-width="2.5"/><circle cx="70" cy="4" r="3" fill="${eye}"/>
      <rect x="26" y="14" width="48" height="36" rx="16" fill="#c9d3de" stroke="#5c6b7a" stroke-width="2"/>
      <rect x="26" y="34" width="48" height="5" fill="#5c6b7a" opacity=".5"/>
      <circle cx="50" cy="30" r="10" fill="#1a2230" stroke="#5c6b7a" stroke-width="2"/><circle cx="50" cy="30" r="5" fill="${eye}"><animate attributeName="r" values="5;3.6;5" dur="3.2s" repeatCount="indefinite"/></circle>
      <circle cx="35" cy="22" r="2" fill="#f2c14e"/>
      <rect x="34" y="50" width="32" height="30" rx="5" fill="#aeb9c5" stroke="#5c6b7a" stroke-width="2"/>
      <rect x="40" y="56" width="20" height="8" rx="2" fill="#1a2230"/><rect x="42" y="58" width="6" height="4" fill="${eye}"/><rect x="50" y="58" width="3" height="4" fill="#f2c14e"/>
      <path d="M66 58 h10 l6 8 M82 66 l4 -4 M82 66 l4 4" stroke="#9fb3c8" stroke-width="3" fill="none" stroke-linecap="round"/>
      <rect x="36" y="80" width="10" height="12" rx="3" fill="#5c6b7a"/><rect x="54" y="80" width="10" height="12" rx="3" fill="#5c6b7a"/>
    </svg>`;
  }

  /* Meister Pinnwin – eigener Mentor fürs Tutorial: runder Pinguin in brauner Kapuzenrobe mit Leuchtschwert.
     Schwert und Gürtelschnalle leuchten in der Fraktionsfarbe (--accent). */
  function mentor(size = 96, talking = false) {
    return `<svg class="mentor ${talking ? 'talk' : ''}" viewBox="0 0 140 140" width="${size}" height="${size}" aria-hidden="true">
      <ellipse cx="68" cy="134" rx="38" ry="4" fill="#000" opacity=".35"/>
      <g transform="rotate(18 112 84)">
        <g class="blade"><rect x="109" y="18" width="6" height="58" rx="3" fill="#fff"/><rect x="107.5" y="18" width="9" height="58" rx="4.5" fill="var(--accent)" opacity=".55"/></g>
        <rect x="107" y="76" width="10" height="18" rx="2" fill="#8d97a6"/><rect x="107" y="80" width="10" height="3" fill="#3b4250"/><rect x="107" y="86" width="10" height="3" fill="#3b4250"/>
      </g>
      <path d="M34 72 Q26 126 40 130 H96 Q110 126 102 72 Q68 60 34 72Z" fill="#b08a5c" stroke="#7d6040" stroke-width="2"/>
      <path d="M56 130 L68 74 L80 130Z" fill="#e9dcc0"/>
      <rect x="40" y="100" width="56" height="7" rx="3" fill="#6b4f33"/><rect x="64" y="99" width="8" height="9" rx="2" fill="var(--accent)" class="clasp"/>
      <path d="M34 80 Q20 96 30 108 Q38 112 44 104 Q42 94 46 86Z" fill="#b08a5c" stroke="#7d6040" stroke-width="2"/>
      <path d="M100 80 Q114 88 112 98 Q106 104 98 100 Q96 92 92 86Z" fill="#b08a5c" stroke="#7d6040" stroke-width="2"/>
      <path d="M30 56 Q26 10 68 8 Q110 10 106 56 Q104 76 68 78 Q32 76 30 56Z" fill="#b08a5c" stroke="#7d6040" stroke-width="2"/>
      <ellipse cx="68" cy="50" rx="30" ry="28" fill="#1d2533"/>
      <path d="M44 54 Q42 32 68 32 Q94 32 92 54 Q90 72 68 74 Q46 72 44 54Z" fill="#f7f3ea"/>
      <g class="eyes"><ellipse cx="58" cy="52" rx="5" ry="6" fill="#152030"/><ellipse cx="78" cy="52" rx="5" ry="6" fill="#152030"/>
      <circle cx="59.5" cy="50" r="1.8" fill="#fff"/><circle cx="79.5" cy="50" r="1.8" fill="#fff"/></g>
      ${talking ? '<path class="mouth" d="M62 59 Q68 55 74 59 Q68 68 62 59Z" fill="#f2a33a"/>' : '<path d="M62 60 Q68 56 74 60 Q68 66 62 60Z" fill="#f2a33a"/>'}
      <ellipse cx="50" cy="62" rx="4.5" ry="2.6" fill="#ff9fb0" opacity=".6"/><ellipse cx="86" cy="62" rx="4.5" ry="2.6" fill="#ff9fb0" opacity=".6"/>
      <ellipse cx="54" cy="131" rx="11" ry="4.5" fill="#f2a33a"/><ellipse cx="84" cy="131" rx="11" ry="4.5" fill="#f2a33a"/>
    </svg>`;
  }

  // Fraktions-Abzeichen: eigene geometrische Zeichen (keine Original-Logos)
  const EMBLEMS = {
    rebellen: '<path d="M50 10 L60 40 L90 40 L66 58 L75 88 L50 70 L25 88 L34 58 L10 40 L40 40 Z" fill="none" stroke="currentColor" stroke-width="6" stroke-linejoin="round"/>',
    imperium: '<polygon points="50,6 88,28 88,72 50,94 12,72 12,28" fill="none" stroke="currentColor" stroke-width="6"/><circle cx="50" cy="50" r="14" fill="currentColor"/>',
    jedi: '<path d="M50 6 V94" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><path d="M20 70 Q50 30 80 70" fill="none" stroke="currentColor" stroke-width="6"/><circle cx="50" cy="40" r="10" fill="currentColor"/>',
    sith: '<path d="M50 8 L62 50 L50 92 L38 50 Z" fill="currentColor"/><path d="M14 50 H86" stroke="currentColor" stroke-width="6"/><circle cx="50" cy="50" r="30" fill="none" stroke="currentColor" stroke-width="5"/>',
  };
  const emblem = (f, size = 28) => `<svg class="emblem" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">${EMBLEMS[f] || EMBLEMS.rebellen}</svg>`;

  // Sternenfeld für die Galaxiekarte (fester Zufall, damit es nicht flackert)
  function starfield(w, h, n, seed = 7) {
    let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    let out = '';
    for (let i = 0; i < n; i++) out += `<circle cx="${(rnd() * w).toFixed(1)}" cy="${(rnd() * h).toFixed(1)}" r="${(rnd() * 1.4 + .3).toFixed(2)}" fill="#fff" opacity="${(rnd() * .6 + .2).toFixed(2)}"/>`;
    return out;
  }

  window.GFX = { planet, ship, droid, mentor, emblem, starfield };
})();
