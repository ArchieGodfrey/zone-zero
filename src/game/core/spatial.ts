export interface Positioned {
  x: number;
  y: number;
}

export class SpatialHash<T extends Positioned> {
  private readonly bucketSize: number;
  private readonly buckets = new Map<number, T[]>();

  constructor(bucketSize: number) {
    this.bucketSize = bucketSize;
  }

  clear(): void {
    this.buckets.clear();
  }

  insert(item: T): void {
    const key = this.key(Math.floor(item.x / this.bucketSize), Math.floor(item.y / this.bucketSize));
    const bucket = this.buckets.get(key);
    if (bucket) bucket.push(item);
    else this.buckets.set(key, [item]);
  }

  nearest(x: number, y: number, radius: number, accept: (item: T) => boolean = () => true): T | undefined {
    const bs = this.bucketSize;
    let best: T | undefined;
    let bestD2 = radius * radius;
    for (let by = Math.floor((y - radius) / bs); by <= Math.floor((y + radius) / bs); by++) {
      for (let bx = Math.floor((x - radius) / bs); bx <= Math.floor((x + radius) / bs); bx++) {
        const bucket = this.buckets.get(this.key(bx, by));
        if (!bucket) continue;
        for (const item of bucket) {
          const d2 = (item.x - x) ** 2 + (item.y - y) ** 2;
          if (d2 <= bestD2 && accept(item)) {
            best = item;
            bestD2 = d2;
          }
        }
      }
    }
    return best;
  }

  forEachWithin(x: number, y: number, radius: number, fn: (item: T) => void): void {
    const bs = this.bucketSize;
    const r2 = radius * radius;
    for (let by = Math.floor((y - radius) / bs); by <= Math.floor((y + radius) / bs); by++) {
      for (let bx = Math.floor((x - radius) / bs); bx <= Math.floor((x + radius) / bs); bx++) {
        const bucket = this.buckets.get(this.key(bx, by));
        if (!bucket) continue;
        for (const item of bucket) {
          if ((item.x - x) ** 2 + (item.y - y) ** 2 <= r2) fn(item);
        }
      }
    }
  }

  private key(bx: number, by: number): number {
    return (bx + 32768) * 65536 + (by + 32768);
  }
}
