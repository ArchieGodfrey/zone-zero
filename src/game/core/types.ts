export interface Point {
  x: number;
  y: number;
}

/** Anything that walks the streets. */
export interface Body extends Point {
  id: number;
  dead: boolean;
}
