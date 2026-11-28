var Seeder = {
    _registry: {},
    _activeStack: [],

    register: function (seederName, definition) {
        if (!seederName || !definition || typeof definition.run !== "function") {
            throw new Error("Invalid seeder registration: " + seederName);
        }
        this._registry[seederName] = definition;
    },

    _normalizeResult: function (rawRes, trackedCounts) {
        var tables = Object.keys(trackedCounts || {});
        var autoItems = tables.map(function (tbl) {
            return { table: tbl, count: trackedCounts[tbl] };
        });

        if (rawRes === null || rawRes === undefined) {
            return autoItems.length === 1 ? autoItems[0] : (autoItems.length > 1 ? autoItems : null);
        }

        if (Array.isArray(rawRes)) {
            var filtered = rawRes.filter(function (v) {
                return v !== null && v !== undefined;
            });
            if (filtered.length === 0) {
                return autoItems.length === 1 ? autoItems[0] : (autoItems.length > 1 ? autoItems : null);
            }
            return filtered;
        }

        if (typeof rawRes === "object") {
            if (rawRes.count === undefined && autoItems.length === 1) {
                rawRes.count = autoItems[0].count;
                if (!rawRes.table) rawRes.table = autoItems[0].table;
            }
            return rawRes;
        }

        return rawRes;
    },

    call: function (seederNames) {
        var list = Array.isArray(seederNames) ? seederNames : [seederNames];
        var results = [];
        var self = this;

        var isRootCall = this._activeStack.length === 0;
        var hasGlobalCreate = isRootCall && typeof create === "function";
        var originalCreate = hasGlobalCreate ? create : null;
        var hasGlobalBulkCreate = isRootCall && typeof bulkCreate === "function";
        var originalBulkCreate = hasGlobalBulkCreate ? bulkCreate : null;

        if (hasGlobalCreate) {
            create = function (sheetName, params) {
                var createRes = originalCreate.apply(this, arguments);
                if (createRes && createRes.status !== false && sheetName && self._activeStack.length > 0) {
                    var activeCounts = self._activeStack[self._activeStack.length - 1];
                    activeCounts[sheetName] = (activeCounts[sheetName] || 0) + 1;
                }
                return createRes;
            };
        }

        if (hasGlobalBulkCreate) {
            bulkCreate = function (sheetName, payloadOrRecords) {
                var bulkRes = originalBulkCreate.apply(this, arguments);
                if (bulkRes && bulkRes.status !== false && sheetName && self._activeStack.length > 0) {
                    var activeCounts = self._activeStack[self._activeStack.length - 1];
                    var inserted = typeof bulkRes.count === "number"
                        ? bulkRes.count
                        : (Array.isArray(bulkRes.data) ? bulkRes.data.length : 0);
                    activeCounts[sheetName] = (activeCounts[sheetName] || 0) + inserted;
                }
                return bulkRes;
            };
        }

        try {
            for (var i = 0; i < list.length; i++) {
                var name = list[i];
                var instance = this._registry[name];
                if (!instance) {
                    throw new Error("Seeder '" + name + "' is not registered.");
                }

                if (typeof instance.call !== "function") {
                    instance.call = function (subSeeders) {
                        return self.call(subSeeders);
                    };
                }

                var trackedCounts = {};
                this._activeStack.push(trackedCounts);

                var rawRes;
                try {
                    Logger.log("Seeding: " + name);
                    rawRes = instance.run();
                    Logger.log("Seeded:  " + name);
                } finally {
                    this._activeStack.pop();
                }

                var normalized = this._normalizeResult(rawRes, trackedCounts);
                results.push({ seeder: name, result: normalized });
            }
        } finally {
            if (hasGlobalCreate) {
                create = originalCreate;
            }
            if (hasGlobalBulkCreate) {
                bulkCreate = originalBulkCreate;
            }
        }

        return results;
    },

    allNames: function () {
        return Object.keys(this._registry);
    }
};

var DatabaseSeeder = {
    order: [],

    run: function () {
        var targetSeeders = this.order.filter(function (name) {
            return Boolean(Seeder._registry[name]);
        });

        Seeder.allNames().forEach(function (name) {
            if (name !== "DatabaseSeeder" && targetSeeders.indexOf(name) === -1) {
                targetSeeders.push(name);
            }
        });

        var results = Seeder.call(targetSeeders);

        if (typeof rebuildAllIndexes === "function") {
            rebuildAllIndexes();
        }

        return JSON.parse(JSON.stringify({ status: true, results: results }));
    }
};

function dbSeed(seederName) {
    if (seederName && seederName !== "DatabaseSeeder") {
        var results = Seeder.call(seederName);
        if (typeof rebuildAllIndexes === "function") {
            rebuildAllIndexes();
        }
        return JSON.parse(JSON.stringify({ status: true, results: results }));
    }

    return DatabaseSeeder.run();
}
