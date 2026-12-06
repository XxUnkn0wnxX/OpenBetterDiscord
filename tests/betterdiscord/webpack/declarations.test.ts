import {describe, expect, test} from "bun:test";
import {getDeclaration} from "../../../src/betterdiscord/webpack/shared";
import {mapObject} from "../../../src/betterdiscord/utils/object";

describe("declaration access", () => {
    test("multiple mapping sources keep live owners, export priority and single-array semantics", () => {
        const first = {shared: 1};
        const second = {shared: 2, extra: 3};
        const bad = Object.defineProperty({}, "bad", {enumerable: true, get() {throw Error("uninitialized");}});
        const mapped = mapObject<{shared: number; extra: number; missing: undefined}>(bad, null, first, undefined, second, {
            shared: value => value === 1 || value === 2,
            extra: value => value === 3,
            missing: () => false
        });
        expect(mapped).toEqual({shared: 1, extra: 3, missing: undefined});
        mapped.shared = 4;
        mapped.extra = 5;
        expect(first.shared).toBe(4);
        expect(second).toEqual({shared: 2, extra: 5});
        const array = [first, second];
        expect(mapObject(array, {owner: value => value === second}).owner).toBe(second);
    });

    test("getDeclaration skips throwing declaration getters", () => {
        const module = {
            declarations: Object.create(null, {
                bad: {
                    enumerable: true,
                    get() {
                        throw new ReferenceError("bad declaration");
                    }
                },
                good: {
                    enumerable: true,
                    get() {
                        return {type: "good"};
                    }
                }
            })
        };

        expect(getDeclaration(module as any, value => value?.type === "good")).toEqual({type: "good"});
    });

    test("mapObject skips throwing declaration getters", () => {
        const module = Object.create(null, {
            bad: {
                enumerable: true,
                get() {
                    throw new ReferenceError("bad declaration");
                }
            },
            good: {
                enumerable: true,
                get() {
                    return {type: "good"};
                }
            }
        });

        const mapped = mapObject<{target: {type: string}; missing: undefined}>(module, {
            target: value => value?.type === "good",
            missing: value => value?.type === "missing"
        });

        expect(mapped.target).toEqual({type: "good"});
        expect(mapped.missing).toBeUndefined();
    });

    test("mapObject returns undefined entries when module is missing", () => {
        const mapped = mapObject<{target: undefined; missing: undefined}>(undefined, {
            target: value => value?.type === "good",
            missing: value => value?.type === "missing"
        });

        expect(mapped.target).toBeUndefined();
        expect(mapped.missing).toBeUndefined();
    });
});
