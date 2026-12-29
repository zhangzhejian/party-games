import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from './game.js'

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}

test('first deal has four full hands, six of each symbol and two wilds', () => {
  const game = new Game()
  assert.equal(game.turn, 0)
  assert.equal(game.round, 1)
  assert.equal(game.winner, null)
  assert.deepEqual(game.hp, [1, 1, 1, 1])
  assert.deepEqual(game.pulls, [0, 0, 0, 0])
  assert.deepEqual(game.hands.map(hand => hand.length), [5, 5, 5, 5])
  assert.ok(['A', 'K', 'Q'].includes(game.target))
  for (const card of ['A', 'K', 'Q', 'Joker']) {
    assert.equal(game.hands.flat().filter(c => c === card).length, card === 'Joker' ? 2 : 6)
  }
})

test('invalid actions leave the game unchanged', () => {
  const game = new Game()
  const before = JSON.stringify(game)
  assert.throws(() => game.fire())
  assert.throws(() => game.challenge())
  assert.throws(() => game.nextRound())
  for (const indices of [null, [], [1,1], [5], [-1], ['0'], [1.5], [0,1,2,3], Array(1)]) {
    assert.throws(() => game.play(indices))
  }
  assert.equal(JSON.stringify(game), before)
})

test('a matching claim with wild penalizes the challenger exactly once', () => {
  const game = new Game(() => .9)
  game.hands[0] = ['Joker', game.target]
  game.play([1, 0])
  assert.throws(() => game.fire())
  assert.deepEqual(game.challenge(), {
    player: 0, cards: [game.target, 'Joker'], challenger: 1, loser: 1, truth: true
  })
  assert.throws(() => game.challenge())
  assert.throws(() => game.play([0]))
  assert.throws(() => game.bot())
  assert.deepEqual(game.hp, [1, 1, 1, 1])
  assert.deepEqual(game.pulls, [0, 0, 0, 0])
  assert.throws(() => game.nextRound())
  assert.deepEqual(game.fire(), { player: 1, hit: false })
  assert.throws(() => game.fire())
  assert.deepEqual(game.pulls, [0, 1, 0, 0])
  assert.deepEqual(game.hp, [1, 1, 1, 1])
  game.nextRound()
  assert.equal(game.turn, 1)
  assert.equal(game.round, 2)
  assert.equal(game.last, null)
})

test('the sole remaining hand must challenge, empty seats are skipped', () => {
  const game = new Game(() => 0)
  game.hp = [1, 0, 1, 1]
  game.target = 'Q'
  game.hands = [['K', 'Joker'], [], ['A'], []]
  game.play([0, 1])
  assert.equal(game.turn, 2)
  assert.equal(game.mustChallenge, true)
  assert.equal(game.bot(), 'challenge')
  assert.throws(() => game.play([0]))
  assert.equal(game.challenge().loser, 0)
  assert.deepEqual(game.fire(), { player: 0, hit: true })
  game.nextRound()
  assert.equal(game.turn, 2)
  assert.deepEqual(game.hands.map(h => h.length), [0, 0, 5, 5])
})

test('player zero can win and no more cards can be dealt', () => {
  const game = new Game(() => 0)
  game.hp = [1, 0, 0, 1]
  game.hands = [['Joker'], [], [], ['Q']]
  game.play([0])
  game.challenge()
  assert.equal(game.winner, null)
  assert.deepEqual(game.fire(), { player: 3, hit: true })
  assert.throws(() => game.fire())
  assert.equal(game.winner, 0)
  assert.throws(() => game.nextRound())
})

test('bots give the same answer when only hidden opposing cards change', () => {
  for (let i = 1; i <= 100; i++) {
    const a = new Game(seeded(i)), b = new Game(seeded(i))
    a.play([0, 1])
    b.play([0, 1])
    b.last.cards = ['Joker', 'Joker']
    b.hands[0] = ['A', 'A', 'A']
    assert.deepEqual(a.bot(), b.bot())
  }
})

test('each seat keeps its own hidden slot through redeals, including a sixth pull', () => {
  const slots = [6, 2, 1, 4]
  const draws = slots.map(n => (n - .5) / 6)
  const game = new Game(() => draws.shift() ?? 0)
  for (let player = 0; player < 3; player++) {
    for (let pull = 1; pull <= slots[player]; pull++) {
      assert.equal(game.turn, player)
      game.hands[player] = [game.target === 'A' ? 'K' : 'A']
      game.play([0])
      game.challenge()
      assert.deepEqual(game.fire(), { player, hit: pull === slots[player] })
      assert.equal(game.pulls[player], pull)
      if (game.winner === null) game.nextRound()
    }
  }
  assert.deepEqual(game.pulls, [6, 2, 1, 0])
  assert.equal(game.winner, 3)
})

test('1000 seeded matches finish within 23 rounds with one survivor', () => {
  for (let i = 1; i <= 1000; i++) {
    const game = new Game(seeded(i))
    for (let step = 0; game.winner === null; step++) {
      assert.ok(step < 23 * 20)
      assert.ok(game.hp[game.turn] && game.hands[game.turn].length)
      const before = JSON.stringify(game)
      const action = game.bot()
      assert.equal(JSON.stringify(game), before)
      if (action === 'challenge') {
        const hp = [...game.hp]
        const pulls = [...game.pulls]
        const { loser } = game.challenge()
        assert.deepEqual(game.hp, hp)
        assert.deepEqual(game.pulls, pulls)
        const { player, hit } = game.fire()
        assert.equal(player, loser)
        pulls[player]++
        assert.ok(pulls[player] <= 6)
        if (hit) hp[player] = 0
        if (game.winner === null) game.nextRound()
        assert.deepEqual(game.hp, hp)
        assert.deepEqual(game.pulls, pulls)
      } else {
        game.play(action)
      }
    }
    assert.ok(game.round >= 3 && game.round <= 23)
    assert.ok(game.hp[game.winner] > 0)
    assert.equal(game.hp.filter(hp => hp > 0).length, 1)
  }
})
