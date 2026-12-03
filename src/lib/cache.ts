const MAX_ENTRIES = 8

export class DataCache<T> {
  private entries = new Map<string, T>()

  get(key: string): T | undefined {
    return this.entries.get(key)
  }

  set(key: string, value: T) {
    this.entries.delete(key)
    this.entries.set(key, value)
    while (this.entries.size > MAX_ENTRIES) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) break
      this.entries.delete(oldest)
    }
  }
}
