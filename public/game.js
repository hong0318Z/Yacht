// ===== Game Constants =====
const CATEGORIES = [
  { id: 'ones',          name: 'Aces (1)',       desc: '1의 합계' },
  { id: 'twos',          name: 'Twos (2)',        desc: '2의 합계' },
  { id: 'threes',        name: 'Threes (3)',      desc: '3의 합계' },
  { id: 'fours',         name: 'Fours (4)',       desc: '4의 합계' },
  { id: 'fives',         name: 'Fives (5)',       desc: '5의 합계' },
  { id: 'sixes',         name: 'Sixes (6)',       desc: '6의 합계' },
  { id: 'full_house',    name: 'Full House',      desc: '3+2 → 합계' },
  { id: 'four_of_a_kind',name: 'Four of a Kind', desc: '4개 같은 수 × 4' },
  { id: 'little_straight',name: 'Little Straight',desc: '1-2-3-4-5 → 30점' },
  { id: 'big_straight',  name: 'Big Straight',   desc: '2-3-4-5-6 → 30점' },
  { id: 'choice',        name: 'Choice',         desc: '5개 주사위 합계' },
  { id: 'yacht',         name: 'YACHT! 🎉',      desc: '5개 모두 같은 수 → 50점' },
];

const DIE_FACES = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

// ===== Game State =====
let state = {
  round: 1,
  playerTurn: true,
  rollsLeft: 3,
  dice: [1, 1, 1, 1, 1],
  held: [false, false, false, false, false],
  hasRolled: false,
  playerScores: {},
  npcScores: {},
  gameOver: false,
};

// ===== DOM References =====
const $ = (id) => document.getElementById(id);
const startScreen = $('start-screen');
const gameScreen = $('game-screen');
const gameoverScreen = $('gameover-screen');

// ===== Scoring Logic =====
function calculateScore(dice, category) {
  const counts = {};
  dice.forEach((d) => (counts[d] = (counts[d] || 0) + 1));
  const sum = dice.reduce((a, b) => a + b, 0);
  const values = Object.keys(counts).map(Number);
  const maxCount = Math.max(...Object.values(counts));

  switch (category) {
    case 'ones':   return (counts[1] || 0) * 1;
    case 'twos':   return (counts[2] || 0) * 2;
    case 'threes': return (counts[3] || 0) * 3;
    case 'fours':  return (counts[4] || 0) * 4;
    case 'fives':  return (counts[5] || 0) * 5;
    case 'sixes':  return (counts[6] || 0) * 6;
    case 'full_house': {
      const hasPair   = values.some((v) => counts[v] === 2);
      const hasTriple = values.some((v) => counts[v] === 3);
      return hasPair && hasTriple ? sum : 0;
    }
    case 'four_of_a_kind': {
      const q = values.find((v) => counts[v] >= 4);
      return q ? q * 4 : 0;
    }
    case 'little_straight': {
      const s = [...new Set(dice)].sort((a, b) => a - b);
      return JSON.stringify(s) === JSON.stringify([1,2,3,4,5]) ? 30 : 0;
    }
    case 'big_straight': {
      const s = [...new Set(dice)].sort((a, b) => a - b);
      return JSON.stringify(s) === JSON.stringify([2,3,4,5,6]) ? 30 : 0;
    }
    case 'choice': return sum;
    case 'yacht':  return maxCount === 5 ? 50 : 0;
    default:       return 0;
  }
}

function totalScore(scores) {
  return Object.values(scores).reduce((a, b) => a + b, 0);
}

function availableCategories(scores) {
  return CATEGORIES.filter((c) => scores[c.id] === undefined).map((c) => c.id);
}

// ===== API Calls =====
async function getNpcComment(situation, extra = {}) {
  try {
    $('npc-speech').innerHTML = '<span class="thinking">영식이 아저씨 생각중</span>';
    const res = await fetch('/api/npc-comment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ situation, ...extra }),
    });
    const data = await res.json();
    setNpcSpeech(data.comment);
  } catch {
    setNpcSpeech('허허... 그렇군 그래.');
  }
}

async function doNpcTurn() {
  const avail = availableCategories(state.npcScores);
  try {
    const res = await fetch('/api/npc-turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ availableCategories: avail, scores: state.npcScores }),
    });
    return await res.json();
  } catch {
    // fallback: random
    const dice = Array.from({ length: 5 }, () => Math.floor(Math.random() * 6) + 1);
    const cat  = avail[0];
    const score = calculateScore(dice, cat);
    return { dice, category: cat, score };
  }
}

// ===== UI Helpers =====
function setNpcSpeech(text) {
  $('npc-speech').textContent = text;
}

function showDice(dice, held, isNpc = false) {
  dice.forEach((val, i) => {
    const el = $(`die-${i}`);
    el.textContent = DIE_FACES[val];
    el.className = 'die' + (held[i] ? ' held' : '') + (isNpc ? ' npc-die' : '');
  });
}

function rollAnimation(indices, cb) {
  const frames = 8;
  let f = 0;
  const timer = setInterval(() => {
    indices.forEach((i) => {
      const el = $(`die-${i}`);
      el.textContent = DIE_FACES[Math.floor(Math.random() * 6) + 1];
      el.classList.add('rolling');
    });
    f++;
    if (f >= frames) {
      clearInterval(timer);
      indices.forEach((i) => $(`die-${i}`).classList.remove('rolling'));
      cb();
    }
  }, 60);
}

function updateRollButton() {
  const btn = $('roll-btn');
  if (!state.playerTurn || state.gameOver) {
    btn.disabled = true;
    return;
  }
  btn.disabled = state.rollsLeft === 0;
  btn.textContent = `🎲 굴리기 (${state.rollsLeft}번 남음)`;

  // pips
  document.querySelectorAll('.roll-pip').forEach((pip, i) => {
    pip.classList.toggle('active', i < state.rollsLeft);
  });
}

function updateTurnDisplay() {
  const badge = $('turn-display');
  if (state.playerTurn) {
    badge.textContent = '내 턴';
    badge.className = 'turn-badge';
  } else {
    badge.textContent = '아저씨 턴';
    badge.className = 'turn-badge npc-turn';
  }
  $('round-display').textContent = `${state.round} / 12 라운드`;
}

function buildScoreTable() {
  const tbody = $('score-tbody');
  tbody.innerHTML = '';
  CATEGORIES.forEach((cat) => {
    const pVal = state.playerScores[cat.id];
    const nVal = state.npcScores[cat.id];

    const pClass = pVal !== undefined
      ? (pVal === 0 ? 'score-cell zero' : 'score-cell scored')
      : 'score-cell available';
    const nClass = nVal !== undefined
      ? (nVal === 0 ? 'score-cell zero' : 'score-cell scored')
      : 'score-cell';

    const pText = pVal !== undefined ? pVal : (state.playerTurn && state.hasRolled ? '?' : '-');
    const nText = nVal !== undefined ? nVal : '-';

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${cat.name}</td>
      <td style="color:var(--text-dim);font-size:0.8rem">${cat.desc}</td>
      <td class="${pClass}">${pText}</td>
      <td class="${nClass}">${nText}</td>
    `;
    tbody.appendChild(tr);
  });

  $('player-total').textContent = totalScore(state.playerScores);
  $('npc-total').textContent    = totalScore(state.npcScores);
}

function showScoreSelection() {
  const container = $('available-categories');
  container.innerHTML = '';
  const avail = availableCategories(state.playerScores);

  avail.forEach((catId) => {
    const cat   = CATEGORIES.find((c) => c.id === catId);
    const score = calculateScore(state.dice, catId);
    const btn   = document.createElement('button');
    btn.className = 'btn btn-cat';
    btn.innerHTML = `${cat.name} <b>${score}점</b>`;
    btn.onclick   = () => playerSelectCategory(catId);
    container.appendChild(btn);
  });

  $('score-selection').classList.remove('hidden');
}

function hideScoreSelection() {
  $('score-selection').classList.add('hidden');
}

// ===== Player Actions =====
function playerRoll() {
  if (state.rollsLeft === 0 || !state.playerTurn) return;

  const toRoll = state.held.map((h, i) => (!h ? i : -1)).filter((i) => i >= 0);

  rollAnimation(toRoll, () => {
    toRoll.forEach((i) => {
      state.dice[i] = Math.floor(Math.random() * 6) + 1;
    });
    state.rollsLeft--;
    state.hasRolled = true;

    showDice(state.dice, state.held);
    updateRollButton();
    buildScoreTable();

    if (state.rollsLeft === 0) {
      $('dice-hint').textContent = '카테고리를 선택하세요!';
      $('dice-hint').style.color = 'var(--accent2)';
    }

    showScoreSelection();
  });
}

function playerSelectCategory(catId) {
  const score = calculateScore(state.dice, catId);
  state.playerScores[catId] = score;

  hideScoreSelection();
  buildScoreTable();

  // NPC reaction
  const isYacht = catId === 'yacht' && score === 50;
  const situation = isYacht ? 'player_yacht' : 'player_scored';
  getNpcComment(situation, { category: CATEGORIES.find(c=>c.id===catId).name, playerScore: score });

  setTimeout(() => startNpcTurn(), 1800);
}

// ===== Die Toggle =====
function toggleHold(index) {
  if (!state.playerTurn || !state.hasRolled || state.rollsLeft === 3) return;
  state.held[index] = !state.held[index];
  showDice(state.dice, state.held);
}

// ===== NPC Turn =====
async function startNpcTurn() {
  state.playerTurn = false;
  updateTurnDisplay();
  $('roll-btn').disabled = true;
  $('dice-hint').textContent = '아저씨가 굴리는 중...';
  $('dice-hint').style.color = 'var(--text-dim)';

  // Show NPC thinking
  await getNpcComment('npc_turn_start');
  await sleep(1200);

  const result = await doNpcTurn();

  // Animate NPC dice
  rollAnimation([0, 1, 2, 3, 4], async () => {
    state.dice = result.dice;
    showDice(result.dice, [false, false, false, false, false], true);

    state.npcScores[result.category] = result.score;
    buildScoreTable();

    const catName = CATEGORIES.find(c => c.id === result.category)?.name || result.category;
    const isYacht = result.category === 'yacht' && result.score === 50;
    const isGoodRoll = result.score >= 20;

    const situation = isYacht ? 'npc_yacht'
      : isGoodRoll ? 'npc_scored'
      : 'npc_bad_roll';

    await getNpcComment(situation, {
      npcDice: result.dice.join(', '),
      npcScore: result.score,
      npcCategory: catName,
    });

    await sleep(1500);
    nextRound();
  });
}

// ===== Round Management =====
function nextRound() {
  const allFilled =
    availableCategories(state.playerScores).length === 0 &&
    availableCategories(state.npcScores).length === 0;

  if (allFilled) {
    endGame();
    return;
  }

  state.round++;
  state.playerTurn = true;
  state.rollsLeft  = 3;
  state.hasRolled  = false;
  state.held       = [false, false, false, false, false];
  state.dice       = [1, 1, 1, 1, 1];

  showDice(state.dice, state.held);
  updateTurnDisplay();
  updateRollButton();
  buildScoreTable();
  hideScoreSelection();

  $('dice-hint').textContent = '주사위를 굴려보세요!';
  $('dice-hint').style.color = 'var(--text-dim)';

  // Comment on score gap
  const pTotal = totalScore(state.playerScores);
  const nTotal = totalScore(state.npcScores);
  if (pTotal > nTotal + 10) {
    getNpcComment('player_winning');
  } else if (nTotal > pTotal + 10) {
    getNpcComment('npc_winning');
  }
}

function endGame() {
  state.gameOver = true;
  const pTotal = totalScore(state.playerScores);
  const nTotal = totalScore(state.npcScores);

  $('final-player-score').textContent = `${pTotal}점`;
  $('final-npc-score').textContent    = `${nTotal}점`;

  let resultText, situation;
  if (pTotal > nTotal) {
    resultText = '🎉 내가 이겼다!';
    situation  = 'game_end_player_win';
    $('gameover-result').style.color = 'var(--accent2)';
  } else if (nTotal > pTotal) {
    resultText = '😅 아저씨한테 졌다...';
    situation  = 'game_end_npc_win';
    $('gameover-result').style.color = 'var(--accent)';
  } else {
    resultText = '🤝 무승부!';
    situation  = 'game_end_tie';
    $('gameover-result').style.color = 'var(--text)';
  }

  $('gameover-result').textContent = resultText;

  // Hide game, show gameover
  gameScreen.classList.remove('active');
  gameoverScreen.classList.add('active');

  // Get final NPC comment
  fetch('/api/npc-comment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ situation, npcScore: nTotal, playerScore: pTotal }),
  })
    .then((r) => r.json())
    .then((d) => {
      $('gameover-speech').textContent = d.comment;
      $('gameover-speech').classList.remove('hidden');
    })
    .catch(() => {
      $('gameover-speech').textContent =
        situation === 'game_end_npc_win'
          ? '하하~ 역시 아저씨지! 한 판 더 할래?'
          : '에이~ 오늘은 내가 좀... 한 판 더!';
    });
}

// ===== Game Init =====
function initGame() {
  state = {
    round: 1,
    playerTurn: true,
    rollsLeft: 3,
    dice: [1, 1, 1, 1, 1],
    held: [false, false, false, false, false],
    hasRolled: false,
    playerScores: {},
    npcScores: {},
    gameOver: false,
  };

  showDice(state.dice, state.held);
  updateTurnDisplay();
  updateRollButton();
  buildScoreTable();
  hideScoreSelection();

  $('dice-hint').textContent = '주사위를 굴려보세요!';
  $('dice-hint').style.color = 'var(--text-dim)';

  getNpcComment('game_start');
}

// ===== Utility =====
function sleep(ms) {
  return new Promise((res) => setTimeout(res, ms));
}

// ===== Event Listeners =====
$('start-btn').addEventListener('click', () => {
  startScreen.classList.remove('active');
  gameScreen.classList.add('active');
  initGame();
});

$('restart-btn').addEventListener('click', () => {
  gameoverScreen.classList.remove('active');
  gameScreen.classList.add('active');
  initGame();
});

$('roll-btn').addEventListener('click', playerRoll);

// Die click handlers
for (let i = 0; i < 5; i++) {
  $(`die-${i}`).addEventListener('click', () => toggleHold(i));
}

// Fetch intro speech on load
window.addEventListener('load', () => {
  fetch('/api/npc-comment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ situation: 'game_start' }),
  })
    .then((r) => r.json())
    .then((d) => ($('intro-speech').textContent = d.comment))
    .catch(() => {});
});
