import type { SpeechClock } from './output-announcer';

interface Task {
    readonly at: number;
    readonly run: () => void;
}

/** A speech clock for tests that only moves when the test advances it, running what falls due in order. */
export class ManualClock implements SpeechClock {
    #now = 0;
    #tasks: Task[] = [];

    now(): number {
        return this.#now;
    }

    schedule(run: () => void, delayMs: number): () => void {
        const task = { at: this.#now + delayMs, run };
        this.#tasks.push(task);
        return () => {
            this.#tasks = this.#tasks.filter((entry) => entry !== task);
        };
    }

    advance(ms: number): void {
        const target = this.#now + ms;
        for (let next = this.#due(target); next !== undefined; next = this.#due(target)) {
            this.#tasks = this.#tasks.filter((entry) => entry !== next);
            this.#now = next.at;
            next.run();
        }
        this.#now = target;
    }

    #due(target: number): Task | undefined {
        return this.#tasks.filter((task) => task.at <= target).sort((a, b) => a.at - b.at)[0];
    }
}
