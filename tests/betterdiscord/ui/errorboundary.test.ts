import {expect, test} from "bun:test";
import path from "node:path";

test("component error fallbacks preserve their public contract", () => {
    const run = Bun.spawnSync({
        cmd: [process.execPath, "test", path.join(import.meta.dir, "errorboundary-harness.tsx")],
        cwd: path.join(import.meta.dir, "../../.."),
        stdout: "pipe",
        stderr: "pipe"
    });
    expect(run.exitCode, run.stderr.toString()).toBe(0);
});
