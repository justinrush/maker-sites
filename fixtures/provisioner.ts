import type { HostnameProvisioner, HostnameStatus, HostnameTarget } from "../src/contracts";

export class FakeHostnameProvisioner implements HostnameProvisioner {
  private readonly attempts = new Map<string, { siteId: string; index: number }>();

  constructor(private readonly results: readonly HostnameStatus[] = [{ state: "ready" }]) {}

  async provision({ siteId, hostname }: HostnameTarget): Promise<HostnameStatus> {
    const key = hostname.toLowerCase();
    const attempt = this.attempts.get(key) ?? { siteId, index: 0 };
    if (attempt.siteId !== siteId) {
      return { state: "failed", reason: "Hostname is assigned to another site" };
    }

    const result = this.results[attempt.index] ?? { state: "ready" };
    if (result.state !== "ready" && attempt.index < this.results.length - 1) {
      attempt.index += 1;
    }
    this.attempts.set(key, attempt);
    return result;
  }
}
