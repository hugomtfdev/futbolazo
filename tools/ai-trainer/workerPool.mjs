import os from 'node:os';
import { Worker } from 'node:worker_threads';

/**
 * Pool de worker_threads para paralelizar avaliações do treinador evolutivo.
 * Quando `size <= 1`, executa inline sem abrir threads extras.
 */
export class TrainerWorkerPool {
  constructor(size = Math.max(1, Math.min(os.cpus().length, 8))) {
    this.size = Math.max(1, Math.floor(size));
    this.workers = [];
    this.idle = [];
    this.inFlight = new Map();
    this.queue = [];
    this.nextId = 1;
    this.closed = false;
    this._inlineRunner = null;

    if (this.size > 1) {
      const workerUrl = new URL('./worker.mjs', import.meta.url);
      for (let i = 0; i < this.size; i++) {
        const w = new Worker(workerUrl);
        w.on('message', (msg) => this._onWorkerMessage(w, msg));
        w.on('error', (err) => this._onWorkerError(w, err));
        w.on('exit', (code) => this._onWorkerExit(w, code));
        this.workers.push(w);
        this.idle.push(w);
      }
    }
  }

  async run(task) {
    if (this.closed) {
      throw new Error('TrainerWorkerPool já foi encerrado.');
    }
    if (this.size <= 1) {
      if (!this._inlineRunner) {
        this._inlineRunner = await import('@/engine/sim/headlessRunner');
      }
      if (task.kind === 'match') return this._inlineRunner.runHeadlessMatch(task.payload);
      if (task.kind === 'batch') return this._inlineRunner.runHeadlessBatch(task.payload);
      if (task.kind === 'matchup') return this._inlineRunner.runHeadlessMatchup(task.payload);
      throw new Error(`Tipo de tarefa desconhecido: ${String(task?.kind)}`);
    }

    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.queue.push({ id, task, resolve, reject });
      this._drain();
    });
  }

  _drain() {
    while (this.idle.length > 0 && this.queue.length > 0) {
      const worker = this.idle.pop();
      const job = this.queue.shift();
      this.inFlight.set(worker, job);
      worker.postMessage({ id: job.id, task: job.task });
    }
  }

  _onWorkerMessage(worker, msg) {
    const job = this.inFlight.get(worker);
    if (!job || job.id !== msg.id) return;
    this.inFlight.delete(worker);
    if (!this.closed) {
      this.idle.push(worker);
    }
    if (msg.ok) {
      job.resolve(msg.result);
    } else {
      job.reject(new Error(msg.error ?? 'Falha no worker do treinador'));
    }
    this._drain();
  }

  _onWorkerError(worker, err) {
    const job = this.inFlight.get(worker);
    if (job) {
      this.inFlight.delete(worker);
      job.reject(err);
    }
  }

  _onWorkerExit(worker, code) {
    const job = this.inFlight.get(worker);
    if (job) {
      this.inFlight.delete(worker);
      job.reject(new Error(`Worker encerrou inesperadamente (código ${code})`));
    }
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    while (this.queue.length > 0) {
      const job = this.queue.shift();
      job.reject(new Error('TrainerWorkerPool encerrado.'));
    }
    await Promise.all(this.workers.map((w) => w.terminate()));
    this.workers = [];
    this.idle = [];
    this.inFlight.clear();
  }
}
