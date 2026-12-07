export interface Variation {
  rank: number
  depth: number
  score: { kind: 'cp' | 'mate'; value: number }
  moves: string[]
}

interface Search {
  position: string
  time: number
  variationCount: number
  onUpdate: (lines: Variation[]) => void
  onFinish: (move: string | null, lines: Variation[]) => void
  onError: (message: string) => void
}

function readVariation(message: string): Variation | null {
  const depth = message.match(/\bdepth (\d+)/)
  const rank = message.match(/\bmultipv (\d+)/)
  const score = message.match(/\bscore (cp|mate) (-?\d+)/)
  const pv = message.match(/\bpv (.+)$/)
  if (!message.startsWith('info ') || !depth || !rank || !score || !pv) return null

  const kind = score[1] === 'mate' ? 'mate' : 'cp'
  return {
    rank: Number(rank[1]),
    depth: Number(depth[1]),
    score: { kind, value: Number(score[2]) },
    moves: pv[1].split(/\s+/),
  }
}

export class Stockfish {
  private worker: Worker | null = null
  private search: Search | null = null
  private lines = new Map<number, Variation>()
  private complete: Variation[] = []
  private timer = 0

  start(search: Search) {
    this.search = search
    this.lines.clear()
    this.complete = []

    if (this.worker) {
      this.sendSearch()
      return
    }

    try {
      const worker = new Worker(new URL('engine/stockfish-19-lite-single.js', document.baseURI))
      this.worker = worker
      worker.onmessage = ({ data }) => {
        if (worker === this.worker && typeof data === 'string') {
          for (const line of data.trim().split('\n')) this.receive(line.trim())
        }
      }
      worker.onerror = (event) => {
        event.preventDefault()
        if (worker === this.worker) this.fail('Impossible de charger Stockfish. Réessayez.')
      }
      worker.postMessage('uci')
      this.timer = window.setTimeout(() => this.fail('Le chargement de Stockfish a pris trop de temps. Réessayez.'), 20_000)
    } catch {
      this.fail('Stockfish n’a pas pu démarrer dans ce navigateur.')
    }
  }

  stop() {
    if (!this.search) return
    const search = this.search
    const lines = this.orderedLines()
    // Terminating also stops a single-threaded WASM search while its worker is busy.
    this.cancel()
    search.onFinish(lines[0]?.moves[0] ?? null, lines)
  }

  cancel() {
    if (!this.search) return
    clearTimeout(this.timer)
    this.search = null
    this.worker?.terminate()
    this.worker = null
  }

  private sendSearch() {
    if (!this.search || !this.worker) return
    const { position, time } = this.search
    clearTimeout(this.timer)
    this.worker.postMessage(position)
    this.worker.postMessage(`go movetime ${time}`)
    this.timer = window.setTimeout(() => this.fail('Le moteur ne répond plus. Réessayez.'), time + 10_000)
  }

  private receive(line: string) {
    if (!this.search || !this.worker) return
    if (line === 'uciok') {
      this.worker.postMessage('setoption name MultiPV value 3')
      this.worker.postMessage('isready')
    } else if (line === 'readyok') {
      this.sendSearch()
    } else if (line.startsWith('bestmove ')) {
      const rawMove = line.split(' ')[1]
      const move = /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(rawMove) ? rawMove : null
      const search = this.search
      clearTimeout(this.timer)
      this.search = null
      search.onFinish(move, this.orderedLines(move))
    } else {
      const variation = readVariation(line)
      if (!variation) return
      this.lines.set(variation.rank, variation)
      const latest = this.latestLines()
      if (latest.length === this.search.variationCount && latest.every(item => item.depth === variation.depth)) {
        this.complete = latest
        this.search.onUpdate(latest)
      }
    }
  }

  private latestLines() {
    return [...this.lines.values()].sort((a, b) => a.rank - b.rank)
  }

  private orderedLines(bestMove?: string | null) {
    const lines = this.complete.length ? this.complete : this.latestLines()
    if (!bestMove || lines[0]?.moves[0] === bestMove) return lines

    const newest = this.latestLines()
    const bestLine = [...newest, ...lines].find(line => line.moves[0] === bestMove)
    if (!bestLine) return lines.filter(line => line.moves[0] !== bestMove).slice(0, 2)

    const distinct = new Map<string, Variation>()
    for (const line of [bestLine, ...lines, ...newest]) {
      if (!distinct.has(line.moves[0])) distinct.set(line.moves[0], line)
    }
    return [...distinct.values()].slice(0, 3)
  }

  private fail(message: string) {
    const search = this.search
    this.cancel()
    search?.onError(message)
  }
}
