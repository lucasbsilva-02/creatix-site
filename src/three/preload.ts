/**
 * Pré-carregamento em fatias (PLAN-v5 §2). Tarefas críticas rodam logo (fatias curtas, para a abertura acompanhar o
 * carregamento); as tardias esperam `criticalReady` e rodam em requestIdleCallback com orçamento de ~8 ms por fatia,
 * na ordem de uso. Cada tarefa pertence a um grupo (o objeto/formação a que serve); `ensure(grupo)` roda as tarefas
 * pendentes do grupo de forma síncrona (nunca bloqueia a navegação: no pior caso é um engasgo pontual).
 */
export interface PreTask {
  id: string;
  group: string;
  critical: boolean;
  /** `sync` = chamada por ensure() (agora, sem esperar): a tarefa não deve aguardar Workers */
  run(sync: boolean): void | Promise<void>;
}

export interface PreStat { id: string; group: string; ms: number; sync: boolean }

export class Preloader {
  readonly stats: PreStat[] = [];
  private queue: PreTask[] = [];
  private doneIds = new Set<string>();
  private running = false;
  private scheduled = false;
  private cancelled = false;
  criticalReady = false;
  allReady = false;
  onCritical: () => void = () => {};
  onAll: () => void = () => {};

  constructor(private budgetMs = 8) {}

  add(task: PreTask) {
    this.queue.push(task);
  }

  private doneGroups = new Set<string>();

  /** Todas as tarefas do grupo terminaram. */
  isReady(group: string) {
    return this.doneGroups.has(group) && !this.queue.some((t) => t.group === group);
  }

  start() {
    this.schedule();
  }

  cancel() {
    this.cancelled = true;
  }

  private schedule() {
    if (this.scheduled || this.cancelled || this.allReady) return;
    this.scheduled = true;
    const go = () => {
      this.scheduled = false;
      void this.slice();
    };
    const critical = this.queue.some((t) => t.critical);
    if (critical) setTimeout(go, 0);
    else if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 1200 });
    else setTimeout(go, 32);
  }

  private async execute(t: PreTask, sync: boolean) {
    const t0 = performance.now();
    await t.run(false);
    this.stats.push({ id: t.id, group: t.group, ms: performance.now() - t0, sync });
    this.doneIds.add(t.id);
    if (!this.queue.some((q) => q.group === t.group)) this.doneGroups.add(t.group);
  }

  private async slice() {
    if (this.running || this.cancelled) return;
    this.running = true;
    const t0 = performance.now();
    while (this.queue.length && !this.cancelled) {
      // críticas primeiro; as tardias só depois de criticalReady
      const i = this.queue.findIndex((t) => t.critical);
      const task = i >= 0 ? this.queue[i] : this.queue[0];
      this.queue.splice(this.queue.indexOf(task), 1);
      await this.execute(task, false);
      this.afterTask();
      if (performance.now() - t0 >= this.budgetMs) break;
    }
    this.running = false;
    if (this.queue.length) this.schedule();
  }

  private afterTask() {
    if (!this.criticalReady && !this.queue.some((t) => t.critical)) {
      this.criticalReady = true;
      this.onCritical();
    }
    if (!this.allReady && !this.queue.length) {
      this.allReady = true;
      this.onAll();
    }
  }

  /** Roda agora (síncrono) as tarefas pendentes do grupo. Tarefas assíncronas pendentes são puladas (já em curso). */
  ensure(group: string) {
    for (const t of this.queue.filter((q) => q.group === group)) {
      this.queue.splice(this.queue.indexOf(t), 1);
      const t0 = performance.now();
      const r = t.run(true);
      if (r && typeof (r as Promise<void>).then === 'function') void (r as Promise<void>);
      this.stats.push({ id: t.id, group: t.group, ms: performance.now() - t0, sync: true });
      this.doneIds.add(t.id);
    }
    this.doneGroups.add(group);
    this.afterTask();
  }
}
