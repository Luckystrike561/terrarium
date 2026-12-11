/**
 * omp session files under a server's HOME, written exactly as a running omp
 * writes them, so `godot:check` adopts, works and orphans real agents.
 */
import fs from 'node:fs';
import path from 'node:path';

export class OmpSessions {
  constructor(private readonly home: string) {}

  /** A session in /work/`folder`, its prompt sent, so the agent is busy. */
  start(folder: string): void {
    fs.mkdirSync(path.dirname(this.file(folder)), { recursive: true });
    fs.writeFileSync(
      this.file(folder),
      jsonl(
        { type: 'session', cwd: `/work/${folder}` },
        { type: 'message', message: { role: 'user' } },
      ),
    );
  }

  startTool(folder: string, toolName: string, args: object): void {
    fs.appendFileSync(
      this.file(folder),
      jsonl({
        type: 'custom',
        customType: 'tool_execution_start',
        data: { toolCallId: `${toolName}-${Date.now()}`, toolName, args },
      }),
    );
  }

  endTurn(folder: string): void {
    fs.appendFileSync(
      this.file(folder),
      jsonl({ type: 'message', message: { role: 'assistant', stopReason: 'stop' } }),
    );
  }

  /** Deletes the session's transcript, which orphans its agent. */
  remove(folder: string): void {
    fs.rmSync(this.file(folder));
  }

  private file(folder: string): string {
    return path.join(this.home, '.omp', 'agent', 'sessions', `-work-${folder}`, 'session.jsonl');
  }
}

function jsonl(...records: object[]): string {
  return records.map((record) => `${JSON.stringify(record)}\n`).join('');
}
