import type { Color, Piece, PieceSymbol } from 'chess.js'

const files: Record<Color, Record<PieceSymbol, string>> = {
  w: {
    k: 'pieces/neo-wk.png',
    q: 'pieces/neo-wq.png',
    r: 'pieces/neo-wr.png',
    b: 'pieces/neo-wb.png',
    n: 'pieces/neo-wn.png',
    p: 'pieces/neo-wp.png',
  },
  b: {
    k: 'pieces/neo-bk.png',
    q: 'pieces/neo-bq.png',
    r: 'pieces/neo-br.png',
    b: 'pieces/neo-bb.png',
    n: 'pieces/neo-bn.png',
    p: 'pieces/neo-bp.png',
  },
}

const urls = Object.fromEntries(
  Object.entries(files).map(([color, types]) => [
    color,
    Object.fromEntries(
      Object.entries(types).map(([type, file]) => [type, new URL(file, document.baseURI).href]),
    ),
  ]),
) as Record<Color, Record<PieceSymbol, string>>

export function pieceImage(piece: Piece) {
  const image = new Image()
  image.src = urls[piece.color][piece.type]
  image.alt = ''
  image.draggable = false
  return image
}
