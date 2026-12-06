const VALID_ENV_VAR_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

export interface LaunchDaemonCandidate {
  label: string;
  plistPath: string;
  sockets: string[];
}

/**
 * Resolve `daemon-env` input lines into concrete key/value environment entries.
 * Each non-blank, non-comment line is either `NAME` (forwarded from `sourceEnv` if set)
 * or `NAME=VALUE`.
 */
export function resolveDaemonEnv(
  lines: string[] | null,
  sourceEnv: NodeJS.ProcessEnv = process.env,
  onWarning?: (message: string) => void,
): Record<string, string> {
  if (!lines) {
    return {};
  }

  const resolved: Record<string, string> = {};

  for (const raw of lines) {
    const line = raw.replace(/\r$/, "");
    const trimmed = line.trim();

    if (trimmed === "" || trimmed.startsWith("#")) {
      continue;
    }

    const eqIndex = line.indexOf("=");
    const name = eqIndex === -1 ? trimmed : line.slice(0, eqIndex).trim();
    if (!VALID_ENV_VAR_NAME.test(name)) {
      throw new Error(`Invalid environment variable name in daemon-env: "${name}"`);
    }

    const value = eqIndex === -1 ? sourceEnv[name] : line.slice(eqIndex + 1);
    if (value === undefined) {
      onWarning?.(`Skipping daemon-env variable "${name}": not set in the step environment.`);
      continue;
    }

    assertValidEnvValue(name, value);
    resolved[name] = value;
  }

  return resolved;
}

function assertValidEnvValue(name: string, value: string): void {
  if (value.includes("\0") || value.includes("\n") || value.includes("\r")) {
    throw new Error(
      `Invalid value for daemon-env variable "${name}": NUL and newline characters are not allowed`,
    );
  }
}

/**
 * Escape a value for a systemd `Environment="KEY=VALUE"` assignment.
 * Escapes backslashes, double quotes, and `%` specifiers per systemd.syntax(7).
 */
export function escapeSystemdValue(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("%", "%%");
}

/** Render a systemd unit drop-in configuring `[Service]` `Environment=` entries. */
export function formatSystemdDropIn(env: Record<string, string>): string {
  const lines = Object.entries(env).map(
    ([key, value]) => `Environment="${key}=${escapeSystemdValue(value)}"`,
  );
  return `[Service]\n${lines.join("\n")}\n`;
}

/** Candidate macOS launchd definitions in preference order for Determinate vs upstream Nix. */
export function getDarwinLaunchDaemonCandidates(determinate: boolean): LaunchDaemonCandidate[] {
  const determinateDaemon: LaunchDaemonCandidate = {
    label: "systems.determinate.nix-daemon",
    plistPath: "/Library/LaunchDaemons/systems.determinate.nix-daemon.plist",
    sockets: ["/var/run/nix-daemon.socket", "/var/run/determinate-nixd.socket"],
  };
  const upstreamDaemon: LaunchDaemonCandidate = {
    label: "org.nixos.nix-daemon",
    plistPath: "/Library/LaunchDaemons/org.nixos.nix-daemon.plist",
    sockets: ["/var/run/nix-daemon.socket"],
  };

  return determinate ? [determinateDaemon, upstreamDaemon] : [upstreamDaemon, determinateDaemon];
}
