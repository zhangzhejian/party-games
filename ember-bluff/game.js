const symbols = ['A', 'K', 'Q']

function shuffle(items, random) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[items[i], items[j]] = [items[j], items[i]]
  }
  return items
}

export class Game {
  #slots

  constructor(random = Math.random) {
    this.random = random
    this.hp = [1, 1, 1, 1]
    this.pulls = [0, 0, 0, 0]
    // One hidden position per seat for the whole match, never rerolled.
    this.#slots = this.hp.map(() => 1 + Math.floor(random() * 6))
    this.winner = null
    this.round = 0
    this._deal(0)
  }

  _deal(first) {
    this.round++
    this.turn = first
    this.last = null
    this._result = null
    this._fired = false
    this.target = symbols[Math.floor(this.random() * symbols.length)]
    const deck = shuffle([...symbols.flatMap(s => Array(6).fill(s)), 'Joker', 'Joker'], this.random)
    this.hands = this.hp.map(hp => hp > 0 ? deck.splice(0, 5) : [])
    this._claims = this.hp.map(() => 0)
    this._ownMatches = this.hands.map(hand => hand.filter(c => this._matches(c)).length)
  }

  _matches(card) {
    return card === this.target || card === 'Joker'
  }

  get mustChallenge() {
    return !this._result && !!this.last && this.hands.filter(hand => hand.length).length === 1
  }

  _checkTurn() {
    if (this._result) throw new Error('本轮已结算')
  }

  play(indices) {
    this._checkTurn()
    if (this.mustChallenge) throw new Error('只剩你有牌，必须质疑')
    const player = this.turn
    const hand = this.hands[player]
    if (!Array.isArray(indices) || indices.length < 1 || indices.length > 3 ||
        new Set(indices).size !== indices.length ||
        !Array.from(indices).every(i => Number.isInteger(i) && i >= 0 && i < hand.length)) {
      throw new Error('请选择手中的 1 至 3 张牌')
    }
    this.last = { player, cards: indices.map(i => hand[i]) }
    this._claims[player] += indices.length
    this.hands[player] = hand.filter((_, i) => !indices.includes(i))
    do {
      this.turn = (this.turn + 1) % this.hp.length
    } while (!this.hands[this.turn].length)
    return this.last
  }

  challenge() {
    this._checkTurn()
    if (!this.last) throw new Error('本轮还没有人出牌')
    const { player, cards } = this.last
    const challenger = this.turn
    const truth = cards.every(card => this._matches(card))
    const loser = truth ? challenger : player
    this._result = { player, cards, challenger, loser, truth }
    return this._result
  }

  fire() {
    if (!this._result || this._fired) throw new Error('只有质疑后才能触发一次轮盘')
    this._fired = true
    const player = this._result.loser
    const hit = ++this.pulls[player] === this.#slots[player]
    if (hit) {
      this.hp[player] = 0
      if (this.hp.filter(Boolean).length === 1) {
        this.winner = this.hp.indexOf(1)
      }
    }
    return { player, hit }
  }

  nextRound() {
    if (!this._fired || this.winner !== null) throw new Error('当前不能发牌')
    let first = this._result.loser
    while (!this.hp[first]) first = (first + 1) % this.hp.length
    this._deal(first)
  }

  bot() {
    this._checkTurn()
    if (this.mustChallenge) return 'challenge'
    const me = this.turn
    const hand = this.hands[me]
    const good = [], bad = []
    hand.forEach((card, i) => (this._matches(card) ? good : bad).push(i))

    // Use public information and the bot’s own cards only.
    if (this.last) {
      const { player, cards: { length: count } } = this.last
      const others = this._claims.reduce((sum, n, i) => i === me ? sum : sum + n, 0)
      const pressure = Math.max(0, others + this._ownMatches[me] - 6)
      const risk = [0, .05, -.06, .12][me]
      const suspicion = .1 + .14 * (count - 1) + .1 * pressure + risk +
        (this.hands[player].length === 0 ? .21 : 0) +
        (good.length === 0 ? .18 : 0) - (.12 / (6 - this.pulls[me]))
      if (this.random() < Math.min(.93, suspicion)) return 'challenge'
    }

    // Sometimes slip a false card into a small claim to save matches for later.
    shuffle(good, this.random)
    shuffle(bad, this.random)
    if (!good.length) return bad.slice(0, this.random() < .65 ? 1 : 2)
    if (bad.length && this.random() < [.35, .30, .49, .23][me]) {
      return this.random() < .45 ? [bad[0]] : [good[0], bad[0]]
    }
    return good.slice(0, good.length >= 3 && this.random() < .6 ? 3 : 2)
  }
}
