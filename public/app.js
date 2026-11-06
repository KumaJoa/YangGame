import { avatarPresets, findPreset, pixel } from './pixel.js';

const app = document.querySelector('#app');
const toast = document.querySelector('#toast');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const profileKey = 'yanggame-profile';
const sessionKey = 'yanggame-seat';
const icons = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  person: '<circle cx="12" cy="7" r="3"/><path d="M5 21v-3a7 7 0 0 1 14 0v3"/>',
  arrow: '<path d="m10 5-7 7 7 7M3 12h18"/>',
  right: '<path d="m14 5 7 7-7 7M21 12H3"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 4H6a2 2 0 0 0-2 2v10"/>',
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function loadProfile() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(profileKey)); } catch { /* use defaults */ }
  const { avatar } = findPreset(saved?.avatar);
  return { avatar, name: typeof saved?.name === 'string' ? saved.name.slice(0, 12) : '' };
}

let profile = loadProfile();
let token = sessionStorage.getItem(sessionKey);
let page = token ? 'connecting' : 'home';
let state = null;
let connection = null;
let connected = false;
let busy = false;
let editing = null;
let toastTimer;
let composing = false;
let renderPending = false;
let renderedScreen;
let screenAnimation;
let stateReceivedAt = 0;
let bubbleTimer;

function notice(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3500);
}

function saveProfile() {
  localStorage.setItem(profileKey, JSON.stringify(profile));
}

function go(next) {
  page = next;
  if (next === 'avatar') editing = findPreset(profile.avatar);
  render();
  window.scrollTo(0, 0);
  app.querySelector('h1')?.focus({ preventScroll: true });
}

async function request(path, body, seatToken = token) {
  const headers = { 'Content-Type': 'application/json' };
  if (seatToken) headers.Authorization = 'Bearer ' + seatToken;
  const response = await fetch('/api/' + path, { method: 'POST', headers, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status });
  return data;
}

function clearSeat(message) {
  connection?.close();
  connection = null;
  connected = false;
  token = null;
  state = null;
  sessionStorage.removeItem(sessionKey);
  go('home');
  if (message) notice(message);
}

function enterRoom(entered) {
  token = entered.token;
  sessionStorage.setItem(sessionKey, token);
  state = entered.state;
  stateReceivedAt = performance.now();
  go('room');
  connect();
}

function connect() {
  const stream = new EventSource('/api/events?token=' + encodeURIComponent(token));
  connection?.close();
  connection = stream;
  stream.onmessage = event => {
    if (connection !== stream) return;
    const previousPhase = state?.phase;
    state = JSON.parse(event.data);
    stateReceivedAt = performance.now();
    connected = true;
    if (page !== 'room') go('room');
    else {
      if (previousPhase !== state.phase) {
        const guess = app.querySelector('#guess-input');
        if (guess) guess.value = '';
      }
      render();
    }
  };
  stream.addEventListener('closed', event => {
    if (connection === stream) clearSeat(JSON.parse(event.data));
  });
  stream.onerror = () => {
    if (connection !== stream) return;
    connected = false;
    if (stream.readyState === EventSource.CLOSED) clearSeat('방 연결이 종료되었어요. 다시 입장해 주세요.');
    else render();
  };
}

function home() {
  const cards = [
    ['create', 'plus', '방 만들기', '5자리 코드를 발급받고 친구를 초대해요.'],
    ['join', 'search', '방 찾기', '친구가 알려준 코드로 테이블에 앉아요.'],
    ['avatar', 'person', '캐릭터 선택', '픽셀 캐릭터 9종 중 하나를 골라요.'],
  ];
  return `<section class="hero">
    <div class="hero-copy"><div class="eyebrow"><span>◆</span> 이름표 추리 게임</div>
      <h1 tabindex="-1">양세찬 <em>게임</em></h1>
      <p>내 이름표만 보이지 않는다!<br>친구들에게 질문하고, 내 정체를 맞혀 보세요.</p>
      <div class="hero-tags"><span>2–5인 대전</span><span>시간 제한 없음</span></div>
    </div>
    <div class="hero-art" aria-hidden="true">
      <div class="art-label"><span>●</span> THE MYSTERY TABLE</div>
      <span class="spark s1">✦</span><span class="spark s2">✦</span><span class="spark s3">+</span>
      <div class="art-stage">
        <div class="art-table"></div>
        <div class="art-character left"><b>힌트!</b>${pixel(avatarPresets[4].avatar)}</div>
        <div class="art-character middle"><b>?</b>${pixel(profile.avatar)}</div>
        <div class="art-character right"><b>누구?</b>${pixel(avatarPresets[5].avatar)}</div>
      </div>
      <div class="art-dots">▪ ▪ ▪ ▪ ▪</div>
    </div>
  </section>
  <section class="menu" aria-label="게임 메뉴">${cards.map(([key, glyph, title, hint], index) => `
    <button class="menu-card ${key}" data-page="${key}" type="button">
      <span class="menu-top"><span class="menu-icon">${icon(glyph)}</span><small>0${index + 1}</small></span>
      <span class="menu-title">${title} ${icon('right')}</span>
      <span class="menu-hint">${hint}</span>
    </button>`).join('')}</section>
  <button class="secondary test-room-button" data-test-room type="button">테스트방 만들기</button>
  <section class="rules" aria-label="게임 방법">
    <h2>게임 방법</h2>
    <div><b>01</b><span>다른 사람의 이름표를 확인해요.</span></div>
    <div><b>02</b><span>내 차례에 내 인물에 대해 질문해요.</span></div>
    <div><b>03</b><span>가장 먼저 내 인물을 맞히면 승리!</span></div>
  </section>`;
}

function entrance() {
  const joining = page === 'join';
  return `<section class="panel entrance">
    <button class="back" data-page="home" type="button">${icon('arrow')} 홈</button>
    <div class="eyebrow"><span>◆</span> ${joining ? 'JOIN A ROOM' : 'CREATE A ROOM'}</div>
    <h1 tabindex="-1">${joining ? '방 찾기' : '방 만들기'}</h1>
    <p>${joining ? '친구에게 받은 숫자 5자리 코드를 입력하세요.' : '방을 만든 뒤, 5자리 코드를 친구들에게 알려 주세요.'}</p>
    <div class="profile-strip">${pixel(profile.avatar)} <span>내 캐릭터</span></div>
    <form id="enter-form">
      <label for="nickname">닉네임</label>
      <input id="nickname" name="name" autocomplete="off" placeholder="게임에서 사용할 이름" required maxlength="12" value="${escape(profile.name)}">
      ${joining ? '<label for="room-code">방 코드</label><input id="room-code" name="code" inputmode="numeric" autocomplete="off" placeholder="00000" required maxlength="5" pattern="[0-9]{5}">' : ''}
      <p class="form-error" id="enter-error" role="alert"></p>
      <button class="primary" type="submit">${joining ? '입장하기' : '방 만들기'} ${icon('right')}</button>
    </form>
  </section>`;
}

function avatarPage() {
  return `<section class="panel avatar-page">
    <button class="back" data-page="home" type="button">${icon('arrow')} 홈</button>
    <h1 tabindex="-1">캐릭터 선택</h1>
    <div class="avatar-grid" role="group" aria-label="픽셀 캐릭터 9종">
      ${avatarPresets.map((preset, index) => `<button class="avatar-card" data-preset="${index}" type="button" aria-label="캐릭터 ${index + 1}" aria-pressed="${editing === preset}">
        <span class="avatar-portrait">${pixel(preset.avatar)}</span>
      </button>`).join('')}
    </div>
    <div class="avatar-actions"><button class="primary" data-save type="button">이 캐릭터로 저장 ${icon('right')}</button></div>
  </section>`;
}

function table() {
  const selfIndex = state.players.findIndex(player => player.id === state.you);
  const other = [...state.players.slice(selfIndex + 1), ...state.players.slice(0, selfIndex)];
  const inLobby = state.phase === 'lobby';
  const layout = (inLobby ? [[], [1], [1, 3], [0, 1, 3], [0, 1, 3, 4]] : [[], [2], [1, 3], [1, 2, 3], [0, 1, 3, 4]])[other.length];
  const seats = Array(5).fill(null);
  for (let i = 0; i < other.length; i++) seats[layout[i]] = other[i];
  const now = performance.now();
  // The front seat always belongs to the current viewer.
  const seat = (player, spot) => {
    const bubbles = (player?.bubbles ?? []).filter(bubble => stateReceivedAt + bubble.remainingMs > now);
    return `<div class="seat seat-${spot} ${player?.id === state.turn ? 'active' : ''} ${player && !player.online ? 'offline' : ''}">
    ${player ? `${bubbles.length ? `<div class="seat-speech">
      ${bubbles.map(bubble => `<div class="speech-message" data-bubble-id="${bubble.id}" data-bubble-end="${stateReceivedAt + bubble.remainingMs}" title="${escape(bubble.message)}">
        <span>${escape(bubble.message)}</span>
      </div>`).join('')}
    </div>` : ''}
    ${player.id === state.turn ? `<span class="seat-turn">${player.id === state.you ? '내 차례' : '질문 차례'}</span>` : ''}
    <span class="seat-tag ${player.identity === '?' ? 'secret' : ''}">${escape(player.identity || (player.id === state.host ? '방장' : '착석'))}</span>
    <div class="sprite">${pixel(player.avatar, spot === 'self' ? 'back' : ['right', 'right', 'front', 'left', 'left'][spot])}</div><span class="seat-name">${escape(player.name)}${player.id === state.you ? ' · 나' : ''}</span>` : '<div class="empty-chair" aria-label="빈자리"></div>'}</div>`;
  };
  // There are four guest seats. The center mark is used only in a 1v1 layout.
  return `<div class="table-scene" aria-label="게임 테이블">
    <span class="scene-tag"><i></i> ${state.players.length} / 5 착석</span>
    <span class="scene-star one">✦</span><span class="scene-star two">✦</span>
    <div class="felt"><div class="felt-inner"><span>◆</span><b>YANGGAME</b><small>MYSTERY CLUB</small></div></div>
    ${seats.map((player, spot) => player || (inLobby && spot !== 2) ? seat(player, spot) : '').join('')}
    ${seat(state.players[selfIndex], 'self')}
  </div>`;
}

function room() {
  const playing = state.phase === 'playing';
  const host = state.host === state.you;
  const current = state.players.find(player => player.id === state.turn);
  const isTurn = state.turn === state.you;
  const disabled = connected ? '' : 'disabled';
  const order = current ? [...state.players.slice(state.players.indexOf(current)), ...state.players.slice(0, state.players.indexOf(current))] : state.players;
  return `<section class="room-head">
    <div><div class="eyebrow"><span>◆</span> ${playing ? 'ROUND IN PROGRESS' : state.winner ? 'ROUND COMPLETE' : 'WAITING ROOM'}</div><h1 tabindex="-1">${playing ? '추리 테이블' : state.winner ? '게임 결과' : '대기실'}</h1></div>
    <div class="room-buttons">
      ${state.test ? '<span class="status-chip test-room-tag">테스트방 · NPC 4명</span>' : `<button class="secondary code-button" data-copy type="button" aria-label="방 코드 ${state.code} 복사"><span>방 코드</span><strong>${state.code}</strong>${icon('copy')}</button>`}
      <button class="secondary" data-leave type="button">나가기</button>
    </div>
  </section>
  ${connected ? '' : '<p class="reconnect" role="status">연결을 복구하고 있어요…</p>'}
  <div class="room-grid">
    <aside class="panel order"><h2>${playing ? '질문 순서' : '플레이어'}</h2><ol>${order.map((player, index) => `<li class="${playing && index === 0 ? 'current' : ''}"><span class="order-number">${index + 1}</span><span class="order-name">${escape(player.name)}${player.id === state.you ? ' · 나' : ''}<small>${!player.online ? '연결 복구 중' : playing && index === 0 ? '질문 차례' : player.id === state.host ? '방장' : '참가자'}</small></span></li>`).join('')}</ol>
      <p>${playing ? '현재 차례가 맨 위에 표시돼요.' : state.test ? 'NPC와 혼자 연습할 수 있어요.' : '친구들과 코드를 공유하세요.'}</p>
    </aside>
    <div class="room-main">
      ${table()}
      <section class="panel chat">
        <h2>채팅</h2>
        <ul class="chat-log" aria-label="채팅 기록">${state.log.map(entry => `<li class="${entry.kind}" data-log-id="${entry.id}">
          ${entry.name ? `<b>${escape(entry.name)}</b><span>${escape(entry.message)}</span>` : escape(entry.message)}
        </li>`).join('')}</ul>
        <form id="chat-form" class="inline-form">
          <label class="sr-only" for="chat-input">채팅 메시지</label>
          <input id="chat-input" name="text" maxlength="120" required placeholder="메시지를 입력하세요" ${disabled}>
          <button class="secondary" ${disabled}>보내기</button>
        </form>
      </section>
      ${state.winner ? `<section class="panel room-controls win"><div class="eyebrow">◆ 정답!</div><h2>${escape(state.winner.name)} 님 승리</h2><p>정답 인물 · <b>${escape(state.winner.identity)}</b><br>이제 모두의 이름표를 볼 수 있어요.</p>
        ${host ? `<button class="primary" data-action="reset" type="button" ${disabled}>다음 판 준비하기 ${icon('right')}</button>` : '<p>방장이 다음 판을 준비할 수 있어요.</p>'}
      </section>` : playing ? `<section class="panel room-controls">
        <form id="guess-form" class="inline-form guess"><label for="guess-input">정답 맞히기 <small>언제든 도전할 수 있어요</small></label><input id="guess-input" name="text" maxlength="40" required placeholder="내 인물의 이름을 입력하세요"><button class="primary" ${disabled}>정답 제출</button></form>
        ${isTurn || (host && (!current?.online || current.bot)) ? `<button class="pass" data-action="pass" type="button" ${disabled}>다음 차례로 ${icon('right')}</button>` : ''}
      </section>` : `<section class="panel room-controls">
        <h2>${state.players.length < 2 ? '친구를 기다리고 있어요' : '게임을 시작할 준비가 됐어요'}</h2>
        <p>${state.test ? 'NPC는 이름의 글자 수나 특정 글자가 들어가는지에 답해요.' : host ? '2~5명이 모두 연결되면 게임을 시작할 수 있어요.' : '방장이 시작 버튼을 누르면 이름표가 공개돼요.'}</p>
        ${host ? `<button class="primary" data-action="start" type="button" ${!connected || state.players.length < 2 || state.players.some(player => !player.online) ? 'disabled' : ''}>게임 시작 ${icon('right')}</button>` : ''}
      </section>`}
      ${host && state.phase === 'lobby' && state.customPeople ? `<section class="panel room-controls">
        <div class="control-title"><h2>인물 추가</h2><span class="status-chip">${state.customPeople.length} / ${state.customPeopleLimit}</span></div>
        <p>추가한 이름은 이 방의 기본 인물과 함께 추첨돼요.</p>
        <form id="add-person-form" class="inline-form">
          <label class="sr-only" for="add-person-input">추가할 인물 이름</label>
          <input id="add-person-input" name="text" maxlength="40" required placeholder="추가할 인물 이름" ${disabled}>
          <button class="secondary" ${!connected || state.customPeople.length >= state.customPeopleLimit ? 'disabled' : ''}>추가</button>
        </form>
        ${state.customPeople.length ? `<ul class="custom-people" aria-label="추가한 인물">${state.customPeople.map(name => `<li>${escape(name)}</li>`).join('')}</ul>` : ''}
      </section>` : ''}
    </div>
  </div>`;
}

function appear(element) {
  return element.animate([
    { opacity: 0.35, transform: 'translateY(3px)' },
    { opacity: 1, transform: 'translateY(0)' },
  ], { duration: 100, easing: 'ease-out' });
}

function expireBubbles() {
  clearTimeout(bubbleTimer);
  const now = performance.now();
  let next = Infinity;
  for (const bubble of app.querySelectorAll('[data-bubble-end]')) {
    const deadline = Number(bubble.dataset.bubbleEnd);
    if (deadline <= now) bubble.remove();
    else next = Math.min(next, deadline);
  }
  if (Number.isFinite(next)) bubbleTimer = setTimeout(expireBubbles, Math.ceil(next - now));
}

function render() {
  if (composing) { renderPending = true; return; }
  renderPending = false;
  const active = document.activeElement;
  const inputId = active?.matches('input') ? active.id : null;
  const selection = inputId ? [active.selectionStart, active.selectionEnd] : null;
  const drafts = new Map([...app.querySelectorAll('input')].map(input => [input.id, input.value]));
  const oldLog = app.querySelector('.chat-log');
  const oldLogTop = oldLog?.scrollTop ?? 0;
  const oldLastId = Number(oldLog?.lastElementChild?.dataset.logId ?? 0);
  const logPosition = oldLog && oldLog.scrollHeight - oldLogTop - oldLog.clientHeight > 30 ? oldLogTop : null;
  const screen = page === 'room' ? page + ':' + state.phase : page;
  const screenChanged = renderedScreen !== undefined && screen !== renderedScreen;
  app.innerHTML = page === 'home' ? home() : page === 'avatar' ? avatarPage() : page === 'room' ? room()
    : page === 'connecting' ? '<section class="panel entrance"><h1 tabindex="-1">방에 연결 중…</h1><button class="back" type="button" data-leave>홈으로 돌아가기</button></section>' : entrance();
  for (const [id, value] of drafts) {
    const input = document.getElementById(id);
    if (input) input.value = value;
  }
  const input = inputId && document.getElementById(inputId);
  if (input) { input.focus({ preventScroll: true }); input.setSelectionRange(...selection); }
  if (screenChanged) {
    screenAnimation?.cancel();
    if (!reducedMotion.matches) screenAnimation = appear(app);
  }
  renderedScreen = screen;
  expireBubbles();
  const newLog = app.querySelector('.chat-log');
  if (!newLog) return;
  const newRows = oldLog && !screenChanged && !reducedMotion.matches
    ? [...newLog.children].filter(row => Number(row.dataset.logId) > oldLastId)
    : [];
  for (const row of newRows) appear(row);
  if (newRows.length) {
    for (const bubble of app.querySelectorAll('[data-bubble-id]')) {
      if (Number(bubble.dataset.bubbleId) > oldLastId) appear(bubble);
    }
  }
  if (newRows.length && logPosition === null) {
    newLog.scrollTop = oldLogTop;
    newLog.scrollTo({ top: newLog.scrollHeight, behavior: 'smooth' });
  } else {
    newLog.scrollTop = logPosition ?? newLog.scrollHeight;
  }
}

async function act(type, text) {
  if (busy || !token) return;
  busy = true;
  try {
    const result = await request('action', { type, text });
    if (type === 'guess' && result.correct === false) notice('다른 인물이에요. 다시 추리해 보세요!');
    return result;
  } catch (error) {
    if (error.status === 401) clearSeat(error.message);
    else notice(error.status ? error.message : '서버와 연결할 수 없어요. 잠시 뒤 다시 시도해 주세요.');
  } finally {
    busy = false;
  }
}

app.addEventListener('compositionstart', () => { composing = true; });
app.addEventListener('compositionend', () => {
  composing = false;
  if (renderPending) queueMicrotask(render);
});

app.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  const form = event.target;
  const fields = Object.fromEntries(new FormData(form));
  if (form.id === 'enter-form') {
    busy = true;
    form.querySelector('button').disabled = true;
    document.getElementById('enter-error').textContent = '';
    try {
      const entered = await request(page, { name: fields.name, code: fields.code, avatar: profile.avatar });
      profile.name = fields.name.trim();
      saveProfile();
      enterRoom(entered);
    } catch (error) {
      const errorBox = document.getElementById('enter-error');
      if (errorBox) errorBox.textContent = error.status ? error.message : '서버에 연결할 수 없어요.';
    } finally {
      busy = false;
      form.querySelector('button').disabled = false;
    }
  } else {
    const type = form.id.replace(/-form$/, '');
    const result = await act(type, fields.text);
    if (result) {
      const input = document.getElementById(type + '-input');
      if (input && input.value === fields.text) input.value = '';
    }
  }
});

async function exit() {
  if (busy || !token) return;
  if (!state) { clearSeat(); return; }
  if (!window.confirm('테이블에서 나갈까요?')) return;
  const result = await act('leave');
  if (result) clearSeat();
}

app.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button || button.disabled || busy) return;
  const data = button.dataset;
  if (data.page) go(data.page);
  else if ('testRoom' in data) {
    busy = true;
    button.disabled = true;
    try {
      const entered = await request('create-test', { name: profile.name || '테스터', avatar: profile.avatar });
      enterRoom(entered);
    } catch (error) {
      notice(error.status ? error.message : '서버에 연결할 수 없어요.');
    } finally {
      busy = false;
      button.disabled = false;
    }
  } else if ('preset' in data) {
    editing = avatarPresets[Number(data.preset)];
    for (const card of app.querySelectorAll('[data-preset]')) card.setAttribute('aria-pressed', String(card === button));
  } else if ('save' in data) {
    profile.avatar = editing.avatar;
    saveProfile();
    go('home');
    notice('캐릭터를 저장했어요.');
  } else if ('copy' in data) {
    try {
      await navigator.clipboard.writeText(state.code);
      notice('방 코드를 복사했어요.');
    } catch {
      window.prompt('방 코드를 복사해 주세요.', state.code);
    }
  } else if ('leave' in data) await exit();
  else if (data.action) await act(data.action);
});

document.getElementById('home-brand').addEventListener('click', () => {
  if (token) exit();
  else if (!busy) go('home');
});

render();
if (token) connect();
