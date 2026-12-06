import { expect, test } from "vitest";

import {
  escapeSystemdValue,
  formatSystemdDropIn,
  getDarwinLaunchDaemonCandidates,
  resolveDaemonEnv,
} from "./daemonEnv.js";

test("resolveDaemonEnv returns empty object when input is null or empty", () => {
  expect(resolveDaemonEnv(null, {})).toStrictEqual({});
  expect(resolveDaemonEnv([], {})).toStrictEqual({});
  expect(resolveDaemonEnv(["", "   ", "# comment"], {})).toStrictEqual({});
});

test("resolveDaemonEnv forwards bare env vars from sourceEnv and warns when missing", () => {
  const warnings: string[] = [];
  const result = resolveDaemonEnv(
    ["GITHUB_TOKEN", "MISSING_VAR", "EMPTY_VAR"],
    { GITHUB_TOKEN: "ghs_secret_123", EMPTY_VAR: "" },
    (msg) => warnings.push(msg),
  );

  expect(result).toStrictEqual({
    GITHUB_TOKEN: "ghs_secret_123",
    EMPTY_VAR: "",
  });
  expect(warnings).toStrictEqual([
    'Skipping daemon-env variable "MISSING_VAR": not set in the step environment.',
  ]);
});

test("resolveDaemonEnv handles KEY=VALUE including equals signs in values", () => {
  const result = resolveDaemonEnv(
    ["NODE_AUTH_TOKEN=tok=with=equals", "PLAIN=hello world", "EMPTY=", "  TRIMMED_KEY  =value"],
    {},
  );

  expect(result).toStrictEqual({
    NODE_AUTH_TOKEN: "tok=with=equals",
    PLAIN: "hello world",
    EMPTY: "",
    TRIMMED_KEY: "value",
  });
});

test("resolveDaemonEnv applies later overrides and strips CR line endings", () => {
  const result = resolveDaemonEnv(["FOO=first\r", "BAR=baz", "FOO"], { FOO: "from-env" });

  expect(result).toStrictEqual({
    FOO: "from-env",
    BAR: "baz",
  });
});

test("resolveDaemonEnv rejects invalid variable names and unsafe values", () => {
  expect(() => resolveDaemonEnv(["1BAD"], {})).toThrow(/Invalid environment variable name/);
  expect(() => resolveDaemonEnv(["BAD-NAME=1"], {})).toThrow(/Invalid environment variable name/);
  expect(() => resolveDaemonEnv(["FOO"], { FOO: "line1\nline2" })).toThrow(
    /NUL and newline characters/,
  );
  expect(() => resolveDaemonEnv(["FOO=bad\0val"], {})).toThrow(/NUL and newline characters/);
});

test("escapeSystemdValue and formatSystemdDropIn escape quotes, backslashes, and percent", () => {
  expect(escapeSystemdValue('a\\b"c%n')).toBe('a\\\\b\\"c%%n');

  const dropIn = formatSystemdDropIn({
    GITHUB_TOKEN: "ghs_abc",
    TRICKY: 'v1\\2"3%p',
  });

  expect(dropIn).toBe(
    [
      "[Service]",
      'Environment="GITHUB_TOKEN=ghs_abc"',
      'Environment="TRICKY=v1\\\\2\\"3%%p"',
      "",
    ].join("\n"),
  );
});

test("getDarwinLaunchDaemonCandidates orders determinate vs upstream candidates", () => {
  expect(getDarwinLaunchDaemonCandidates(true).map((c) => c.label)).toStrictEqual([
    "systems.determinate.nix-daemon",
    "org.nixos.nix-daemon",
  ]);
  expect(getDarwinLaunchDaemonCandidates(false).map((c) => c.label)).toStrictEqual([
    "org.nixos.nix-daemon",
    "systems.determinate.nix-daemon",
  ]);
});
