// Never enqueue another snapshot behind an unresponsive peer.
export function stalled(idleMs: number, bufferedBytes: number) {
  return idleMs > 15000 || bufferedBytes > 64000;
}
