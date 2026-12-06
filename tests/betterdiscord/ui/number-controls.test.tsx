import {expect, test} from "bun:test";
import path from "node:path";

test("number controls preserve their behavior in an isolated renderer fixture", () => {
    const run = Bun.spawnSync({
        cmd: [process.execPath, "test", path.join(import.meta.dir, "number-controls-harness.tsx")],
        cwd: path.join(import.meta.dir, "../../.."),
        stdout: "pipe",
        stderr: "pipe"
    });
    expect(run.exitCode, run.stderr.toString()).toBe(0);
});
