const ink = '#2a2036';
const skin = '#ffd3ad';
const skinShadow = '#efb88d';
const pink = '#f79883';
const white = '#fff9eb';

// Keep the existing avatar payload so older rooms and saved profiles still load.
function avatar(gender, hair, face, outfit, color) {
  return { gender, hair, face, outfit, skin: 0, color };
}

const shortHair = 'M9 3h7v2h4v2h2v8h-2v-4H4v4H2V7h2V5h5z';
const longHair = 'M8 3h8v2h4v2h2v4h1v16h-4v-6h1v-7h-3v-2h-4v-2H7v2H5v2H4v7h1v6H1V11h1V7h2V5h4z';
const wideSmile = 'M6 19h12v2h-2v2H8v-2H6z';
const sideSmile = 'M5 19h8v2H9v2H5z';

export const avatarPresets = [
  { avatar: avatar(0, 0, 2, 5, 1), hair: '#963e24', cut: shortHair, shirt: '#416695', mouth: wideSmile, lip: white },
  { avatar: avatar(0, 1, 0, 5, 0), hair: '#4d2d20', cut: 'M8 3h6v2h6v2h2v16h-2V11H4v12H2V7h2V5h4z', shirt: '#606273', mouth: 'M6 20h4v4H6z', lip: pink },
  { avatar: avatar(0, 2, 0, 5, 3), hair: '#c47c28', cut: 'M9 3h6v2h4v2h3v14h-2V11H4v10H2V7h3V5h4z', shirt: '#38364f', mouth: 'M9 19h6v2H9z', lip: pink },
  { avatar: avatar(1, 1, 0, 5, 0), hair: '#3b1925', cut: longHair, shirt: '#b43643', mouth: 'M8 21h2v2H8z', lip: '#e65d51' },
  { avatar: avatar(1, 0, 2, 5, 3), hair: '#f1d76e', cut: 'M7 3h10v2h4v3h2v18h-5v-4h2v-8h-2v-2h-3v-2H8v2H5v2H4v8h2v4H1V8h2V5h4z', shirt: '#b9528c', mouth: 'M6 19h12v2h-2v2h-2v2h-4v-2H8v-2H6z', lip: white },
  { avatar: avatar(1, 3, 2, 5, 2), hair: '#a64428', cut: longHair, shirt: '#37624e', mouth: 'M10 19h6v4h-4v-2h-2z', lip: '#e65d51' },
  { avatar: avatar(0, 4, 2, 0, 1), hair: null, cut: '', shirt: '#cf772e', mouth: sideSmile, lip: white },
  { avatar: avatar(1, 5, 0, 5, 1), hair: '#683722', cut: 'M8 3h8v2h4v3h2v16h-2v3h-3v-4h2v-9h-2v-3H5v3H4v9h2v4H3v-3H1V8h2V5h5z', shirt: '#38353d', collar: '#b93f45', mouth: 'M9 20h6v4H9z', lip: pink },
  { avatar: avatar(0, 5, 0, 5, 5), hair: '#85838a', cut: 'M4 6h2v2H4v9H2V8h2z M18 6h2v2h2v9h-2V8h-2z', temples: true, shirt: '#875847', mouth: 'M8 21h8v2H8z', lip: '#986d54' },
];

export function findPreset(avatar) {
  return avatarPresets.find(preset => preset.avatar.gender === avatar?.gender && preset.avatar.hair === avatar?.hair)
    ?? avatarPresets[avatar?.gender === 1 ? 3 : 0];
}

export function pixel(avatar, direction = 'front') {
  const preset = findPreset(avatar);
  const back = direction === 'back';
  const look = direction === 'left' ? -1 : direction === 'right' ? 1 : 0;
  return `<svg class="pixel" viewBox="0 0 24 34" shape-rendering="crispEdges" aria-hidden="true">
    <path fill="${skin}" d="M8 3h8v2h4v3h1v7h2v5h-2v5h-2v2H5v-2H3v-5H1v-5h2V8h1V5h4z"/>
    <path fill="${skinShadow}" d="M8 26h8v3h-2v3h-4v-3H8z"/>
    ${back && preset.hair && !preset.temples ? `<path fill="${preset.hair}" d="M5 10h14v12h-2v3H7v-3H5z"/>` : ''}
    ${preset.hair ? `<path fill="${preset.hair}" d="${preset.cut}"/>` : ''}
    <path fill="${preset.shirt}" d="M4 28h5v2h2v2h2v-2h2v-2h5v2h3v3H1v-3h3z"/>
    ${preset.collar ? `<path fill="${preset.collar}" d="M4 28h5v2H4z M15 28h5v2h-5z"/>` : ''}
    ${back ? '' : `<g transform="translate(${look} 0)">
      <path fill="${ink}" d="M6 15h2v2H6z M16 15h2v2h-2z"/>
      <path fill="${preset.lip}" d="${preset.mouth}"/>
    </g>`}
  </svg>`;
}
