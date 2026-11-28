import type { Factory, Ctx } from "./types.js";

export interface Registration<T> {
  id: string;
  description: string;
  create: Factory<T>;
}

/** A tiny typed registry of provider factories for one pipeline stage. */
export class Registry<T> {
  private items = new Map<string, Registration<T>>();

  constructor(readonly stage: string) {}

  register(id: string, description: string, create: Factory<T>): this {
    if (this.items.has(id)) throw new Error(`${this.stage}: provider "${id}" is already registered`);
    this.items.set(id, { id, description, create });
    return this;
  }

  has(id: string): boolean {
    return this.items.has(id);
  }

  list(): Registration<T>[] {
    return [...this.items.values()];
  }

  create(id: string, options: Record<string, unknown>, ctx: Ctx): T {
    const reg = this.items.get(id);
    if (!reg) {
      const known = [...this.items.keys()].join(", ") || "(none)";
      throw new Error(`Unknown ${this.stage} provider "${id}". Available: ${known}`);
    }
    return reg.create(options, ctx);
  }
}
