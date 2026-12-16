import {expect, test} from "bun:test";
import path from "node:path";
test.each(["addonsettings-page", "theme-settings-page"])("isolated %s lifecycle and content", name => {
    const result = Bun.spawnSync({cmd: [process.execPath, "test", path.join(import.meta.dir, `${name}-harness.tsx`)], cwd: path.join(import.meta.dir, "../../.."), stdout: "pipe", stderr: "pipe"});
    const output = [result.stdout, result.stderr].map(value => new TextDecoder().decode(value)).join("\n");
    expect(result.exitCode, output).toBe(0);
});
