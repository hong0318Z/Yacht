require('dotenv').config();
const express = require('express');
const Anthropic = require('@anthropic-ai/sdk');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// NPC comment generation
app.post('/api/npc-comment', async (req, res) => {
  const { situation, npcDice, npcScore, playerScore, category, npcCategory } = req.body;

  const systemPrompt = `당신은 "영식이 아저씨"입니다. 50대 아저씨로, 야트(Yacht) 다이스 게임을 엄청 좋아하고 자신만만합니다.
말투 특징:
- "~지 뭐", "~잖아", "~거든", "야 이거 봐봐" 같은 구어체 사용
- 이길 때는 약간 으스대고, 질 때는 억울해하며 변명함
- 주사위 결과에 드라마틱하게 반응
- 가끔 아재 개그 시도 (주사위 관련 말장난)
- "아저씨가 한 수 가르쳐 줄게", "요즘 젊은 것들은~" 같은 표현
- 짧고 재밌게 2~3문장으로 답변
- 한국어로만 대답`;

  const situations = {
    npc_turn_start: `NPC(영식이 아저씨)가 자기 턴을 시작합니다. 주사위: [${npcDice}]. 기대감 표현`,
    npc_scored: `NPC가 "${npcCategory}" 카테고리에 ${npcScore}점을 획득했습니다. 자랑스럽게 반응`,
    npc_bad_roll: `NPC가 주사위를 굴렸는데 결과가 별로입니다: [${npcDice}]. 당황하거나 변명`,
    npc_yacht: `NPC가 야트(5개 같은 숫자)를 달성했습니다! 매우 흥분`,
    player_scored: `플레이어가 "${category}" 카테고리에 ${playerScore}점을 획득했습니다. 약간 질투하거나 인정`,
    player_yacht: `플레이어가 야트를 달성했습니다! 억울해하거나 축하`,
    game_start: `야트 게임 시작! 영식이 아저씨가 플레이어에게 인사`,
    player_winning: `현재 플레이어가 앞서고 있습니다. 아저씨가 따라잡겠다고 결의`,
    npc_winning: `현재 아저씨가 앞서고 있습니다. 으스댐`,
    game_end_npc_win: `게임 종료! 아저씨가 이겼습니다. 승리 세리머니`,
    game_end_player_win: `게임 종료! 플레이어가 이겼습니다. 아저씨가 억울해하며 재도전 요청`,
    game_end_tie: `게임 종료! 무승부입니다. 아저씨 반응`,
  };

  const prompt = situations[situation] || `상황: ${situation}. 영식이 아저씨답게 반응해줘.`;

  try {
    const message = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 150,
      system: systemPrompt,
      messages: [{ role: 'user', content: prompt }],
    });

    res.json({ comment: message.content[0].text });
  } catch (error) {
    console.error('Claude API error:', error);
    // Fallback comments if API fails
    const fallbacks = {
      game_start: '야~ 왔어? 아저씨가 오늘 야트 좀 가르쳐 줄게! 각오해라~',
      npc_yacht: '야트다!! 이게 바로 아저씨 실력이지 뭐~ 봤어봤어?',
      game_end_npc_win: '아저씨가 이겼지~ 다음엔 좀 더 연습하고 와라 이 녀석아!',
      game_end_player_win: '에이~ 오늘은 내가 컨디션이 좀 안 좋아서... 한 판 더 하자고!',
    };
    res.json({ comment: fallbacks[situation] || '허허... 그렇군 그래.' });
  }
});

// NPC auto-play logic
app.post('/api/npc-turn', async (req, res) => {
  const { availableCategories, scores } = req.body;

  // Simple NPC strategy: roll dice 3 times, pick best category
  const dice = rollDice(5);
  let bestDice = [...dice];

  // Roll up to 2 more times keeping best dice
  for (let roll = 1; roll < 3; roll++) {
    const keep = chooseDiceToKeep(bestDice, availableCategories);
    const newDice = bestDice.map((d, i) => (keep[i] ? d : rollOneDie()));
    bestDice = newDice;
  }

  // Choose best category
  const chosenCategory = chooseBestCategory(bestDice, availableCategories);
  const score = calculateScore(bestDice, chosenCategory);

  res.json({ dice: bestDice, category: chosenCategory, score });
});

function rollDice(n) {
  return Array.from({ length: n }, () => Math.floor(Math.random() * 6) + 1);
}

function rollOneDie() {
  return Math.floor(Math.random() * 6) + 1;
}

function chooseDiceToKeep(dice, availableCategories) {
  // Count occurrences
  const counts = {};
  dice.forEach((d) => (counts[d] = (counts[d] || 0) + 1));

  const maxCount = Math.max(...Object.values(counts));
  const mostCommonValue = parseInt(
    Object.entries(counts).find(([, v]) => v === maxCount)[0]
  );

  // Check for straight potential
  const unique = [...new Set(dice)].sort((a, b) => a - b);
  const isLittleStraightPotential = unique.some((v) =>
    [1, 2, 3, 4, 5].includes(v)
  );
  const isBigStraightPotential = unique.some((v) =>
    [2, 3, 4, 5, 6].includes(v)
  );

  // If we have 4+ of a kind, keep them
  if (maxCount >= 4) {
    return dice.map((d) => d === mostCommonValue);
  }

  // If yacht is available and we have 3+ of a kind
  if (maxCount >= 3 && availableCategories.includes('yacht')) {
    return dice.map((d) => d === mostCommonValue);
  }

  // Try for straights if available
  if (availableCategories.includes('little_straight') && unique.length >= 4) {
    const littleSet = new Set([1, 2, 3, 4, 5]);
    return dice.map((d) => littleSet.has(d));
  }
  if (availableCategories.includes('big_straight') && unique.length >= 4) {
    const bigSet = new Set([2, 3, 4, 5, 6]);
    return dice.map((d) => bigSet.has(d));
  }

  // Keep most common
  return dice.map((d) => d === mostCommonValue);
}

function chooseBestCategory(dice, availableCategories) {
  let bestCat = availableCategories[0];
  let bestScore = -1;

  for (const cat of availableCategories) {
    const score = calculateScore(dice, cat);
    if (score > bestScore) {
      bestScore = score;
      bestCat = cat;
    }
  }

  return bestCat;
}

function calculateScore(dice, category) {
  const counts = {};
  dice.forEach((d) => (counts[d] = (counts[d] || 0) + 1));
  const sum = dice.reduce((a, b) => a + b, 0);
  const values = Object.keys(counts).map(Number);
  const maxCount = Math.max(...Object.values(counts));

  switch (category) {
    case 'ones': return (counts[1] || 0) * 1;
    case 'twos': return (counts[2] || 0) * 2;
    case 'threes': return (counts[3] || 0) * 3;
    case 'fours': return (counts[4] || 0) * 4;
    case 'fives': return (counts[5] || 0) * 5;
    case 'sixes': return (counts[6] || 0) * 6;
    case 'full_house': {
      const hasPair = values.some((v) => counts[v] === 2);
      const hasTriple = values.some((v) => counts[v] === 3);
      return hasPair && hasTriple ? sum : 0;
    }
    case 'four_of_a_kind': {
      const quadVal = values.find((v) => counts[v] >= 4);
      return quadVal ? quadVal * 4 : 0;
    }
    case 'little_straight': {
      const sorted = [...new Set(dice)].sort((a, b) => a - b);
      return JSON.stringify(sorted) === JSON.stringify([1, 2, 3, 4, 5]) ? 30 : 0;
    }
    case 'big_straight': {
      const sorted = [...new Set(dice)].sort((a, b) => a - b);
      return JSON.stringify(sorted) === JSON.stringify([2, 3, 4, 5, 6]) ? 30 : 0;
    }
    case 'choice': return sum;
    case 'yacht': return maxCount === 5 ? 50 : 0;
    default: return 0;
  }
}

app.listen(PORT, () => {
  console.log(`🎲 Yacht Dice Game server running at http://localhost:${PORT}`);
});
