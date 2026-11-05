const ink = '#2a2036';
const skins = ['#ffd7a3', '#efb082', '#c9885c', '#a96949', '#815038', '#f8c4ab'];
const dyes = ['#332537', '#85503c', '#d89156', '#e4b75e', '#9f75cd', '#657b92'];
const clothes = ['#c1ce82', '#ad92e4', '#f1a2a5', '#86bed1', '#f5c46b', '#8c94db'];
const haircuts = [
  'M6 4h12v2h2v7h-3V9h-4v2H8v3H4V6h2z',
  'M6 3h12v2h2v16h-3V10h-4V8h-2v2H7v11H4V5h2z',
  'M7 4h11v2h2v7h-2V9h-3v2H8v2H4V7h3z M13 1h5v4h-5z',
  'M7 3h10v2h3v3h1v8h-4v-4h-2v-2H9v2H7v4H3V8h2V5h2z',
  'M6 4h12v2h2v7h-2v-2h-4V9h-3v2H7v2H4V6h2z M3 12h3v9H2v-6h1z M18 12h3v3h1v6h-4z',
  'M7 6h10v1h3v7h-2v-3H6v3H4V7h3z M5 4h14v4H5z',
];
const faces = [
  'M8 13h2v2H8z M14 13h2v2h-2z M11 17h2v1h-2z',
  'M7 12h5v4H7z M13 12h5v4h-5z M12 13h1v1h-1z M11 17h2v1h-2z',
  'M8 14h1v-1h2v1h-1v1H8z M14 13h2v1h1v1h-2v-1h-1z M11 16h3v2h-3z',
  'M7 12h4v1H7z M13 12h4v1h-4z M9 14h1v2H9z M14 14h1v2h-1z M11 18h3v1h-3z',
  'M8 13h2v2H8z M14 13h2v2h-2z M10 16h4v1h1v2H9v-2h1z',
  'M8 14h2v1H8z M14 13h2v2h-2z M11 17h3v1h-3z',
];
const wardrobe = [
  'M8 21h3v2h2v-2h3v2h-2v1h-4v-1H8z',
  'M6 23h12v2H6z M6 27h12v2H6z',
  'M7 21h2v4h6v-4h2v10H7z',
  'M8 21h2v3H8z M14 21h2v3h-2z M11 23h2v8h-2z',
  'M11 22h2v2h2v2h-2v2h-2v-2H9v-2h2z',
  'M8 21h2v2h4v-2h2v2h-2v2h-1v6h-2v-6h-1v-2H8z M15 26h3v1h-3z',
];

export const defaultAvatar = { gender: 0, hair: 0, face: 0, outfit: 0, skin: 0, color: 0 };
export const avatarOptions = {
  gender: ['남성', '여성'],
  hair: ['댄디', '긴 생머리', '번 헤어', '곱슬', '양갈래', '짧은 머리'],
  face: ['기본', '안경', '방긋', '진지', '수염', '윙크'],
  outfit: ['티셔츠', '스트라이프', '멜빵', '후디', '별무늬', '재킷'],
  skin: ['크림', '피치', '허니', '탠', '모카', '로즈'],
  color: ['잉크', '브라운', '구리빛', '골드', '라벤더', '블루'],
};

export function pixel(avatar = defaultAvatar, direction = 'front') {
  const { gender, hair, face, outfit, skin, color } = avatar;
  const tone = skins[skin];
  const side = gender === 1 ? 'M6 15h2v2H6z M16 15h2v2h-2z' : 'M8 19h8v1H8z';
  const back = direction === 'back';
  const look = direction === 'left' ? -2 : direction === 'right' ? 2 : 0;
  return `<svg class="pixel" viewBox="0 0 24 34" shape-rendering="crispEdges" aria-hidden="true">
    <path fill="${ink}" d="M6 3h12v2h2v6h1v6h-2v3h-3v1h3v2h2v7h-3v3H6v-3H3v-7h2v-2h3v-1H5v-3H3v-6h1V5h2z"/>
    <path fill="${tone}" d="M6 8h12v5h2v3h-2v2h-2v1H8v-1H6v-2H4v-3h2z M10 19h4v4h-4z M4 25h3v4H4z M17 25h3v4h-3z"/>
    <path fill="${clothes[outfit]}" d="M7 21h3v1h4v-1h3v2h3v3h-3v5H7v-5H4v-3h3z"/>
    <path fill="#fff5e2" d="${wardrobe[outfit]}"/>
    ${back ? `<path fill="${dyes[color]}" d="M5 7h14v9h-2v3H7v-3H5z"/>` : ''}
    <path fill="${dyes[color]}" d="${haircuts[hair]}"/>
    ${back ? '' : `<g transform="translate(${look} 0)">
      <path fill="#b6575c" opacity=".65" d="${side}"/>
      <path fill="${ink}" d="${faces[face]}"/>
      ${face === 1 ? '<path fill="#fff5e2" d="M8 13h2v2H8z M15 13h2v2h-2z"/>' : ''}
    </g>`}
    <path fill="#51445e" d="M7 31h4v1H7z M13 31h4v1h-4z"/>
  </svg>`;
}
