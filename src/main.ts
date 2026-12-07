import { Chess, type Color, type Piece, type Square } from 'chess.js'
import knight from 'lucide-static/icons/chess-knight.svg?raw'
import cpu from 'lucide-static/icons/cpu.svg?raw'
import upload from 'lucide-static/icons/upload.svg?raw'
import grid from 'lucide-static/icons/grid-2x2.svg?raw'
import pencil from 'lucide-static/icons/pencil.svg?raw'
import flipIcon from 'lucide-static/icons/arrow-down-up.svg?raw'
import firstIcon from 'lucide-static/icons/chevrons-left.svg?raw'
import previousIcon from 'lucide-static/icons/chevron-left.svg?raw'
import nextIcon from 'lucide-static/icons/chevron-right.svg?raw'
import lastIcon from 'lucide-static/icons/chevrons-right.svg?raw'
import resetIcon from 'lucide-static/icons/rotate-ccw.svg?raw'
import scan from 'lucide-static/icons/scan-line.svg?raw'
import zap from 'lucide-static/icons/zap.svg?raw'
import list from 'lucide-static/icons/list-ordered.svg?raw'
import code from 'lucide-static/icons/code-xml.svg?raw'
import copy from 'lucide-static/icons/copy.svg?raw'
import shield from 'lucide-static/icons/shield-check.svg?raw'
import close from 'lucide-static/icons/x.svg?raw'
import target from 'lucide-static/icons/target.svg?raw'
import square from 'lucide-static/icons/square.svg?raw'
import eraser from 'lucide-static/icons/eraser.svg?raw'
import { Stockfish, type Variation } from './engine'
import { Game, type GameSnapshot, checkedPosition, editFen, initialFen, notation, pieceNames, pieceTypes, positionPieces, squares, uciMove } from './game'
import { pieceImage } from './pieces'
import './style.css'

const icons: Record<string, string> = {
  'chess-knight': knight, cpu, upload, 'grid-2x2': grid, pencil, 'arrow-down-up': flipIcon,
  'chevrons-left': firstIcon, 'chevron-left': previousIcon, 'chevron-right': nextIcon,
  'chevrons-right': lastIcon, 'rotate-ccw': resetIcon, 'scan-line': scan, zap,
  'list-ordered': list, 'code-2': code, copy, 'shield-check': shield, x: close,
}

for (const element of document.querySelectorAll<HTMLElement>('[data-icon]')) {
  element.innerHTML = icons[element.dataset.icon ?? ''] ?? ''
  element.setAttribute('aria-hidden', 'true')
}

function element<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T
}

const boardElement = element('board')
const boardArrow = document.querySelector<SVGElement>('#board-arrow')!
const analysisStatus = element('analysis-status')
const results = element('results')
const calculate = element<HTMLButtonElement>('calculate')
const timeInput = element<HTMLSelectElement>('think-time')
const history = element('history')
const fenInput = element<HTMLTextAreaElement>('fen-value')
const fenError = element('fen-error')
const copyFen = element<HTMLButtonElement>('copy-fen')
const importDialog = element<HTMLDialogElement>('import-dialog')
const importText = element<HTMLTextAreaElement>('import-text')
const importError = element('import-error')
const promotionDialog = element<HTMLDialogElement>('promotion-dialog')
const editorForm = element<HTMLFormElement>('editor')
const editorTurn = element<HTMLSelectElement>('editor-turn')
const editorError = element('editor-error')
const palette = element('palette')
const editButton = element<HTMLButtonElement>('edit')
const rooks = [...editorForm.querySelectorAll<HTMLInputElement>('input[type=checkbox]')]
const steps = [...document.querySelectorAll<HTMLButtonElement>('[data-step]')]

interface PositionAnalysis {
  bestMove: string
  variations: Variation[]
}

interface Session {
  game: GameSnapshot
  analyses: [string, PositionAnalysis][]
}

const sessionKey = 'chessvision-session-v1'

function readSession() {
  try {
    const raw = sessionStorage.getItem(sessionKey)
    if (raw) {
      const saved = JSON.parse(raw) as Session
      return { game: new Game(saved.game), analyses: new Map(saved.analyses) }
    }
  } catch {
    // The board still works when browser storage is unavailable or unreadable.
  }
  return { game: new Game(), analyses: new Map<string, PositionAnalysis>() }
}

const { game, analyses } = readSession()
const engine = new Stockfish()
const scoreNumber = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2, minimumFractionDigits: 2, signDisplay: 'exceptZero' })
let flipped = false
let selected: Square | null = null
let focusedSquare: Square = 'e2'
let draft: Map<Square, Piece> | null = null
let brush: Piece | 'erase' | null = null
let searching = false
let bestMove: string | null = null
let variations: Variation[] = []
let previousScore: Variation['score'] | undefined
let activeLine: number | null = null
let analysisError = ''
let toastTimer = 0
let fenTimer = 0

function saveSession() {
  try {
    const session: Session = { game: game.snapshot(), analyses: [...analyses] }
    sessionStorage.setItem(sessionKey, JSON.stringify(session))
  } catch {
    // Keep using the in-memory session if browser storage is full or unavailable.
  }
}

const cells = squares.map(() => {
  const cell = document.createElement('button')
  cell.type = 'button'
  cell.className = 'cell'
  boardElement.append(cell)
  return cell
})

function pieceLabel(piece: Piece) {
  const color = piece.type === 'q'
    ? (piece.color === 'w' ? 'blanche' : 'noire')
    : (piece.color === 'w' ? 'blanc' : 'noir')
  return `${pieceNames[piece.type]} ${color}`
}

function renderBoard() {
  const order = flipped ? squares.slice().reverse() : squares
  const possible = selected && !draft ? game.board.moves({ square: selected, verbose: true }) : []
  const last = game.line[game.cursor - 1]?.[0].move
  const inCheck = !draft && game.board.isCheck()
  for (const [index, cell] of cells.entries()) {
    const coordinate = order[index]
    const col = index % 8
    const row = Math.floor(index / 8)
    const piece = draft ? draft.get(coordinate) : game.board.get(coordinate)
    cell.dataset.square = coordinate
    cell.tabIndex = coordinate === focusedSquare ? 0 : -1
    cell.setAttribute('aria-label', piece ? `${coordinate}, ${pieceLabel(piece)}` : coordinate)
    cell.setAttribute('aria-pressed', String(coordinate === selected))
    cell.className = 'cell'
    cell.classList.toggle('dark', (row + col) % 2 === 1)
    cell.classList.toggle('selected', coordinate === selected)
    cell.classList.toggle('recent', !draft && !!last && (last.from === coordinate || last.to === coordinate))
    cell.classList.toggle('check', inCheck && piece?.type === 'k' && piece.color === game.board.turn())
    cell.classList.toggle('draggable', !!piece && (!!draft || piece.color === game.board.turn()))
    cell.classList.toggle('legal', possible.some(move => move.to === coordinate))
    cell.classList.toggle('occupied', !!piece)
    cell.replaceChildren()
    if (piece) cell.append(pieceImage(piece))
    if (col === 0) cell.append(coordinateLabel('rank', coordinate[1]))
    if (row === 7) cell.append(coordinateLabel('file', coordinate[0]))
  }
  renderArrow(order)
  renderEvaluation()
}

function coordinateLabel(kind: string, value: string) {
  const label = document.createElement('span')
  label.className = kind
  label.textContent = value
  label.setAttribute('aria-hidden', 'true')
  return label
}

function renderArrow(order: Square[]) {
  boardArrow.replaceChildren()
  if (!bestMove || searching || draft) return
  const moves = [...new Set([bestMove, ...variations.map(line => line.moves[0])])].slice(0, 3)
  const arrows = moves.flatMap((move, index) => {
    const { from, to } = uciMove(move)
    const fromIndex = order.indexOf(from as Square)
    const toIndex = order.indexOf(to as Square)
    if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return []
    const x = fromIndex % 8 + 0.5
    const y = Math.floor(fromIndex / 8) + 0.5
    const dx = toIndex % 8 + 0.5 - x
    const dy = Math.floor(toIndex / 8) + 0.5 - y
    return [{ rank: index + 1, from, x, y, angle: Math.atan2(dy, dx), length: Math.hypot(dx, dy) }]
  })

  for (const arrow of arrows.slice().reverse()) {
    const shared = arrows.filter(other => other.from === arrow.from && other.angle === arrow.angle)
    const spread = (shared.indexOf(arrow) - (shared.length - 1) / 2) * 0.29
    const { rank, x, y, angle, length } = arrow
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    const head = length - 0.34
    path.setAttribute('d', `M0 -.08 H${head} V-.20 L${length} 0 L${head} .20 V.08 H0 Z`)
    path.setAttribute('transform', `translate(${x} ${y}) rotate(${angle * 180 / Math.PI}) translate(0 ${spread})`)
    path.setAttribute('data-variation', String(rank))
    path.toggleAttribute('data-muted', activeLine !== null && activeLine !== rank)
    boardArrow.append(path)
  }
}

function whiteScore(line: Variation) {
  return (game.board.turn() === 'w' ? 1 : -1) * line.score.value
}

function positionScore() {
  const line = variations.at(0)
  return line && { kind: line.score.kind, value: whiteScore(line) }
}

function lastLineScore(position: string) {
  const [start, moves] = position.split(' moves ')
  if (!moves) return
  const path = moves.split(' ')
  let perspective = game.board.turn() === 'w' ? -1 : 1
  for (let ply = path.length - 1; ply >= 0; ply--, perspective *= -1) {
    const ancestor = ply ? `${start} moves ${path.slice(0, ply).join(' ')}` : start
    const lines = analyses.get(ancestor)?.variations
    const line = lines?.find(candidate => candidate.moves[0] === path[ply]) ?? lines?.[0]
    if (line) return { kind: line.score.kind, value: line.score.value * perspective }
  }
}

function renderEvaluation() {
  const current = draft ? undefined : positionScore()
  const score = current ?? (draft ? undefined : previousScore)
  const bar = element('eval-bar')
  let label = 'Évaluation indisponible'
  let advantage = 0
  if (!draft && game.board.isGameOver()) {
    advantage = game.board.isCheckmate() ? (game.board.turn() === 'w' ? -1 : 1) : 0
    label = positionStatus()
  } else if (score) {
    const mate = score.kind === 'mate'
    advantage = mate ? Math.sign(score.value) : Math.tanh(score.value / 450)
    const value = mate ? `${score.value < 0 ? '−' : ''}M${Math.abs(score.value)}` : scoreNumber.format(score.value / 100)
    label = `${current ? 'Évaluation Stockfish' : 'Évaluation précédente'} · ${value} pour les Blancs`
  }
  const fill = element('eval-fill')
  fill.style.height = `${50 + advantage * 49}%`
  bar.classList.toggle('flipped', flipped)
  bar.title = label
  bar.setAttribute('aria-label', label)
}

function positionStatus() {
  const whites = game.board.turn() === 'w'
  if (game.board.isCheckmate()) return whites ? 'Mat · les Noirs gagnent' : 'Mat · les Blancs gagnent'
  if (game.board.isStalemate()) return 'Pat · partie nulle'
  if (game.board.isInsufficientMaterial()) return 'Partie nulle · matériel insuffisant'
  if (game.board.isThreefoldRepetition()) return 'Partie nulle · triple répétition'
  if (game.board.isDrawByFiftyMoves()) return 'Partie nulle · règle des 50 coups'
  const trait = whites ? 'Aux Blancs de jouer' : 'Aux Noirs de jouer'
  return game.board.isCheck() ? `${trait} · Échec` : trait
}

function currentFen() {
  return game.cursor === 0 ? game.start : game.board.fen({ forceEnpassantSquare: true })
}

function refreshFenControls() {
  const invalid = fenInput.getAttribute('aria-invalid') === 'true'
  calculate.disabled = !!draft || game.board.isGameOver() || (invalid && !searching)
  copyFen.disabled = !!draft || invalid
}

function resetFenField() {
  window.clearTimeout(fenTimer)
  fenInput.value = currentFen()
  fenInput.removeAttribute('aria-invalid')
  fenError.hidden = true
  refreshFenControls()
}

function renderGame(refreshFen = true) {
  renderBoard()
  const turn = element('turn')
  const indicator = document.createElement('span')
  indicator.className = game.board.turn() === 'w' ? 'turn-dot' : 'turn-dot black'
  turn.replaceChildren(indicator, positionStatus())
  const line = game.line
  for (const button of steps) {
    const backward = ['first', 'previous'].includes(button.dataset.step ?? '')
    button.disabled = backward ? game.cursor === 0 : game.cursor === line.length
  }
  element<HTMLButtonElement>('reset').disabled = game.start === initialFen && !line.length
  if (refreshFen) resetFenField()
  renderHistory(line)
  renderAnalysis()
}

function renderHistory(line: Game['line']) {
  element<HTMLButtonElement>('copy-pgn').disabled = !line.length && game.start === initialFen
  history.replaceChildren()
  if (!line.length) {
    history.innerHTML = '<p class="history-empty">Aucun coup joué.</p>'
    return
  }
  const table = document.createElement('ol')
  table.className = 'move-list'
  let row: HTMLLIElement | undefined
  line.forEach((choices, index) => {
    const { move } = choices[0]
    if (!row || move.color === 'w') {
      row = document.createElement('li')
      const number = document.createElement('span')
      number.textContent = `${move.before.split(' ')[5]}.`
      row.append(number)
      if (move.color === 'b') row.append(document.createElement('span'))
      table.append(row)
    }
    const slot = document.createElement('div')
    slot.className = 'history-moves'
    choices.forEach(({ move }, choice) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.ply = String(index + 1)
      const san = notation(move.san)
      button.textContent = san
      if (choice) {
        button.className = 'history-branch'
        button.dataset.branch = String(choice)
        button.setAttribute('aria-label', `Ouvrir la branche ${san}`)
      } else if (index + 1 === game.cursor) {
        button.setAttribute('aria-current', 'step')
      }
      slot.append(button)
    })
    row.append(slot)
  })
  history.append(table)
  const active = history.querySelector<HTMLElement>('[aria-current]')
  if (active) history.scrollTop = Math.max(0, active.offsetTop - history.clientHeight / 2)
}

function renderAnalysis() {
  refreshFenControls()
  timeInput.disabled = searching
  calculate.innerHTML = searching
    ? `<span aria-hidden="true">${square}</span> Arrêter l’analyse`
    : `<span aria-hidden="true">${zap}</span> Calculer le meilleur coup`

  results.replaceChildren()
  if (searching) {
    const depth = variations[0]?.depth
    const seconds = Number(timeInput.value) / 1000
    results.innerHTML = `<div class="empty-result"><span class="spinner" aria-hidden="true"></span>
      <strong>Analyse en cours · ${seconds} s</strong><p>${depth ? `Profondeur atteinte · ${depth}` : 'Stockfish prépare la recherche…'}</p></div>`
    return
  }
  if (analysisError) {
    const error = document.createElement('p')
    error.className = 'error'
    error.textContent = analysisError
    results.append(error)
    if (!bestMove) return
  }
  if (draft || !bestMove) {
    const caption = draft ? 'Validez la position pour lancer le calcul.'
      : game.board.isGameOver() ? positionStatus() : 'Lancez l’analyse pour découvrir les meilleures variantes.'
    results.innerHTML = `<div class="empty-result"><span class="empty-icon" aria-hidden="true">${target}</span>
      <strong>${!draft && game.board.isGameOver() ? 'Partie terminée' : 'Meilleur coup'}</strong><p>${caption}</p></div>`
    return
  }
  const first = variantsSan([bestMove])[0]
  if (!first) return
  results.insertAdjacentHTML('beforeend', `<div class="best-result" data-variation="1"><div><p>MEILLEUR COUP</p><strong>${first}</strong></div>
    <button class="button secondary small" type="button" id="play-best">Jouer ce coup</button></div>`)
  element('play-best').addEventListener('click', () => {
    if (bestMove) play(uciMove(bestMove))
  })
  if (!variations.length) return
  const group = document.createElement('div')
  group.className = 'variants'
  group.setAttribute('aria-label', 'Variantes de Stockfish, scores du point de vue des Blancs')
  group.setAttribute('role', 'group')
  const heading = document.createElement('p')
  heading.className = 'variant-heading'
  heading.textContent = `Variantes · profondeur ${variations[0].depth} · score des Blancs`
  group.append(heading)
  const startRank = variations[0].moves[0] === bestMove ? 1 : 2
  variations.forEach((line, index) => {
    const rank = startRank + index
    const row = document.createElement('div')
    row.className = 'variant-row'
    const choice = document.createElement('button')
    choice.type = 'button'
    choice.className = 'variant'
    choice.dataset.variation = String(rank)
    choice.setAttribute('aria-pressed', String(activeLine === rank))
    const badge = document.createElement('span')
    badge.className = 'variant-rank'
    badge.textContent = String(rank)
    const score = document.createElement('span')
    const number = whiteScore(line)
    score.className = 'score'
    score.textContent = line.score.kind === 'mate' ? `${number < 0 ? '−' : ''}M${Math.abs(number)}` : scoreNumber.format(number / 100)
    const sequence = document.createElement('span')
    sequence.className = 'sequence'
    const moves = variantsSan(line.moves.slice(0, 7))
    const san = moves.join(' ')
    sequence.textContent = san
    sequence.title = san
    choice.append(badge, score, sequence)
    choice.addEventListener('click', () => {
      activeLine = activeLine === rank ? null : rank
      group.querySelectorAll<HTMLButtonElement>('.variant').forEach(button => {
        button.setAttribute('aria-pressed', String(activeLine === Number(button.dataset.variation)))
      })
      renderArrow(flipped ? squares.slice().reverse() : squares)
    })
    row.append(choice)
    if (moves.length) {
      const playVariant = document.createElement('button')
      playVariant.type = 'button'
      playVariant.className = 'button secondary small'
      playVariant.textContent = 'Jouer'
      playVariant.setAttribute('aria-label', `Jouer ${moves[0]} · variante ${rank}`)
      playVariant.addEventListener('click', () => play(uciMove(line.moves[0])))
      row.append(playVariant)
    }
    group.append(row)
  })
  results.append(group)
}

function variantsSan(moves: string[]) {
  const replay = new Chess(game.board.fen())
  const san: string[] = []
  for (const move of moves) {
    try {
      san.push(notation(replay.move(uciMove(move)).san))
    } catch {
      break
    }
  }
  return san
}

function clearAnalysis() {
  engine.cancel()
  searching = false
  bestMove = null
  variations = []
  activeLine = null
  analysisError = ''
  analysisStatus.textContent = ''
}

function restoreAnalysis(position = game.enginePosition()) {
  const saved = analyses.get(position)
  bestMove = saved?.bestMove ?? null
  variations = saved?.variations ?? []
  previousScore = lastLineScore(position)
}

function showPosition(refreshFen = true) {
  selected = null
  clearAnalysis()
  restoreAnalysis()
  saveSession()
  renderGame(refreshFen)
  if (!draft && previousScore && !variations.length && !game.board.isGameOver()) startAnalysis(true)
}

function navigate(index: number) {
  if (draft || index === game.cursor) return
  game.goTo(index)
  showPosition()
}

function play(move: { from: string; to: string; promotion?: string }) {
  if (!game.board.moves({ square: move.from as Square, verbose: true }).some(option =>
    option.to === move.to && option.promotion === move.promotion)) return
  game.play(move)
  focusedSquare = move.to as Square
  showPosition()
}

function tryMove(from: Square, to: Square) {
  const legal = game.board.moves({ square: from, verbose: true }).filter(move => move.to === to)
  if (!legal.length) return false
  if (legal[0].promotion) {
    const choices = element('promotion-choices')
    choices.replaceChildren()
    for (const move of legal) {
      const piece = { color: move.color, type: move.promotion! }
      const choice = document.createElement('button')
      choice.type = 'button'
      choice.className = 'button secondary'
      choice.setAttribute('aria-label', pieceNames[piece.type])
      choice.append(pieceImage(piece))
      choice.addEventListener('click', () => {
        promotionDialog.close()
        play(move)
      })
      choices.append(choice)
    }
    promotionDialog.showModal()
  } else play(legal[0])
  return true
}

function cellAt(target: EventTarget | null) {
  return target instanceof Element ? target.closest<HTMLButtonElement>('[data-square]') : null
}

function clickSquare(coordinate: Square) {
  focusedSquare = coordinate
  if (draft) {
    if (brush) placePiece(coordinate, brush)
    else if (selected === coordinate) selected = null
    else if (selected) {
      moveDraftPiece(selected, coordinate)
      selected = null
    } else if (draft.has(coordinate)) selected = coordinate
  } else {
    if (selected && coordinate !== selected && tryMove(selected, coordinate)) return
    const piece = game.board.get(coordinate)
    selected = selected !== coordinate && piece?.color === game.board.turn() ? coordinate : null
  }
  renderBoard()
}

function placePiece(coordinate: Square, piece: Piece | 'erase') {
  if (!draft) return
  if (piece === 'erase') draft.delete(coordinate)
  else {
    if (piece.type === 'k') {
      for (const [location, placed] of draft) {
        if (placed.type === 'k' && placed.color === piece.color) draft.delete(location)
      }
    }
    draft.set(coordinate, piece)
  }
  editorError.hidden = true
}

function moveDraftPiece(from: Square, to: Square) {
  const piece = draft?.get(from)
  if (!piece || !draft) return
  draft.delete(from)
  placePiece(to, piece)
}

let drag: { pointer: number; from: Square; x: number; y: number; piece: Piece; ghost?: HTMLImageElement } | null = null
let suppressClick = false
boardElement.addEventListener('pointerdown', event => {
  const cell = cellAt(event.target)
  const from = cell?.dataset.square as Square | undefined
  if (!cell?.classList.contains('draggable') || !from || !event.isPrimary || event.button !== 0 || brush) return
  const piece = draft ? draft.get(from) : game.board.get(from)
  if (piece) drag = { pointer: event.pointerId, from, x: event.clientX, y: event.clientY, piece }
})

window.addEventListener('pointermove', event => {
  if (!drag || drag.pointer !== event.pointerId) return
  if (!drag.ghost && Math.hypot(drag.x - event.clientX, drag.y - event.clientY) >= 7) {
    const ghost = pieceImage(drag.piece)
    ghost.className = 'drag-piece'
    ghost.style.width = `${cells[0].clientWidth}px`
    document.body.append(ghost)
    drag.ghost = ghost
    selected = drag.from
    renderBoard()
    boardElement.querySelector(`[data-square="${drag.from}"]`)?.classList.add('drag-source')
    boardElement.setPointerCapture(event.pointerId)
  }
  if (drag.ghost) {
    drag.ghost.style.left = `${event.clientX}px`
    drag.ghost.style.top = `${event.clientY}px`
  }
})

function endDrag(event: PointerEvent, drop: boolean) {
  if (!drag || drag.pointer !== event.pointerId) return
  const { from, ghost } = drag
  drag = null
  if (!ghost) return
  ghost.remove()
  suppressClick = true
  window.setTimeout(() => { suppressClick = false }, 0)
  const target = drop ? cellAt(document.elementFromPoint(event.clientX, event.clientY)) : null
  const to = target?.dataset.square as Square | undefined
  if (to && from !== to) {
    if (draft) {
      moveDraftPiece(from, to)
      selected = null
    } else tryMove(from, to)
  }
  renderBoard()
}

window.addEventListener('pointerup', event => endDrag(event, true))
window.addEventListener('pointercancel', event => endDrag(event, false))
boardElement.addEventListener('click', event => {
  if (suppressClick) return
  const cell = cellAt(event.target)
  if (cell?.dataset.square) clickSquare(cell.dataset.square as Square)
})
boardElement.addEventListener('keydown', event => {
  const cell = cellAt(event.target)
  if (!cell) return
  const index = cells.indexOf(cell)
  const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }
  const offset = offsets[event.key]
  if (offset === undefined) return
  event.preventDefault()
  if ((offset === -1 && index % 8 === 0) || (offset === 1 && index % 8 === 7)) return
  const next = cells[index + offset]
  if (!next) return
  focusedSquare = next.dataset.square as Square
  cell.tabIndex = -1
  next.tabIndex = 0
  next.focus()
})

function startAnalysis(background = false) {
  previousScore = positionScore() ?? previousScore
  clearAnalysis()
  searching = !background
  const time = background ? 1000 : Number(timeInput.value)
  const position = game.enginePosition()
  if (!background) {
    renderAnalysis()
    renderBoard()
    analysisStatus.textContent = 'Analyse en cours.'
  }
  engine.start({
    position,
    time,
    variationCount: Math.min(3, game.board.moves().length),
    onUpdate(lines) {
      variations = lines
      if (!background) renderAnalysis()
      renderEvaluation()
    },
    onFinish(move, lines) {
      searching = false
      const saved = analyses.get(position)
      if (move && (!saved || (lines.length >= saved.variations.length
        && (lines[0]?.depth ?? 0) >= (saved.variations[0]?.depth ?? 0)))) {
        analyses.set(position, { bestMove: move, variations: lines })
        saveSession()
      }
      restoreAnalysis(position)
      if (!background) {
        analysisStatus.textContent = bestMove ? `Meilleur coup : ${variantsSan([bestMove])[0]}.` : 'Analyse arrêtée.'
      }
      renderAnalysis()
      renderBoard()
    },
    onError(message) {
      searching = false
      restoreAnalysis(position)
      if (!background) {
        analysisError = message
        analysisStatus.textContent = message
        renderAnalysis()
      }
      renderBoard()
    },
  })
}

calculate.addEventListener('click', () => {
  if (searching) engine.stop()
  else startAnalysis()
})

function readEditorSettings(fen: string) {
  const [, turn, rights] = fen.split(' ')
  editorTurn.value = turn
  rooks.forEach(input => { input.checked = rights.includes(input.value) })
  editorError.hidden = true
}

function toggleEditor(open: boolean) {
  const original = currentFen()
  draft = open ? positionPieces(original) : null
  brush = null
  if (open) readEditorSettings(original)
  editorForm.hidden = !open
  palette.hidden = !open
  element('play-controls').hidden = open
  fenInput.readOnly = open
  editButton.setAttribute('aria-pressed', String(open))
  editButton.innerHTML = open ? `<span aria-hidden="true">${close}</span> Annuler` : `<span aria-hidden="true">${pencil}</span> Modifier`
  renderPalette()
  showPosition()
}

function renderPalette() {
  palette.replaceChildren()
  if (!draft) return
  const tools: (Piece | 'erase')[] = (['w', 'b'] as const).flatMap(color => pieceTypes.map(type => ({ color, type })))
  tools.push('erase')
  for (const tool of tools) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'palette-piece'
    button.title = tool === 'erase' ? 'Gomme' : pieceLabel(tool)
    button.setAttribute('aria-label', button.title)
    button.setAttribute('aria-pressed', 'false')
    if (tool === 'erase') button.innerHTML = eraser
    else button.append(pieceImage(tool))
    button.addEventListener('click', () => {
      brush = brush === tool ? null : tool
      selected = null
      palette.querySelectorAll('button').forEach(choice => choice.setAttribute('aria-pressed', String(!!brush && choice === button)))
      renderBoard()
    })
    palette.append(button)
  }
}

editorForm.addEventListener('submit', event => {
  event.preventDefault()
  if (!draft) return
  const rights = rooks.filter(input => input.checked).map(input => input.value).join('')
  try {
    const candidate = editFen(draft, editorTurn.value as Color, rights)
    // Keep the game when the editor was opened and its position settings did not change.
    if (candidate.split(' ').slice(0, 3).join(' ') !== currentFen().split(' ').slice(0, 3).join(' ')) {
      game.load(checkedPosition(candidate))
    }
    toggleEditor(false)
  } catch (error) {
    reportError(editorError, error)
  }
})

element('edit').addEventListener('click', () => toggleEditor(!draft))
element('flip').addEventListener('click', () => {
  flipped = !flipped
  renderBoard()
})
element('clear-board').addEventListener('click', () => {
  draft?.clear()
  selected = null
  readEditorSettings('8/8/8/8/8/8/8/8 w -')
  renderBoard()
})
element('fill-board').addEventListener('click', () => {
  draft = positionPieces(initialFen)
  selected = null
  readEditorSettings(initialFen)
  renderBoard()
})
element('reset').addEventListener('click', () => {
  game.load(initialFen)
  showPosition()
})
element('close-promotion').addEventListener('click', () => promotionDialog.close())

for (const button of steps) {
  button.addEventListener('click', () => {
    const locations: Record<string, number> = { first: 0, previous: game.cursor - 1, next: game.cursor + 1, last: game.line.length }
    navigate(locations[button.dataset.step!])
  })
}

history.addEventListener('click', event => {
  const button = (event.target as Element).closest<HTMLButtonElement>('[data-ply]')
  if (!button || draft) return
  const ply = Number(button.dataset.ply)
  if (button.dataset.branch) {
    game.chooseVariation(ply, Number(button.dataset.branch))
    showPosition()
  } else navigate(ply)
  history.querySelector<HTMLButtonElement>(`[data-ply="${ply}"]:not([data-branch])`)?.focus({ preventScroll: true })
})

window.addEventListener('keydown', event => {
  if (event.defaultPrevented || importDialog.open || promotionDialog.open || draft
    || (event.target as Element).closest?.('input, textarea, select')) return
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    navigate(game.cursor + (event.key === 'ArrowLeft' ? -1 : 1))
  }
})

const importForm = element<HTMLFormElement>('import-form')

function reportError(container: HTMLElement, error: unknown) {
  container.textContent = error instanceof Error ? error.message : 'Une erreur est survenue.'
  container.hidden = false
}

function applyFen(normalize = false) {
  window.clearTimeout(fenTimer)
  if (draft) return
  try {
    const next = checkedPosition(fenInput.value)
    fenInput.removeAttribute('aria-invalid')
    fenError.hidden = true
    if (next !== currentFen()) {
      game.load(next)
      showPosition(false)
    }
    if (normalize) resetFenField()
    else refreshFenControls()
  } catch (error) {
    fenInput.setAttribute('aria-invalid', 'true')
    reportError(fenError, error)
    refreshFenControls()
  }
}

fenInput.addEventListener('input', () => {
  window.clearTimeout(fenTimer)
  fenTimer = window.setTimeout(applyFen, 450)
})
fenInput.addEventListener('blur', () => applyFen(true))
fenInput.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault()
    applyFen(true)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    resetFenField()
  }
})

element('open-import').addEventListener('click', () => {
  importError.hidden = true
  importDialog.showModal()
  importText.focus()
})
element('close-import').addEventListener('click', () => importDialog.close())
element('load-example').addEventListener('click', () => {
  importText.value = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 *'
  importError.hidden = true
  importText.focus()
})
importText.addEventListener('input', () => { importError.hidden = true })
importForm.addEventListener('submit', event => {
  event.preventDefault()
  try {
    game.loadPgn(importText.value.trim())
    importDialog.close()
    importText.value = ''
    if (draft) toggleEditor(false)
    else showPosition()
  } catch (error) {
    reportError(importError, error)
  }
})

async function copyText(value: string, success: string) {
  const toast = element('toast')
  try {
    await navigator.clipboard.writeText(value)
    toast.textContent = success
  } catch {
    toast.textContent = 'Impossible d’accéder au presse-papiers.'
  }
  toast.hidden = false
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => { toast.hidden = true }, 2500)
}

copyFen.addEventListener('click', () => { void copyText(currentFen(), 'Position FEN copiée.') })
element('copy-pgn').addEventListener('click', () => { void copyText(game.pgn(), 'Partie PGN copiée.') })

showPosition()
