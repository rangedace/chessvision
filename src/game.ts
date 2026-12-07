import { Chess, DEFAULT_POSITION, type Color, type Move, type Piece, type Square } from 'chess.js'

export const files = 'abcdefgh'
export const ranks = '87654321'
export const squares = [...ranks].flatMap(rank => [...files].map(file => (file + rank) as Square))
export const initialFen = DEFAULT_POSITION
export const pieceTypes = ['k', 'q', 'r', 'b', 'n', 'p'] as const
export const pieceNames = { k: 'Roi', q: 'Dame', r: 'Tour', b: 'Fou', n: 'Cavalier', p: 'Pion' }
export const castling = {
  K: ['e1', 'h1', 'w'],
  Q: ['e1', 'a1', 'w'],
  k: ['e8', 'h8', 'b'],
  q: ['e8', 'a8', 'b'],
} as const

export function notation(san: string) {
  const french: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' }
  return san.replace(/[KQRBN]/g, piece => french[piece])
}

export function uciMove(text: string) {
  return { from: text.slice(0, 2), to: text.slice(2, 4), promotion: text[4] }
}

export function checkedPosition(fen: string) {
  const fields = fen.trim().split(/\s+/)
  if (fields.length !== 6) throw new Error('Une position FEN doit contenir six champs.')
  const [, turn, rights, ep, halfmove, fullmove] = fields
  if (!/^(?:K?Q?k?q?|-)$/.test(rights) || !/^\d+$/.test(halfmove) || !/^[1-9]\d*$/.test(fullmove)
    || !Number.isSafeInteger(Number(halfmove)) || !Number.isSafeInteger(Number(fullmove))
    || Number(halfmove) > 2_147_483_647 || Number(fullmove) > 1_073_741_823) {
    throw new Error('Vérifiez les droits de roque et les compteurs de coups.')
  }

  let board: Chess
  try {
    board = new Chess(fields.join(' '))
  } catch {
    throw new Error('Position FEN invalide. Vérifiez le placement des pièces et le trait.')
  }

  const pieces = board.board().flat().filter(piece => piece !== null)
  const waitingKing = pieces.find(piece => piece.type === 'k' && piece.color !== turn)
  if (!waitingKing || board.isAttacked(waitingKing.square, board.turn())) {
    throw new Error('Le roi du camp qui vient de jouer ne peut pas être en échec.')
  }
  if (['w', 'b'].some(color => {
    const army = pieces.filter(piece => piece.color === color)
    return army.length > 16 || army.filter(piece => piece.type === 'p').length > 8
  })) throw new Error('Un camp peut avoir au maximum seize pièces, dont huit pions.')

  for (const [right, [kingSquare, rookSquare, color]] of Object.entries(castling)) {
    if (!rights.includes(right)) continue
    const king = board.get(kingSquare)
    const rook = board.get(rookSquare)
    if (king?.type !== 'k' || king.color !== color || rook?.type !== 'r' || rook.color !== color) {
      throw new Error('Vérifiez que les rois et les tours concernés par le roque sont sur leurs cases de départ.')
    }
  }

  if (ep !== '-') {
    const landingRank = turn === 'w' ? '5' : '4'
    const originRank = turn === 'w' ? '7' : '2'
    const pawn = board.get((ep[0] + landingRank) as Square)
    if (board.get(ep as Square) || board.get((ep[0] + originRank) as Square)
      || pawn?.type !== 'p' || pawn.color === turn || Number(halfmove) !== 0) {
      throw new Error('La case de prise en passant ne correspond pas au dernier coup.')
    }
  }
  // Keep the original FEN fields, including a valid but currently uncapturable en passant square.
  return fields.join(' ')
}

type PlayedMove = Pick<Move, 'from' | 'to' | 'promotion' | 'lan' | 'san' | 'color' | 'before'>

interface Continuation {
  move: PlayedMove
  replies: Continuation[]
}

export interface GameSnapshot {
  start: string
  cursor: number
  firstMoves: Continuation[]
  headers: Record<string, string>
}

export class Game {
  start: string
  cursor = 0
  board = new Chess()
  private firstMoves: Continuation[]
  private headers: Record<string, string>

  constructor(saved?: GameSnapshot) {
    this.start = saved?.start ?? initialFen
    this.firstMoves = saved?.firstMoves ?? []
    this.headers = saved?.headers ?? {}
    this.goTo(saved?.cursor ?? 0)
  }

  snapshot(): GameSnapshot {
    return { start: this.start, cursor: this.cursor, firstMoves: this.firstMoves, headers: this.headers }
  }

  get line() {
    const line: Continuation[][] = []
    // The first continuation at each position belongs to the active line.
    for (let choices = this.firstMoves; choices.length; choices = choices[0].replies) line.push(choices)
    return line
  }

  load(fen: string) {
    this.start = fen
    this.firstMoves = []
    this.cursor = 0
    this.board = new Chess(fen)
    this.headers = {}
  }

  loadPgn(pgn: string) {
    const game = new Chess()
    try {
      game.loadPgn(pgn)
    } catch {
      throw new Error('Le PGN contient une partie illisible ou un coup illégal.')
    }
    const moves = game.history({ verbose: true })
    const headers = game.getHeaders()
    if (!moves.length && !headers.FEN) throw new Error('Le PGN ne contient aucun coup ni position de départ.')
    const start = checkedPosition(headers.FEN ?? moves[0]?.before ?? initialFen)
    this.start = start
    this.firstMoves = []
    let choices = this.firstMoves
    for (const move of moves) {
      const continuation = { move, replies: [] }
      choices.push(continuation)
      choices = continuation.replies
    }
    this.headers = headers
    // Open the part of the game that was just imported.
    this.goTo(moves.length)
  }

  goTo(index: number) {
    const moves = this.line
    this.cursor = Math.max(0, Math.min(moves.length, index))
    this.board = new Chess(this.start)
    for (const [continuation] of moves.slice(0, this.cursor)) this.board.move(continuation.move)
  }

  chooseVariation(ply: number, index: number) {
    const choices = this.line[ply - 1]
    if (!choices?.[index]) return
    const [continuation] = choices.splice(index, 1)
    choices.unshift(continuation)
    this.goTo(ply)
  }

  play(move: { from: string; to: string; promotion?: string }) {
    const played = this.board.move(move)
    const line = this.line
    const choices = this.cursor ? line[this.cursor - 1][0].replies : this.firstMoves
    const existing = choices.findIndex(({ move }) => move.lan === played.lan)
    if (existing >= 0) {
      const [continuation] = choices.splice(existing, 1)
      choices.unshift(continuation)
    } else {
      choices.unshift({ move: played, replies: [] })
      if (this.headers.Result) this.headers.Result = '*'
    }
    this.cursor += 1
  }

  enginePosition() {
    const position = this.start === initialFen ? 'position startpos' : `position fen ${this.start}`
    const moves = this.line.slice(0, this.cursor).map(([{ move }]) => move.lan)
    return moves.length ? `${position} moves ${moves.join(' ')}` : position
  }

  pgn() {
    const game = new Chess(this.start)
    for (const [key, value] of Object.entries(this.headers)) game.setHeader(key, value)
    for (const [continuation] of this.line) game.move(continuation.move)
    return game.pgn()
  }
}

export function positionPieces(fen: string) {
  const board = new Chess(fen)
  return new Map<Square, Piece>(board.board().flat().flatMap(piece => piece ? [[piece.square, piece]] : []))
}

export function editFen(pieces: Map<Square, Piece>, turn: Color, rights: string) {
  const rows = [...ranks].map(rank => [...files].map(file => {
    const piece = pieces.get((file + rank) as Square)
    if (!piece) return '1'
    return piece.color === 'w' ? piece.type.toUpperCase() : piece.type
  }).join('').replace(/1+/g, empty => String(empty.length)))
  return `${rows.join('/')} ${turn} ${rights || '-'} - 0 1`
}
