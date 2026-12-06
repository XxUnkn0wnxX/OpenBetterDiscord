import type {Webpack} from "../types/discord";

export function mapObject<T extends object>(...args: [...modules: any[], mappers: Record<keyof T, Webpack.ExportedOnlyFilter>]): T {
    const mappers = args.pop() as Record<keyof T, Webpack.ExportedOnlyFilter>;
    const modules = args;
    const mapped = Object.create(null) as Partial<T>;
    const mapperKeys = Object.keys(mappers) as Array<keyof T>;

    for (const module of modules) {
        if (!module || (typeof module !== "object" && typeof module !== "function")) continue;

        const moduleKeys = Object.keys(module);

        for (let i = 0; i < moduleKeys.length; i++) {
            const searchKey = moduleKeys[i];
            if (!Object.prototype.hasOwnProperty.call(module, searchKey)) continue;

            let searchValue;
            try {
                searchValue = module[searchKey];
            }
            catch {
                continue;
            }

            for (let j = 0; j < mapperKeys.length; j++) {
                const key = mapperKeys[j];
                if (!Object.prototype.hasOwnProperty.call(mappers, key)) continue;
                if (Object.prototype.hasOwnProperty.call(mapped, key)) continue;

                if ((mappers[key] as (value: any, propertyKey: string) => any)(searchValue, searchKey)) {
                    Object.defineProperty(mapped, key, {
                        get() {
                            try {
                                return module[searchKey];
                            }
                            catch {
                                return undefined;
                            }
                        },
                        set(value) {
                            try {
                                module[searchKey] = value;
                            }
                            catch {/* empty */}
                        },
                        enumerable: true,
                        configurable: false
                    });
                }
            }
        }
    }

    for (let i = 0; i < mapperKeys.length; i++) {
        const key = mapperKeys[i];
        if (!Object.prototype.hasOwnProperty.call(mapped, key)) {
            Object.defineProperty(mapped, key, {
                value: undefined,
                enumerable: true,
                configurable: false
            });
        }
    }

    Object.defineProperty(mapped, Symbol("betterdiscord.mapObject"), {
        value: {modules, mappers},
        configurable: false
    });

    // Maybe switch to a proxy?
    return mapped as T;
}
