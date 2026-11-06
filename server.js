'use strict';

const http = require('node:http');
const { readFile } = require('node:fs/promises');
const { randomInt, randomUUID } = require('node:crypto');
const { networkInterfaces } = require('node:os');
const { join } = require('node:path');

const MAX_PLAYERS = 5;
const MAX_CUSTOM_PEOPLE = 30;
const RECONNECT_MS = 90_000;
const BUBBLE_MS = 5000;
const botSeats = [
  { gender: 0, hair: 1, question: '제 이름은 두 글자인가요?' },
  { gender: 1, hair: 1, question: '제 이름은 세 글자인가요?' },
  { gender: 1, hair: 0, question: '제 이름은 네 글자인가요?' },
  { gender: 0, hair: 5, question: '제 이름은 다섯 글자인가요?' },
];
const koreanCounts = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
const rooms = new Map();
const sessions = new Map();
const people = [
  '유재석', '양세찬', '강호동', '박명수', '신동엽', '김종국', '이광수', '송지효',
  '아이유|이지은|IU', '싸이|박재상|PSY', '태연|김태연', '제니|김제니|Jennie',
  '지드래곤|권지용|GD|G-Dragon', '정국|전정국', '임영웅', '이효리',
  '마동석|돈 리|Don Lee', '송강호', '공유|공지철', '이정재', '전지현', '박보검',
  '손흥민', '박지성', '김연아', '김연경', '박찬호', '이강인', '페이커|이상혁|Faker',
  '리오넬 메시|메시|Lionel Messi', '크리스티아누 호날두|호날두|Cristiano Ronaldo',
  '세종대왕|세종|이도', '이순신|충무공', '장영실', '유관순', '안중근', '신사임당',
  '알베르트 아인슈타인|아인슈타인|Albert Einstein', '찰리 채플린|채플린|Charlie Chaplin',
  '마이클 잭슨|Michael Jackson', '테일러 스위프트|Taylor Swift', '스티브 잡스|Steve Jobs',
  '일론 머스크|엘론 머스크|Elon Musk', '이재용|Lee Jae-yong|Jay Y. Lee',
].map(entry => entry.split('|'));

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function normalize(value) {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function validateAvatar(avatar) {
  const result = {};
  for (const [key, count] of Object.entries({ gender: 2, hair: 6, face: 6, outfit: 6, skin: 6, color: 6 })) {
    const value = avatar?.[key];
    if (!Number.isInteger(value) || value < 0 || value >= count) fail(400, '캐릭터를 다시 골라 주세요.');
    result[key] = value;
  }
  return result;
}

function view(room, viewer) {
  const now = Date.now();
  return {
    code: room.code, phase: room.phase, host: room.host, you: viewer.id,
    turn: room.turn, winner: room.winner, log: room.log,
    test: room.test,
    ...(room.phase === 'lobby' && viewer.id === room.host && {
      customPeople: room.customPeople.map(([name]) => name),
      customPeopleLimit: MAX_CUSTOM_PEOPLE,
    }),
    players: room.players.map(player => ({
      id: player.id, name: player.name, avatar: player.avatar, online: Boolean(player.bot || player.stream), bot: Boolean(player.bot),
      identity: room.phase === 'playing' && player === viewer ? '?' : player.identity?.[0] ?? null,
      bubbles: (player.bubbles ?? []).filter(bubble => bubble.expiresAt > now)
        .map(({ id, message, expiresAt }) => ({ id, message, remainingMs: expiresAt - now })),
    })),
  };
}

function push(room) {
  for (const player of room.players) {
    player.stream?.write('data: ' + JSON.stringify(view(room, player)) + '\n\n');
  }
}

function closeStream(stream, message) {
  stream?.end('event: closed\ndata: ' + JSON.stringify(message) + '\n\n');
}

function log(room, kind, name, message) {
  const id = (room.log.at(-1)?.id ?? 0) + 1;
  room.log.push({ id, kind, name, message });
  if (room.log.length > 60) room.log.shift();
  return id;
}

function speak(room, player, message) {
  const id = log(room, 'chat', player.name, message);
  player.bubbles = [...(player.bubbles ?? []).slice(-1), { id, message, expiresAt: Date.now() + BUBBLE_MS }];
}

function replyAsBots(room, asker, text) {
  if (!room.test || room.phase !== 'playing') return;
  const name = normalize(asker.identity[0]);
  const length = text.match(/이름[은이]\s*(\d{1,2}|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*글자\s*(?:인가요|인가|야|예요|이에요|[?？]|$)/u);
  const letter = text.match(/이름에\s*['"“‘]?([가-힣a-z0-9])['"”’]?\s*(?:[이가]|라는 글자가)?\s*(?:들어가|있)/iu);
  if (!length && !letter) return;
  const matches = length ? [...name].length === (koreanCounts[length[1]] ?? Number(length[1]))
    : name.includes(normalize(letter[1]));
  for (const bot of room.players) {
    if (!bot.bot || bot === asker) continue;
    speak(room, bot, matches ? '네' : '아니요');
  }
}

function advance(room, index) {
  const next = room.players[(index + 1) % room.players.length];
  room.turn = next.id;
  if (next.bot) {
    speak(room, next, next.botQuestion);
    replyAsBots(room, next, next.botQuestion);
  }
}

function reset(room) {
  Object.assign(room, { phase: 'lobby', turn: null, winner: null });
  for (const player of room.players) player.identity = null;
}

function leave(room, player) {
  const index = room.players.indexOf(player);
  if (index < 0) return;
  room.players.splice(index, 1);
  clearTimeout(player.expiry);
  sessions.delete(player.token);
  closeStream(player.stream, '방 연결이 종료되었어요.');
  player.stream = null;
  if (room.test || room.players.length === 0) {
    rooms.delete(room.code);
    return;
  }
  if (room.host === player.id) room.host = room.players[0].id;
  if (room.phase === 'playing' && room.players.length < 2) {
    reset(room);
    log(room, 'system', '', '플레이어가 부족해 대기실로 돌아왔어요.');
  } else if (room.phase === 'playing' && room.turn === player.id) {
    advance(room, index - 1);
  }
  log(room, 'system', '', player.name + ' 님이 방을 나갔어요.');
  push(room);
}

function scheduleExpiry(room, player) {
  clearTimeout(player.expiry);
  player.expiry = setTimeout(() => leave(room, player), RECONNECT_MS).unref();
}

function authenticate(token) {
  const session = sessions.get(token);
  if (!session) fail(401, '방 연결이 종료되었어요. 다시 입장해 주세요.');
  return session;
}

function enter(body, mode) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 12 || /[\p{C}]/u.test(name)) fail(400, '닉네임은 1~12글자로 입력해 주세요.');
  const avatar = validateAvatar(body.avatar);
  let room;
  if (mode !== 'join') {
    let code;
    do {
      code = String(randomInt(10000, 100000));
    } while (rooms.has(code));
    room = { code, players: [], host: null, customPeople: [], log: [], test: mode === 'create-test' };
    reset(room);
    rooms.set(code, room);
  } else {
    if (typeof body.code !== 'string' || !/^\d{5}$/.test(body.code)) fail(400, '숫자 5자리 방 코드를 입력해 주세요.');
    room = rooms.get(body.code);
    if (!room) fail(404, '이 코드에 해당하는 방이 없어요.');
    if (room.test) fail(409, '테스트방은 혼자서 이용할 수 있어요.');
    if (room.phase !== 'lobby') fail(409, '이미 게임이 시작된 방이에요.');
    if (room.players.length >= MAX_PLAYERS) fail(409, '방이 가득 찼어요. 최대 5명까지 입장할 수 있어요.');
    if (room.players.some(player => player.name === name)) fail(409, '같은 닉네임이 있어요. 다른 이름을 입력해 주세요.');
  }
  const player = { id: randomUUID(), token: randomUUID(), name, avatar, identity: null, stream: null };
  room.players.push(player);
  room.host ??= player.id;
  if (room.test) {
    for (const [index, { gender, hair, question }] of botSeats.entries()) {
      const botName = 'NPC ' + (index + 1);
      room.players.push({
        id: randomUUID(), name: name === botName ? '연습 ' + botName : botName,
        avatar: { gender, hair, face: 0, outfit: 0, skin: 0, color: 0 },
        identity: null, bot: true, botQuestion: question,
      });
    }
  }
  sessions.set(player.token, { room, player });
  scheduleExpiry(room, player);
  log(room, 'system', '', name + ' 님이 입장했어요.');
  push(room);
  return { token: player.token, state: view(room, player) };
}

function action(room, player, body) {
  const { type } = body;
  if (type === 'leave') {
    leave(room, player);
    return {};
  }
  if (type === 'chat') {
    const message = typeof body.text === 'string' ? body.text.trim() : '';
    if (!message || message.length > 120) fail(400, '메시지를 1~120글자로 입력해 주세요.');
    speak(room, player, message);
    replyAsBots(room, player, message);
  } else if (type === 'add-person') {
    if (room.host !== player.id) fail(403, '방장만 인물을 추가할 수 있어요.');
    if (room.phase !== 'lobby') fail(409, '대기실에서만 인물을 추가할 수 있어요.');
    const name = typeof body.text === 'string' ? body.text.trim() : '';
    const key = normalize(name);
    if (!key || name.length > 40 || /[\p{C}]/u.test(name)) fail(400, '인물 이름을 1~40글자로 입력해 주세요.');
    if (room.customPeople.length >= MAX_CUSTOM_PEOPLE) fail(409, '인물은 방마다 최대 30명까지 추가할 수 있어요.');
    if ([...people, ...room.customPeople].some(aliases => aliases.some(alias => normalize(alias) === key))) {
      fail(409, '이미 후보에 있는 이름이에요.');
    }
    room.customPeople.push([name]);
  } else if (type === 'start' || type === 'reset') {
    if (room.host !== player.id) fail(403, '방장만 할 수 있어요.');
    if (type === 'reset') {
      if (room.phase !== 'finished') fail(409, '이번 게임이 끝나면 다시 시작할 수 있어요.');
      reset(room);
    } else {
      if (room.phase !== 'lobby') fail(409, '이미 게임이 시작됐어요.');
      if (room.players.length < 2) fail(409, '2명 이상 모이면 시작할 수 있어요.');
      if (room.players.some(member => !member.bot && !member.stream)) fail(409, '연결 중인 플레이어를 기다려 주세요.');
      const deck = [
        ...people.map(identity => ({ identity, weight: 1 })),
        ...room.customPeople.map(identity => ({ identity, weight: 3 })),
      ];
      for (const member of room.players) {
        let ticket = randomInt(deck.reduce((total, entry) => total + entry.weight, 0));
        const index = deck.findIndex(entry => {
          ticket -= entry.weight;
          return ticket < 0;
        });
        member.identity = deck.splice(index, 1)[0].identity;
      }
      room.phase = 'playing';
      room.turn = room.players[0].id;
      log(room, 'system', '', '게임 시작! 다른 사람의 이름표를 확인해 보세요.');
    }
  } else {
    if (room.phase !== 'playing') fail(409, '게임이 진행 중일 때 사용할 수 있어요.');
    const isTurn = room.turn === player.id;
    switch (type) {
      case 'pass': {
        const current = room.players.find(member => member.id === room.turn);
        if (!isTurn && (room.host !== player.id || current.stream)) fail(409, '현재 질문 차례가 아니에요.');
        log(room, 'system', '', current.name + ' 님의 차례가 끝났어요.');
        advance(room, room.players.indexOf(current));
        break;
      }
      case 'guess': {
        const guess = typeof body.text === 'string' ? body.text.trim() : '';
        if (guess.length > 40 || !normalize(guess)) fail(400, '인물 이름을 1~40글자로 입력해 주세요.');
        if (!player.identity.some(alias => normalize(alias) === normalize(guess))) return { correct: false };
        room.phase = 'finished';
        room.turn = null;
        room.winner = { id: player.id, name: player.name, identity: player.identity[0] };
        log(room, 'system', '', player.name + ' 님이 정답을 맞혔어요!');
        push(room);
        return { correct: true };
      }
      default:
        fail(400, '알 수 없는 요청이에요.');
    }
  }
  push(room);
  return {};
}

async function readBody(req) {
  let body = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 4096) fail(413, '요청이 너무 길어요.');
  }
  let value;
  try { value = JSON.parse(body); } catch { fail(400, '요청을 읽을 수 없어요.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, '요청을 읽을 수 없어요.');
  return value;
}

const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/pixel.js': ['pixel.js', 'text/javascript; charset=utf-8'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
};

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; object-src 'none'; frame-ancestors 'self'");
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && Object.hasOwn(files, url.pathname)) {
      const [filename, contentType] = files[url.pathname];
      const contents = await readFile(join(__dirname, 'public', filename));
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(contents);
    } else if (req.method === 'GET' && url.pathname === '/api/events') {
      const { room, player } = authenticate(url.searchParams.get('token'));
      clearTimeout(player.expiry);
      const previous = player.stream;
      player.stream = res;
      closeStream(previous, '다른 탭에서 이 자리에 다시 연결했어요.');
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' });
      res.write('retry: 1500\n\n');
      res.on('close', () => {
        if (player.stream !== res) return;
        player.stream = null;
        scheduleExpiry(room, player);
        push(room);
      });
      push(room);
    } else if (req.method === 'POST' && ['/api/create', '/api/create-test', '/api/join', '/api/action'].includes(url.pathname)) {
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') fail(415, 'JSON 요청이 필요해요.');
      const body = await readBody(req);
      if (url.pathname === '/api/action') {
        const { room, player } = authenticate(req.headers.authorization?.replace(/^Bearer /, ''));
        json(res, 200, action(room, player, body));
      } else {
        json(res, 200, enter(body, url.pathname.slice('/api/'.length)));
      }
    } else {
      fail(404, '페이지를 찾을 수 없어요.');
    }
  } catch (error) {
    if (!error.status) console.error(error);
    if (!res.headersSent && !res.destroyed) json(res, error.status ?? 500, { error: error.status ? error.message : '서버 오류가 발생했어요.' });
    else res.end();
  }
});

setInterval(() => {
  for (const { player } of sessions.values()) player.stream?.write(': heartbeat\n\n');
}, 15_000).unref();

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? '이미 사용 중인 포트입니다. PORT 값을 바꿔서 실행해 주세요.' : error.message);
  process.exitCode = 1;
});
server.listen(port, host, () => {
  const actualPort = server.address().port;
  console.log('YangGame  http://localhost:' + actualPort);
  if (host === '0.0.0.0') {
    for (const addresses of Object.values(networkInterfaces())) {
      for (const address of addresses) {
        if (!address.internal && address.family === 'IPv4') console.log('같은 네트워크  http://' + address.address + ':' + actualPort);
      }
    }
  }
});
