function _modelToSnakeCase(str) {
    return String(str || "")
        .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
        .replace(/[^a-zA-Z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .toLowerCase();
}

function _modelPluralize(singular) {
    if (/[^aeiou]y$/.test(singular)) return singular.replace(/y$/, "ies");
    if (/(s|x|z|ch|sh)$/.test(singular)) return singular + "es";
    return singular + "s";
}

class ModelQueryBuilder {
    constructor(ModelClass) {
        this.ModelClass = ModelClass;
        this._meta = Model.resolve(ModelClass);
        this._filters = {};
        this._postFilters = [];
        this._relationFilters = [];
        this._relations = [];
        this._withPassword = false;
        this._makeVisible = [];
        this._makeHidden = [];
        this._withTrashed = false;
        this._onlyTrashed = false;
        this._sort = null;
        this._groupBy = null;
        this._limit = null;
    }

    where(column, operatorOrValue, value) {
        if (Array.isArray(column)) {
            for (var a = 0; a < column.length; a++) {
                var item = column[a];
                if (Array.isArray(item) && item.length >= 2) {
                    this.where.apply(this, item);
                }
            }
            return this;
        }

        if (column && typeof column === "object") {
            var keys = Object.keys(column);
            for (var i = 0; i < keys.length; i++) {
                this.where(keys[i], column[keys[i]]);
            }
            return this;
        }

        var isRelationCol = String(column || "").indexOf(".") !== -1;

        if (arguments.length === 2) {
            if (!isRelationCol && !Object.prototype.hasOwnProperty.call(this._filters, column)) {
                this._filters[column] = operatorOrValue;
            } else {
                this._postFilters.push({ column: column, operator: "=", value: operatorOrValue });
            }
            return this;
        }

        var op = String(operatorOrValue || "=").trim().toLowerCase();
        var hasExistingFilter = Object.prototype.hasOwnProperty.call(this._filters, column);

        if (!isRelationCol && !hasExistingFilter && (op === "=" || op === "==")) {
            this._filters[column] = value;
        } else if (!isRelationCol && !hasExistingFilter && (op === "!=" || op === "<>" || op === ">" || op === ">=" || op === "<" || op === "<=" || op === "like")) {
            this._filters[column] = { operator: (op === "<>" ? "!=" : op.toUpperCase()), value: value };
        } else {
            this._postFilters.push({ column: column, operator: op === "==" ? "=" : op, value: value });
        }
        return this;
    }

    whereIn(column, values) {
        this._postFilters.push({
            column: column,
            operator: "in",
            value: Array.isArray(values) ? values : [values]
        });
        return this;
    }

    whereNull(column) {
        this._postFilters.push({ column: column, operator: "null" });
        return this;
    }

    whereNotNull(column) {
        this._postFilters.push({ column: column, operator: "notnull" });
        return this;
    }

    has(relation, operator, count) {
        var rel = String(relation || "").trim();
        if (!rel) return this;
        var op = operator !== undefined && operator !== null && operator !== "" ? String(operator).trim() : ">=";
        var targetCount = count !== undefined && count !== null ? Number(count) : 1;
        if (isNaN(targetCount)) targetCount = 1;
        this._validateRelations([rel]);
        this._relationFilters.push({
            relation: rel,
            callback: null,
            operator: op,
            count: targetCount
        });
        return this;
    }

    doesntHave(relation) {
        return this.has(relation, "<", 1);
    }

    whereHas(relation, callback, operator, count) {
        var rel = String(relation || "").trim();
        if (!rel) return this;
        var cb = typeof callback === "function" ? callback : null;
        var op = operator !== undefined && operator !== null && operator !== "" ? String(operator).trim() : ">=";
        var targetCount = count !== undefined && count !== null ? Number(count) : 1;
        if (isNaN(targetCount)) targetCount = 1;
        this._validateRelations([rel]);
        this._relationFilters.push({
            relation: rel,
            callback: cb,
            operator: op,
            count: targetCount
        });
        return this;
    }

    whereDoesntHave(relation, callback) {
        return this.whereHas(relation, callback, "<", 1);
    }

    with(relations) {
        var list = Array.isArray(relations)
            ? relations
            : Array.prototype.slice.call(arguments);

        for (var i = 0; i < list.length; i++) {
            var item = list[i];
            if (Array.isArray(item)) {
                this.with(item);
            } else if (typeof item === "string" && item.trim() !== "") {
                var parts = item.split(",");
                for (var j = 0; j < parts.length; j++) {
                    var rel = parts[j].trim();
                    if (rel && this._relations.indexOf(rel) === -1) {
                        this._relations.push(rel);
                    }
                }
            }
        }
        return this;
    }

    withPassword() {
        this._withPassword = true;
        return this;
    }

    makeVisible(fields) {
        var list = Array.isArray(fields)
            ? fields
            : Array.prototype.slice.call(arguments);

        for (var i = 0; i < list.length; i++) {
            if (Array.isArray(list[i])) {
                this.makeVisible(list[i]);
            } else {
                var field = String(list[i] || "").trim();
                if (field && this._makeVisible.indexOf(field) === -1) {
                    this._makeVisible.push(field);
                }
            }
        }
        return this;
    }

    withHidden(fields) {
        return this.makeVisible.apply(this, arguments);
    }

    makeHidden(fields) {
        var list = Array.isArray(fields)
            ? fields
            : Array.prototype.slice.call(arguments);

        for (var i = 0; i < list.length; i++) {
            if (Array.isArray(list[i])) {
                this.makeHidden(list[i]);
            } else {
                var field = String(list[i] || "").trim();
                if (field && this._makeHidden.indexOf(field) === -1) {
                    this._makeHidden.push(field);
                }
            }
        }
        return this;
    }

    withTrashed() {
        this._withTrashed = true;
        return this;
    }

    onlyTrashed() {
        this._onlyTrashed = true;
        return this;
    }

    orderBy(column, direction) {
        var dir = String(direction || "asc").trim().toLowerCase();
        this._sort = (dir === "desc" ? "-" : "") + String(column).trim();
        return this;
    }

    latest(column) {
        return this.orderBy(column || "created_at", "desc");
    }

    oldest(column) {
        return this.orderBy(column || "created_at", "asc");
    }

    groupBy(column) {
        this._groupBy = column;
        return this;
    }

    limit(count) {
        var parsed = parseInt(count, 10);
        if (!isNaN(parsed) && parsed > 0) {
            this._limit = parsed;
        }
        return this;
    }

    take(count) {
        return this.limit(count);
    }

    _collectPostFilterRelations() {
        var paths = [];
        for (var i = 0; i < this._postFilters.length; i++) {
            var col = String(this._postFilters[i].column || "");
            if (col.indexOf(".") !== -1) {
                var relPath = col.split(".").slice(0, -1).join(".");
                if (relPath && paths.indexOf(relPath) === -1) {
                    paths.push(relPath);
                }
            }
        }
        for (var j = 0; j < this._relationFilters.length; j++) {
            var rel = String(this._relationFilters[j].relation || "").trim();
            if (rel && paths.indexOf(rel) === -1) {
                paths.push(rel);
            }
        }
        return paths;
    }

    _validateRelations(relations) {
        if (!Array.isArray(relations)) return;

        for (var i = 0; i < relations.length; i++) {
            var path = String(relations[i] || "").trim();
            if (!path || path === "*" || path === "auto" || path === "none") continue;

            var segments = path.split(".");
            var currentClass = this.ModelClass;

            for (var s = 0; s < segments.length; s++) {
                var relName = segments[s].trim();
                var descriptor = Model.getRelation(currentClass, relName);
                if (!descriptor) {
                    throw new Error(
                        "Call to undefined relationship [" + relName + "] on model [" + currentClass.name + "]."
                    );
                }
                var nextMeta = Model.resolve(descriptor.relatedModel);
                if (!nextMeta || !nextMeta.modelClass) break;
                currentClass = nextMeta.modelClass;
            }
        }
    }

    _resolveRelationsOption(explicitWith) {
        var postFilterRels = this._collectPostFilterRelations();

        if (this._relations.length > 0 || postFilterRels.length > 0) {
            this._validateRelations(this._relations);
            this._validateRelations(postFilterRels);

            if (explicitWith === "*" || explicitWith === "auto" ||
                this._relations.indexOf("*") !== -1 || this._relations.indexOf("auto") !== -1) {
                return "*";
            }

            var merged = [];
            if (Array.isArray(explicitWith)) {
                merged = explicitWith.slice();
            } else if (typeof explicitWith === "string" && explicitWith !== "" && explicitWith !== "none") {
                merged = explicitWith.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
            } else if (explicitWith === undefined || explicitWith === null || explicitWith === "") {
                var metaDefault = this._meta || Model.resolve(this.ModelClass);
                if (metaDefault && Array.isArray(metaDefault.defaultWith) && metaDefault.defaultWith.length > 0) {
                    merged = metaDefault.defaultWith.slice();
                }
            }

            for (var i = 0; i < this._relations.length; i++) {
                if (merged.indexOf(this._relations[i]) === -1) {
                    merged.push(this._relations[i]);
                }
            }
            for (var p = 0; p < postFilterRels.length; p++) {
                if (merged.indexOf(postFilterRels[p]) === -1) {
                    merged.push(postFilterRels[p]);
                }
            }

            this._validateRelations(merged);
            return merged;
        }

        if (explicitWith !== undefined && explicitWith !== null && explicitWith !== "") {
            var explicitList = Array.isArray(explicitWith)
                ? explicitWith
                : String(explicitWith).split(",").map(function (s) { return s.trim(); }).filter(Boolean);
            this._validateRelations(explicitList);
            return explicitWith;
        }

        var meta = this._meta || Model.resolve(this.ModelClass);
        if (meta && Array.isArray(meta.defaultWith) && meta.defaultWith.length > 0) {
            this._validateRelations(meta.defaultWith);
            return meta.defaultWith;
        }
        return "none";
    }

    _fillMissingRelations(records, TargetClass, withOption) {
        if (!records || !TargetClass || !withOption || withOption === "none") return;

        var list = Array.isArray(records) ? records : [records];
        if (list.length === 0) return;

        var paths = [];
        if (withOption === "*" || withOption === "auto") {
            paths = Object.keys(Model.getAllRelations(TargetClass));
        } else if (Array.isArray(withOption)) {
            paths = withOption.slice();
        } else if (typeof withOption === "string") {
            paths = withOption.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
        }

        if (paths.length === 0) return;

        var grouped = {};
        var topKeys = [];
        for (var i = 0; i < paths.length; i++) {
            var path = String(paths[i] || "").trim();
            if (!path || path === "*" || path === "auto" || path === "none") continue;

            var dotIdx = path.indexOf(".");
            var head = dotIdx === -1 ? path : path.slice(0, dotIdx).trim();
            var tail = dotIdx === -1 ? "" : path.slice(dotIdx + 1).trim();

            if (!grouped[head]) {
                grouped[head] = [];
                topKeys.push(head);
            }
            if (tail && grouped[head].indexOf(tail) === -1) {
                grouped[head].push(tail);
            }
        }

        for (var k = 0; k < topKeys.length; k++) {
            var relName = topKeys[k];
            var desc = Model.getRelation(TargetClass, relName);
            if (!desc) continue;

            var isCollection = desc.type === "hasMany" || desc.type === "belongsToMany";
            var subPaths = grouped[relName];
            var childMeta = subPaths.length > 0 ? Model.resolve(desc.relatedModel) : null;

            for (var r = 0; r < list.length; r++) {
                var row = list[r];
                if (!row || typeof row !== "object") continue;

                if (row[relName] === undefined) {
                    row[relName] = isCollection ? [] : null;
                }

                if (subPaths.length > 0 && row[relName] !== null && childMeta && childMeta.modelClass) {
                    this._fillMissingRelations(row[relName], childMeta.modelClass, subPaths);
                }
            }
        }
    }

    _buildReadFilters(extra) {
        var queryFilters = Object.assign({}, this._filters, extra || {});
        queryFilters.with = this._resolveRelationsOption(queryFilters.with);

        if (this._sort && !queryFilters.sort) queryFilters.sort = this._sort;
        if (this._groupBy && !queryFilters.group_by) queryFilters.group_by = this._groupBy;
        if (this._withTrashed) queryFilters.with_trashed = true;
        if (this._onlyTrashed) queryFilters.only_trashed = true;

        if (this._withPassword || this._makeVisible.indexOf("password") !== -1 || this._makeVisible.indexOf("*") !== -1) {
            queryFilters.with_password = true;
        }
        if (this._makeVisible.length > 0) {
            queryFilters.make_visible = this._makeVisible.slice();
        }
        if (this._makeHidden.length > 0) {
            queryFilters.make_hidden = this._makeHidden.slice();
        }

        return queryFilters;
    }

    _resolveAttribute(row, column) {
        if (!row || typeof row !== "object") return undefined;
        if (Object.prototype.hasOwnProperty.call(row, column)) {
            return row[column];
        }
        if (String(column).indexOf(".") === -1) {
            return undefined;
        }
        var parts = String(column).split(".");
        var current = row;
        for (var i = 0; i < parts.length; i++) {
            if (current === null || current === undefined || typeof current !== "object") {
                return undefined;
            }
            current = current[parts[i]];
        }
        return current;
    }

    _compareValues(a, b) {
        if (a === null || a === undefined || a === "") return null;
        if (b === null || b === undefined || b === "") return null;

        var numericPattern = /^-?\d+(?:\.\d+)?$/;
        var strRawA = String(a).trim();
        var strRawB = String(b).trim();
        if (numericPattern.test(strRawA) && numericPattern.test(strRawB)) {
            return Number(strRawA) - Number(strRawB);
        }

        var parseDt = function (v) {
            if (typeof parseDateValue === "function") return parseDateValue(v);
            if (v instanceof Date && !isNaN(v.getTime())) return v.getTime();
            if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v.trim())) {
                var d = new Date(v.trim());
                if (!isNaN(d.getTime())) return d.getTime();
            }
            return null;
        };
        var dateA = parseDt(a);
        var dateB = parseDt(b);
        if (dateA !== null && dateB !== null) {
            return dateA - dateB;
        }

        var strA = String(a);
        var strB = String(b);
        return strA < strB ? -1 : (strA > strB ? 1 : 0);
    }

    _matchesPostFilters(row) {
        for (var i = 0; i < this._postFilters.length; i++) {
            var cond = this._postFilters[i];
            var val = this._resolveAttribute(row, cond.column);
            var target = cond.value;

            switch (cond.operator) {
                case "=":
                    if (String(val) !== String(target)) return false;
                    break;
                case "!=":
                case "<>":
                    if (String(val) === String(target)) return false;
                    break;
                case ">": {
                    var cmpGt = this._compareValues(val, target);
                    if (cmpGt === null || !(cmpGt > 0)) return false;
                    break;
                }
                case ">=": {
                    var cmpGte = this._compareValues(val, target);
                    if (cmpGte === null || !(cmpGte >= 0)) return false;
                    break;
                }
                case "<": {
                    var cmpLt = this._compareValues(val, target);
                    if (cmpLt === null || !(cmpLt < 0)) return false;
                    break;
                }
                case "<=": {
                    var cmpLte = this._compareValues(val, target);
                    if (cmpLte === null || !(cmpLte <= 0)) return false;
                    break;
                }
                case "like": {
                    var needle = String(target || "").replace(/^%|%$/g, "").toLowerCase();
                    if (String(val || "").toLowerCase().indexOf(needle) === -1) return false;
                    break;
                }
                case "in": {
                    var found = false;
                    for (var k = 0; k < target.length; k++) {
                        if (String(target[k]) === String(val)) {
                            found = true;
                            break;
                        }
                    }
                    if (!found) return false;
                    break;
                }
                case "null":
                    if (val !== null && val !== undefined && val !== "") return false;
                    break;
                case "notnull":
                    if (val === null || val === undefined || val === "") return false;
                    break;
            }
        }
        return true;
    }

    _resolveRelationTargetClass(relationPath) {
        var segments = String(relationPath || "").split(".").map(function (s) { return s.trim(); }).filter(Boolean);
        var currentClass = this.ModelClass;
        for (var s = 0; s < segments.length; s++) {
            var descriptor = Model.getRelation(currentClass, segments[s]);
            if (!descriptor) return null;
            var nextMeta = Model.resolve(descriptor.relatedModel);
            if (!nextMeta || !nextMeta.modelClass) return null;
            currentClass = nextMeta.modelClass;
        }
        return currentClass;
    }

    _collectRelatedRecords(row, relationPath) {
        var segments = String(relationPath || "").split(".").map(function (s) { return s.trim(); }).filter(Boolean);
        var current = [row];
        for (var s = 0; s < segments.length; s++) {
            var seg = segments[s];
            var next = [];
            for (var i = 0; i < current.length; i++) {
                var node = current[i];
                if (!node || typeof node !== "object") continue;
                var val = node[seg];
                if (val === null || val === undefined) continue;
                if (Array.isArray(val)) {
                    for (var a = 0; a < val.length; a++) {
                        if (val[a] && typeof val[a] === "object" && Object.keys(val[a]).length > 0) {
                            next.push(val[a]);
                        }
                    }
                } else if (typeof val === "object" && Object.keys(val).length > 0) {
                    next.push(val);
                }
            }
            current = next;
            if (current.length === 0) break;
        }
        return current;
    }

    _compareCount(actual, operator, expected) {
        switch (operator) {
            case "=":
            case "==":
                return actual === expected;
            case "!=":
            case "<>":
                return actual !== expected;
            case ">":
                return actual > expected;
            case ">=":
                return actual >= expected;
            case "<":
                return actual < expected;
            case "<=":
                return actual <= expected;
            default:
                return actual >= expected;
        }
    }

    _matchesConditionList(row, conditions) {
        if (!Array.isArray(conditions) || conditions.length === 0) return true;
        for (var i = 0; i < conditions.length; i++) {
            var cond = conditions[i];
            var val = this._resolveAttribute(row, cond.column);
            var target = cond.value;
            switch (cond.operator) {
                case "=":
                    if (String(val) !== String(target)) return false;
                    break;
                case "!=":
                case "<>":
                    if (String(val) === String(target)) return false;
                    break;
                case ">": {
                    var cmpGt = this._compareValues(val, target);
                    if (cmpGt === null || !(cmpGt > 0)) return false;
                    break;
                }
                case ">=": {
                    var cmpGte = this._compareValues(val, target);
                    if (cmpGte === null || !(cmpGte >= 0)) return false;
                    break;
                }
                case "<": {
                    var cmpLt = this._compareValues(val, target);
                    if (cmpLt === null || !(cmpLt < 0)) return false;
                    break;
                }
                case "<=": {
                    var cmpLte = this._compareValues(val, target);
                    if (cmpLte === null || !(cmpLte <= 0)) return false;
                    break;
                }
                case "like": {
                    var needle = String(target || "").replace(/^%|%$/g, "").toLowerCase();
                    if (String(val || "").toLowerCase().indexOf(needle) === -1) return false;
                    break;
                }
                case "in": {
                    var found = false;
                    for (var k = 0; k < target.length; k++) {
                        if (String(target[k]) === String(val)) {
                            found = true;
                            break;
                        }
                    }
                    if (!found) return false;
                    break;
                }
                case "null":
                    if (val !== null && val !== undefined && val !== "") return false;
                    break;
                case "notnull":
                    if (val === null || val === undefined || val === "") return false;
                    break;
            }
        }
        return true;
    }

    _extractDirectConditionsFromFilters(filters) {
        var list = [];
        if (!filters || typeof filters !== "object") return list;
        var keys = Object.keys(filters);
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            if (k === "with" || k === "page" || k === "per_page" || k === "start" || k === "length" || k === "sort" || k === "group_by" || k === "with_trashed" || k === "only_trashed" || k === "with_password" || k === "make_visible" || k === "make_hidden") continue;
            var v = filters[k];
            if (v && typeof v === "object" && !Array.isArray(v)) {
                var ops = Object.keys(v);
                for (var j = 0; j < ops.length; j++) {
                    list.push({ column: k, operator: ops[j], value: v[ops[j]] });
                }
            } else {
                list.push({ column: k, operator: "=", value: v });
            }
        }
        return list;
    }

    _matchesRelationFilters(row) {
        for (var i = 0; i < this._relationFilters.length; i++) {
            var rule = this._relationFilters[i];
            var relatedItems = this._collectRelatedRecords(row, rule.relation);
            var matchedCount = 0;

            if (!rule.callback) {
                matchedCount = relatedItems.length;
            } else {
                var targetClass = this._resolveRelationTargetClass(rule.relation);
                if (!targetClass) return false;
                var subQuery = new ModelQueryBuilder(targetClass);
                rule.callback(subQuery);
                var subDirectConds = this._extractDirectConditionsFromFilters(subQuery._filters);

                for (var r = 0; r < relatedItems.length; r++) {
                    var item = relatedItems[r];
                    if (
                        subQuery._matchesConditionList(item, subDirectConds) &&
                        subQuery._matchesPostFilters(item) &&
                        subQuery._matchesRelationFilters(item)
                    ) {
                        matchedCount++;
                    }
                }
            }

            if (!this._compareCount(matchedCount, rule.operator, rule.count)) {
                return false;
            }
        }
        return true;
    }

    _matchesAllPostConditions(row) {
        return this._matchesPostFilters(row) && this._matchesRelationFilters(row);
    }

    _filterGroupedRowsByRelations(rows) {
        if (this._relationFilters.length === 0) return rows;
        var out = [];
        for (var i = 0; i < rows.length; i++) {
            var grp = rows[i];
            if (grp && Array.isArray(grp.items)) {
                var kept = [];
                for (var j = 0; j < grp.items.length; j++) {
                    if (this._matchesRelationFilters(grp.items[j])) {
                        kept.push(grp.items[j]);
                    }
                }
                if (kept.length > 0) {
                    out.push(Object.assign({}, grp, { items: kept }));
                }
            } else if (this._matchesRelationFilters(grp)) {
                out.push(grp);
            }
        }
        return out;
    }

    datatable(requestOrParams) {
        Model.resolve(this.ModelClass);
        var table = this.ModelClass.getTable();

        var rawInput = {};
        if (requestOrParams && typeof requestOrParams === "object") {
            if (typeof requestOrParams.all === "function") {
                rawInput = Object.assign({}, requestOrParams.params || {}, requestOrParams.all());
            } else if (requestOrParams.params && typeof requestOrParams.params === "object") {
                rawInput = Object.assign({}, requestOrParams.params);
            } else {
                rawInput = Object.assign({}, requestOrParams);
            }
        }

        var queryFilters = Object.assign({}, rawInput, this._filters);
        var resolvedWith = this._resolveRelationsOption(queryFilters.with);
        queryFilters.with = resolvedWith;

        if (this._groupBy && !queryFilters.group_by) {
            queryFilters.group_by = this._groupBy;
        }
        if (this._withTrashed) {
            queryFilters.with_trashed = true;
        }
        if (this._onlyTrashed) {
            queryFilters.only_trashed = true;
        }
        if (this._withPassword || this._makeVisible.indexOf("password") !== -1 || this._makeVisible.indexOf("*") !== -1) {
            queryFilters.with_password = true;
        }
        if (this._makeVisible.length > 0) {
            queryFilters.make_visible = this._makeVisible.slice();
        }
        if (this._makeHidden.length > 0) {
            queryFilters.make_hidden = this._makeHidden.slice();
        }

        var hasDtOrder = Array.isArray(queryFilters.order) && queryFilters.order.length > 0;
        if (!hasDtOrder) {
            var qKeys = Object.keys(queryFilters);
            for (var k = 0; k < qKeys.length; k++) {
                if (/^order\[\d+\]\[(column|dir|name)\]$/.test(qKeys[k])) {
                    hasDtOrder = true;
                    break;
                }
            }
        }

        var sortToApply = (!hasDtOrder && !queryFilters.sort) ? this._sort : null;
        var hasPostFilters = (this._postFilters.length > 0 && !queryFilters.group_by) || this._relationFilters.length > 0;

        if (!hasPostFilters) {
            var res = read(table, queryFilters, null, null, sortToApply);
            if (!res || !res.status) {
                return res;
            }
            if (!queryFilters.group_by && Array.isArray(res.data)) {
                this._fillMissingRelations(res.data, this.ModelClass, resolvedWith);
            }
            if (res.draw === undefined) {
                res.draw = parseInt(rawInput.draw, 10) || 0;
            }
            return res;
        }

        var unpagedFilters = Object.assign({}, queryFilters);
        delete unpagedFilters.start;
        delete unpagedFilters.length;
        delete unpagedFilters.page;
        delete unpagedFilters.per_page;

        var unpagedRes = read(table, unpagedFilters, null, null, sortToApply);
        if (!unpagedRes || !unpagedRes.status) {
            return unpagedRes;
        }

        var allRows = Array.isArray(unpagedRes.data) ? unpagedRes.data : [];
        this._fillMissingRelations(allRows, this.ModelClass, resolvedWith);

        var filtered = [];
        if (queryFilters.group_by) {
            filtered = this._filterGroupedRowsByRelations(allRows);
        } else {
            for (var i = 0; i < allRows.length; i++) {
                if (this._matchesAllPostConditions(allRows[i])) {
                    filtered.push(allRows[i]);
                }
            }
        }

        var filteredTotal = filtered.length;
        var start = parseInt(rawInput.start, 10);
        var length = parseInt(rawInput.length, 10);
        var hasStartLength = !isNaN(start) || !isNaN(length);

        var pagedData;
        var metaPg = 1;
        var metaPer = filteredTotal;
        var metaOffset = 0;

        if (hasStartLength) {
            metaOffset = !isNaN(start) && start >= 0 ? start : 0;
            if (!isNaN(length) && length > 0) {
                metaPer = length;
                metaPg = Math.floor(metaOffset / metaPer) + 1;
                pagedData = filtered.slice(metaOffset, metaOffset + metaPer);
            } else if (length === -1) {
                pagedData = filtered.slice(metaOffset);
                metaPer = pagedData.length;
            } else {
                metaPer = 10;
                metaPg = Math.floor(metaOffset / metaPer) + 1;
                pagedData = filtered.slice(metaOffset, metaOffset + metaPer);
            }
        } else if (rawInput.page !== undefined || rawInput.per_page !== undefined) {
            metaPg = Math.max(1, parseInt(rawInput.page, 10) || 1);
            metaPer = Math.max(1, parseInt(rawInput.per_page, 10) || 15);
            metaOffset = (metaPg - 1) * metaPer;
            pagedData = filtered.slice(metaOffset, metaOffset + metaPer);
        } else {
            pagedData = filtered;
        }

        var metaLast = metaPer > 0 ? Math.max(1, Math.ceil(filteredTotal / metaPer)) : 1;
        unpagedRes.data = pagedData;
        unpagedRes.recordsFiltered = filteredTotal;
        if (unpagedRes.meta) {
            unpagedRes.meta.total = filteredTotal;
            unpagedRes.meta.current_page = metaPg;
            unpagedRes.meta.last_page = metaLast;
            unpagedRes.meta.per_page = metaPer;
            unpagedRes.meta.from = filteredTotal === 0 || pagedData.length === 0 ? null : metaOffset + 1;
            unpagedRes.meta.to = filteredTotal === 0 || pagedData.length === 0 ? null : metaOffset + pagedData.length;
            unpagedRes.meta.has_more_pages = metaPg < metaLast;
        }

        if (unpagedRes.draw === undefined) {
            unpagedRes.draw = parseInt(rawInput.draw, 10) || 0;
        }

        return unpagedRes;
    }

    get() {
        Model.resolve(this.ModelClass);
        var table = this.ModelClass.getTable();
        var filters = this._buildReadFilters();
        var canUseNativeLimit = this._postFilters.length === 0 && this._relationFilters.length === 0 && this._limit !== null && !this._groupBy;
        var res = canUseNativeLimit
            ? read(table, filters, 1, this._limit, this._sort)
            : read(table, filters, null, null, this._sort);

        var rows = (res && res.status && Array.isArray(res.data)) ? res.data : [];
        if (!this._groupBy) {
            this._fillMissingRelations(rows, this.ModelClass, filters.with);
        }

        if ((this._postFilters.length > 0 || this._relationFilters.length > 0) && !this._groupBy) {
            var filtered = [];
            for (var i = 0; i < rows.length; i++) {
                if (this._matchesAllPostConditions(rows[i])) {
                    filtered.push(rows[i]);
                }
            }
            rows = filtered;
        } else if (this._relationFilters.length > 0 && this._groupBy) {
            rows = this._filterGroupedRowsByRelations(rows);
        }

        if (this._limit !== null && rows.length > this._limit) {
            rows = rows.slice(0, this._limit);
        }

        return this.ModelClass.hydrateMany(rows);
    }

    first() {
        var prevLimit = this._limit;
        this._limit = 1;
        try {
            var items = this.get();
            return items.length > 0 ? items[0] : null;
        } finally {
            this._limit = prevLimit;
        }
    }

    find(id) {
        if (id === null || id === undefined || id === "") return null;
        Model.resolve(this.ModelClass);
        var pk = this.ModelClass.getPrimaryKey();
        var hasExtraConditions = Object.keys(this._filters).length > 0 ||
            this._postFilters.length > 0 ||
            Boolean(this._groupBy);

        if (hasExtraConditions) {
            return this.where(pk, id).first();
        }

        var mergedWith = this._resolveRelationsOption(undefined);
        var record = find(this.ModelClass.getTable(), id, {
            with: mergedWith,
            with_trashed: this._withTrashed,
            only_trashed: this._onlyTrashed,
            with_password: this._withPassword || this._makeVisible.indexOf("password") !== -1 || this._makeVisible.indexOf("*") !== -1,
            make_visible: this._makeVisible.slice(),
            make_hidden: this._makeHidden.slice()
        });

        if (record && typeof record === "object") {
            this._fillMissingRelations(record, this.ModelClass, mergedWith);
        }

        return this.ModelClass.hydrate(record);
    }

    paginate(perPage, page) {
        Model.resolve(this.ModelClass);
        var table = this.ModelClass.getTable();
        var per = parseInt(perPage, 10) || 15;
        var pg = parseInt(page, 10) || 1;
        var hasPostFilters = (this._postFilters.length > 0 && !this._groupBy) || this._relationFilters.length > 0;

        if (!hasPostFilters) {
            var pagedFilters = this._buildReadFilters({ page: pg, per_page: per });
            var pagedRes = read(table, pagedFilters, pg, per, this._sort);
            if (pagedRes && pagedRes.status && !this._groupBy && Array.isArray(pagedRes.data)) {
                this._fillMissingRelations(pagedRes.data, this.ModelClass, pagedFilters.with);
            }
            return pagedRes;
        }

        var unpagedFilters = this._buildReadFilters();
        delete unpagedFilters.page;
        delete unpagedFilters.per_page;

        var res = read(table, unpagedFilters, null, null, this._sort);
        if (!res || !res.status) {
            return res;
        }

        var allRows = Array.isArray(res.data) ? res.data : [];
        this._fillMissingRelations(allRows, this.ModelClass, unpagedFilters.with);

        var filtered = [];
        if (this._groupBy) {
            filtered = this._filterGroupedRowsByRelations(allRows);
        } else {
            for (var i = 0; i < allRows.length; i++) {
                if (this._matchesAllPostConditions(allRows[i])) {
                    filtered.push(allRows[i]);
                }
            }
        }

        var total = filtered.length;
        var lastPage = Math.max(1, Math.ceil(total / per));
        var offset = (pg - 1) * per;
        var pagedData = filtered.slice(offset, offset + per);

        res.data = pagedData;
        res.recordsTotal = total;
        res.recordsFiltered = total;
        res.meta = {
            current_page: pg,
            last_page: lastPage,
            per_page: per,
            total: total,
            from: total === 0 || pagedData.length === 0 ? null : offset + 1,
            to: total === 0 || pagedData.length === 0 ? null : offset + pagedData.length,
            has_more_pages: pg < lastPage
        };

        return res;
    }

    count() {
        return this.get().length;
    }

    exists() {
        return this.first() !== null;
    }
}

class Model {
    constructor() {
        this.table = null;
        this.primaryKey = "id";
        this.timestamps = undefined;
        this.softDeletes = undefined;
        this.fillable = undefined;
        this.guarded = undefined;
        this.hidden = [];
        this.casts = {};
    }

    hasOne(RelatedModel, foreignKey, localKey) {
        var ownerClass = this.constructor;
        var fk = foreignKey || (_modelToSnakeCase(ownerClass.name) + "_id");
        return Model._buildRelationDescriptor("hasOne", ownerClass, RelatedModel, {
            foreignKey: fk,
            localKey: localKey || ownerClass.getPrimaryKey()
        });
    }

    hasMany(RelatedModel, foreignKey, localKey) {
        var ownerClass = this.constructor;
        var fk = foreignKey || (_modelToSnakeCase(ownerClass.name) + "_id");
        return Model._buildRelationDescriptor("hasMany", ownerClass, RelatedModel, {
            foreignKey: fk,
            localKey: localKey || ownerClass.getPrimaryKey()
        });
    }

    belongsTo(RelatedModel, foreignKey, ownerKey) {
        var ownerClass = this.constructor;
        var relInfo = Model._normalizeRelatedRef(RelatedModel);
        var fk = foreignKey || (_modelToSnakeCase(relInfo.name) + "_id");
        var defaultOwnerKey = (relInfo.meta && relInfo.meta.primaryKey) ? relInfo.meta.primaryKey : "id";
        return Model._buildRelationDescriptor("belongsTo", ownerClass, RelatedModel, {
            foreignKey: fk,
            ownerKey: ownerKey || defaultOwnerKey
        });
    }

    belongsToMany(RelatedModel, pivotTable, foreignPivotKey, relatedPivotKey, parentKey, relatedKey) {
        var ownerClass = this.constructor;
        var relInfo = Model._normalizeRelatedRef(RelatedModel);
        var ownerSnake = _modelToSnakeCase(ownerClass.name);
        var relSnake = _modelToSnakeCase(relInfo.name);
        var defaultPivot = [ownerSnake, relSnake].sort().join("_");
        var defaultRelatedKey = (relInfo.meta && relInfo.meta.primaryKey) ? relInfo.meta.primaryKey : "id";

        return Model._buildRelationDescriptor("belongsToMany", ownerClass, RelatedModel, {
            pivotTable: pivotTable || defaultPivot,
            foreignPivotKey: foreignPivotKey || (ownerSnake + "_id"),
            relatedPivotKey: relatedPivotKey || (relSnake + "_id"),
            parentKey: parentKey || ownerClass.getPrimaryKey(),
            relatedKey: relatedKey || defaultRelatedKey
        });
    }

    static getTable() {
        var meta = Model.resolve(this);
        if (meta && meta.table) return String(meta.table);
        var inst = new this();
        if (inst.table) return String(inst.table);
        return _modelPluralize(_modelToSnakeCase(this.name));
    }

    static getPrimaryKey() {
        var meta = Model.resolve(this);
        if (meta && meta.primaryKey) return String(meta.primaryKey);
        var inst = new this();
        return inst.primaryKey || "id";
    }

    static query() {
        Model.resolve(this);
        return new ModelQueryBuilder(this);
    }

    static where(column, operatorOrValue, value) {
        var qb = this.query();
        return qb.where.apply(qb, arguments);
    }

    static whereIn(column, values) {
        return this.query().whereIn(column, values);
    }

    static whereNull(column) {
        return this.query().whereNull(column);
    }

    static whereNotNull(column) {
        return this.query().whereNotNull(column);
    }

    static has(relation, operator, count) {
        return this.query().has(relation, operator, count);
    }

    static doesntHave(relation) {
        return this.query().doesntHave(relation);
    }

    static whereHas(relation, callback, operator, count) {
        return this.query().whereHas(relation, callback, operator, count);
    }

    static whereDoesntHave(relation, callback) {
        return this.query().whereDoesntHave(relation, callback);
    }

    static with(relations) {
        var qb = this.query();
        return qb.with.apply(qb, arguments);
    }

    static withPassword() {
        return this.query().withPassword();
    }

    static makeVisible(fields) {
        var qb = this.query();
        return qb.makeVisible.apply(qb, arguments);
    }

    static withHidden(fields) {
        return this.query().withHidden.apply(qb, arguments);
    }

    static makeHidden(fields) {
        var qb = this.query();
        return qb.makeHidden.apply(qb, arguments);
    }

    static withTrashed() {
        return this.query().withTrashed();
    }

    static onlyTrashed() {
        return this.query().onlyTrashed();
    }

    static orderBy(column, direction) {
        return this.query().orderBy(column, direction);
    }

    static latest(column) {
        return this.query().latest(column);
    }

    static oldest(column) {
        return this.query().oldest(column);
    }

    static groupBy(column) {
        return this.query().groupBy(column);
    }

    static limit(count) {
        return this.query().limit(count);
    }

    static all() {
        return this.query().get();
    }

    static get() {
        return this.query().get();
    }

    static first() {
        return this.query().first();
    }

    static paginate(perPage, page) {
        return this.query().paginate(perPage, page);
    }

    static datatable(requestOrParams) {
        return this.query().datatable(requestOrParams);
    }

    static find(id) {
        return this.query().find(id);
    }

    static filterMassAssignable(input) {
        var prepared = Model.prepareInputAttributes(this, input);
        delete prepared[this.getPrimaryKey()];
        return prepared;
    }

    static filterFillable(input) {
        return this.filterMassAssignable(input);
    }

    static sanitize(record, options) {
        if (!record || typeof record !== "object") return record;
        var opts = options || {};
        var unhide = Array.isArray(opts.unhide) ? opts.unhide : [];
        var out = Object.assign({}, record);

        return Model.applyOutputTransforms(this, out, {
            withPassword: opts.withPassword === true || unhide.indexOf("password") !== -1 || unhide.indexOf("*") !== -1,
            makeVisible: opts.makeVisible || unhide,
            makeHidden: opts.makeHidden || []
        });
    }

    static sanitizeMany(records, options) {
        if (!Array.isArray(records)) return [];
        var self = this;
        return records.map(function (row) {
            return self.sanitize(row, options);
        });
    }

    static create(data) {
        Model.resolve(this);
        var payload = this.filterMassAssignable(data);
        var res = create(this.getTable(), { data: payload });
        if (res && res.status && res.data) {
            res.data = this.sanitize(res.data);
        }
        return res;
    }

    static bulkCreate(rows) {
        if (!Array.isArray(rows) || rows.length === 0) {
            return { status: false, message: "bulkCreate expects a non-empty array of records." };
        }
        Model.resolve(this);
        var self = this;
        var payloads = rows.map(function (row) {
            return self.filterMassAssignable(row);
        });

        if (typeof bulkCreate === "function") {
            var batchRes = bulkCreate(this.getTable(), { data: payloads });
            if (batchRes && batchRes.status && Array.isArray(batchRes.data)) {
                batchRes.data = this.sanitizeMany(batchRes.data);
            }
            return batchRes;
        }

        var created = [];
        for (var i = 0; i < payloads.length; i++) {
            var res = create(this.getTable(), { data: payloads[i] });
            if (!res || !res.status) {
                return res;
            }
            created.push(this.sanitize(res.data));
        }
        return { status: true, data: created, count: created.length };
    }

    static update(id, data) {
        Model.resolve(this);
        var pk = this.getPrimaryKey();
        var payload = this.filterMassAssignable(data);
        payload[pk] = id;

        var res = update(this.getTable(), { data: payload });
        if (res && res.status && res.data) {
            res.data = this.sanitize(res.data);
        }
        return res;
    }

    static forceUpdate(id, data) {
        Model.resolve(this);
        var pk = this.getPrimaryKey();
        var payload = Object.assign({}, data);
        payload[pk] = id;

        var prevBypass = Model._bypassMassAssignment;
        Model._bypassMassAssignment = true;
        var res;
        try {
            res = update(this.getTable(), { data: payload, force: true });
        } finally {
            Model._bypassMassAssignment = prevBypass;
        }
        if (res && res.status && res.data) {
            res.data = this.sanitize(res.data);
        }
        return res;
    }

    static destroy(id) {
        Model.resolve(this);
        return destroy(this.getTable(), id);
    }

    static restore(id) {
        Model.resolve(this);
        if (typeof restore === "function") {
            return restore(this.getTable(), id);
        }
        return this.forceUpdate(id, { deleted_at: "" });
    }

    static forceDelete(id) {
        Model.resolve(this);
        if (typeof forceDelete === "function") {
            return forceDelete(this.getTable(), id);
        }
        return destroy(this.getTable(), id);
    }

    update(data) {
        var ModelClass = this.constructor;
        var pk = ModelClass.getPrimaryKey();
        var res = ModelClass.update(this[pk], data);
        if (res && res.status && res.data) {
            Object.assign(this, res.data);
        }
        return res;
    }

    delete() {
        var ModelClass = this.constructor;
        var pk = ModelClass.getPrimaryKey();
        return ModelClass.destroy(this[pk]);
    }

    restore() {
        var ModelClass = this.constructor;
        var pk = ModelClass.getPrimaryKey();
        return ModelClass.restore(this[pk]);
    }

    forceDelete() {
        var ModelClass = this.constructor;
        var pk = ModelClass.getPrimaryKey();
        return ModelClass.forceDelete(this[pk]);
    }

    static hydrate(record) {
        if (!record || typeof record !== "object") return record;
        if (record instanceof this) return record;
        var instance = Object.create(this.prototype);
        return Object.assign(instance, record);
    }

    static hydrateMany(records) {
        if (!Array.isArray(records)) return [];
        var self = this;
        return records.map(function (row) {
            return self.hydrate(row);
        });
    }
}

Model._bypassMassAssignment = false;

(function () {
    var _modelsByName = {};
    var _modelsByTable = {};

    var BASE_METHODS = {
        constructor: true,
        hasOne: true,
        hasMany: true,
        belongsTo: true,
        belongsToMany: true
    };

    var NON_MODEL_GLOBALS = {
        Controller: true,
        BaseController: true,
        Model: true,
        ModelBase: true,
        ModelQueryBuilder: true,
        Request: true,
        Route: true,
        Schema: true,
        Migration: true,
        Seeder: true,
        View: true,
        Csrf: true,
        Middlewares: true,
        CONFIG: true,
        CACHE_CONFIG: true,
        ChunkedCache: true,
        CacheService: true,
        LockService: true,
        PropertiesService: true,
        SpreadsheetApp: true,
        DriveApp: true,
        UrlFetchApp: true,
        HtmlService: true,
        ContentService: true,
        ScriptApp: true,
        Utilities: true,
        Session: true,
        Logger: true,
        JSON: true,
        Object: true,
        Array: true,
        String: true,
        Number: true,
        Boolean: true,
        Date: true,
        Math: true,
        RegExp: true,
        Error: true,
        TypeError: true,
        RangeError: true,
        SyntaxError: true,
        Promise: true,
        Map: true,
        Set: true,
        WeakMap: true,
        WeakSet: true,
        Function: true
    };

    function toSnakeCase(str) {
        return String(str || "")
            .trim()
            .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
            .replace(/[\s\-]+/g, "_")
            .toLowerCase();
    }

    function toPluralSnake(str) {
        var snake = toSnakeCase(str);
        if (!snake) return "";
        if (/[^aeiou]y$/i.test(snake)) {
            return snake.replace(/y$/i, "ies");
        }
        if (/(s|x|z|ch|sh)$/i.test(snake)) {
            return snake + "es";
        }
        return snake + "s";
    }

    function toPascalCandidates(tableName) {
        var words = String(tableName || "")
            .trim()
            .replace(/[\s\-]+/g, "_")
            .split("_")
            .filter(Boolean);

        if (words.length === 0) return [];

        var last = words[words.length - 1].toLowerCase();
        var prefix = words.slice(0, -1).map(function (w) {
            return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
        }).join("");

        var singularLastOptions = [];
        if (/ies$/i.test(last) && last.length > 3) {
            singularLastOptions.push(last.replace(/ies$/i, "y"));
        } else if (/(sses|xes|zes|ches|shes)$/i.test(last)) {
            singularLastOptions.push(last.replace(/es$/i, ""));
        } else if (/es$/i.test(last) && last.length > 3) {
            singularLastOptions.push(last.replace(/s$/i, ""));
            singularLastOptions.push(last.replace(/es$/i, ""));
        } else if (/s$/i.test(last) && last.length > 1) {
            singularLastOptions.push(last.replace(/s$/i, ""));
        }
        singularLastOptions.push(last);

        var results = [];
        singularLastOptions.forEach(function (opt) {
            var pascal = prefix + opt.charAt(0).toUpperCase() + opt.slice(1).toLowerCase();
            if (results.indexOf(pascal) === -1) {
                results.push(pascal);
            }
        });
        return results;
    }

    function lookupGlobalClass(className) {
        if (!className || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(className)) return null;
        try {
            if (typeof globalThis !== "undefined" && typeof globalThis[className] === "function") {
                return globalThis[className];
            }
            var candidate = (new Function("return typeof " + className + " !== 'undefined' ? " + className + " : null;"))();
            return (typeof candidate === "function") ? candidate : null;
        } catch (e) {
            return null;
        }
    }

    function isModelClass(target) {
        return typeof target === "function" && (target === Model || target.prototype instanceof Model);
    }

    function createModelConfigError(message) {
        var err = new Error(message);
        err.name = "ModelConfigurationError";
        err.statusCode = 500;
        err.expose = true;
        return err;
    }

    function normalizeKeyList(rawList) {
        if (!Array.isArray(rawList)) return null;
        var seen = {};
        var cleaned = [];
        for (var i = 0; i < rawList.length; i++) {
            var val = (rawList[i] !== null && rawList[i] !== undefined) ? String(rawList[i]).trim() : "";
            if (val !== "" && !seen[val]) {
                seen[val] = true;
                cleaned.push(val);
            }
        }
        return cleaned;
    }

    function normalizeBooleanOption(rawValue, defaultValue) {
        if (rawValue === undefined || rawValue === null) return defaultValue;
        if (typeof rawValue === "boolean") return rawValue;
        var lower = String(rawValue).trim().toLowerCase();
        if (lower === "false" || lower === "0" || lower === "no") return false;
        if (lower === "true" || lower === "1" || lower === "yes") return true;
        return Boolean(rawValue);
    }

    function validateModelSheetColumns(meta) {
        if (!meta || meta._schemaValidated || meta._schemaValidating) return;
        meta._schemaValidating = true;

        try {
            var headers = null;
            var colMap = null;
            var refreshed = false;

            if (typeof getSchemaMetadata === "function") {
                var schema = getSchemaMetadata();
                var sheetInfo = (schema && schema.sheets) ? schema.sheets[meta.table] : null;
                if (!sheetInfo) {
                    schema = getSchemaMetadata(true);
                    refreshed = true;
                    sheetInfo = (schema && schema.sheets) ? schema.sheets[meta.table] : null;
                }
                if (!sheetInfo) {
                    throw createModelConfigError(
                        "Model [" + meta.modelName + "] references target sheet '" + meta.table + "', which does not exist."
                    );
                }
                headers = sheetInfo.headers || [];
                colMap = sheetInfo.colMap || {};
            } else if (typeof sheet === "function") {
                var targetSheet = sheet().getSheetByName(meta.table);
                if (!targetSheet) {
                    throw createModelConfigError(
                        "Model [" + meta.modelName + "] references target sheet '" + meta.table + "', which does not exist."
                    );
                }
                var lastCol = targetSheet.getLastColumn();
                headers = lastCol > 0 ? targetSheet.getRange(1, 1, 1, lastCol).getValues()[0] : [];
                colMap = {};
                for (var i = 0; i < headers.length; i++) {
                    if (headers[i] !== "") {
                        colMap[String(headers[i])] = i;
                    }
                }
            } else {
                return;
            }

            var missingFillable = [];
            for (var f = 0; f < meta.fillable.length; f++) {
                var fKey = meta.fillable[f];
                if (!Object.prototype.hasOwnProperty.call(colMap, fKey)) {
                    missingFillable.push(fKey);
                }
            }

            var missingGuarded = [];
            for (var g = 0; g < meta.guarded.length; g++) {
                var gKey = meta.guarded[g];
                if (gKey !== "*" && !Object.prototype.hasOwnProperty.call(colMap, gKey)) {
                    missingGuarded.push(gKey);
                }
            }

            var missingHidden = [];
            for (var h = 0; h < meta.hidden.length; h++) {
                var hKey = meta.hidden[h];
                if (!Object.prototype.hasOwnProperty.call(colMap, hKey)) {
                    missingHidden.push(hKey);
                }
            }

            if ((missingFillable.length > 0 || missingGuarded.length > 0 || missingHidden.length > 0) &&
                !refreshed && typeof getSchemaMetadata === "function") {
                var freshSchema = getSchemaMetadata(true);
                var freshSheetInfo = (freshSchema && freshSchema.sheets) ? freshSchema.sheets[meta.table] : null;
                if (freshSheetInfo) {
                    headers = freshSheetInfo.headers || [];
                    colMap = freshSheetInfo.colMap || {};
                    missingFillable = meta.fillable.filter(function (fKey) {
                        return !Object.prototype.hasOwnProperty.call(colMap, fKey);
                    });
                    missingGuarded = meta.guarded.filter(function (gKey) {
                        return gKey !== "*" && !Object.prototype.hasOwnProperty.call(colMap, gKey);
                    });
                    missingHidden = meta.hidden.filter(function (hKey) {
                        return !Object.prototype.hasOwnProperty.call(colMap, hKey);
                    });
                }
            }

            if (missingFillable.length > 0 || missingGuarded.length > 0 || missingHidden.length > 0) {
                var availableCols = headers.filter(function (hdr) {
                    return String(hdr).trim() !== "";
                });

                var parts = [];
                if (missingFillable.length > 0) {
                    parts.push("fillable key(s) [" + missingFillable.join(", ") + "]");
                }
                if (missingGuarded.length > 0) {
                    parts.push("guarded key(s) [" + missingGuarded.join(", ") + "]");
                }
                if (missingHidden.length > 0) {
                    parts.push("hidden key(s) [" + missingHidden.join(", ") + "]");
                }

                throw createModelConfigError(
                    "Model [" + meta.modelName + "] has " + parts.join(" and ") +
                    " not found in sheet '" + meta.table + "'. Available columns: [" + availableCols.join(", ") + "]."
                );
            }

            meta._schemaValidated = true;
        } finally {
            meta._schemaValidating = false;
        }
    }

    function registerModelClass(ModelClass) {
        if (!isModelClass(ModelClass) || ModelClass === Model) return null;

        var cleanName = String(ModelClass.name || "").trim();
        if (!cleanName) return null;

        if (_modelsByName[cleanName]) {
            validateModelSheetColumns(_modelsByName[cleanName]);
            return _modelsByName[cleanName];
        }

        var instance = {};
        try {
            instance = new ModelClass();
        } catch (e) {
            instance = {};
        }

        var rawFillable = ModelClass.fillable !== undefined ? ModelClass.fillable : instance.fillable;
        var rawGuarded = ModelClass.guarded !== undefined ? ModelClass.guarded : instance.guarded;
        var rawHidden = ModelClass.hidden !== undefined ? ModelClass.hidden : instance.hidden;

        if (rawFillable !== undefined && !Array.isArray(rawFillable)) {
            throw createModelConfigError(
                "Model [" + cleanName + "] configuration error: 'fillable' must be an array."
            );
        }
        if (rawGuarded !== undefined && !Array.isArray(rawGuarded)) {
            throw createModelConfigError(
                "Model [" + cleanName + "] configuration error: 'guarded' must be an array."
            );
        }
        if (rawHidden !== undefined && !Array.isArray(rawHidden)) {
            throw createModelConfigError(
                "Model [" + cleanName + "] configuration error: 'hidden' must be an array."
            );
        }

        var hasDefinedFillable = Array.isArray(rawFillable);
        var hasDefinedGuarded = Array.isArray(rawGuarded);

        var fillableVal = normalizeKeyList(rawFillable) || [];
        var guardedVal = normalizeKeyList(rawGuarded) || [];
        var hiddenVal = normalizeKeyList(rawHidden) || [];

        if (!hasDefinedFillable && !hasDefinedGuarded) {
            throw createModelConfigError(
                "Model [" + cleanName + "] configuration error: either 'fillable' or 'guarded' must be defined."
            );
        }

        if (hasDefinedFillable && fillableVal.length === 0 && !hasDefinedGuarded) {
            throw createModelConfigError(
                "Model [" + cleanName + "] configuration error: 'fillable' cannot be empty unless 'guarded' is defined."
            );
        }

        var relationFns = {};
        Object.getOwnPropertyNames(ModelClass.prototype).forEach(function (key) {
            if (!BASE_METHODS[key] && typeof ModelClass.prototype[key] === "function") {
                relationFns[key] = ModelClass.prototype[key];
            }
        });

        var tableVal = ModelClass.table || instance.table || toPluralSnake(cleanName);
        var primaryKeyVal = ModelClass.primaryKey || instance.primaryKey || "id";

        var rawTimestamps = ModelClass.timestamps !== undefined ? ModelClass.timestamps : instance.timestamps;
        var rawSoftDeletes = ModelClass.softDeletes !== undefined ? ModelClass.softDeletes : instance.softDeletes;
        var timestampsVal = normalizeBooleanOption(rawTimestamps, true);
        var softDeletesVal = normalizeBooleanOption(rawSoftDeletes, true);

        var rawCasts = ModelClass.casts !== undefined ? ModelClass.casts : instance.casts;
        if (typeof rawCasts === "function") {
            rawCasts = rawCasts.call(instance);
        }
        var castsVal = {};
        if (rawCasts && typeof rawCasts === "object" && !Array.isArray(rawCasts)) {
            Object.keys(rawCasts).forEach(function (cKey) {
                var cleanCKey = String(cKey).trim();
                if (cleanCKey) {
                    castsVal[cleanCKey] = rawCasts[cKey];
                }
            });
        }

        var withVal = Array.isArray(ModelClass.with) ? ModelClass.with : (Array.isArray(instance.with) ? instance.with : []);

        var meta = {
            __isModelMeta: true,
            modelClass: ModelClass,
            modelName: cleanName,
            table: tableVal,
            primaryKey: primaryKeyVal,
            timestamps: timestampsVal,
            softDeletes: softDeletesVal,
            hasFillable: hasDefinedFillable,
            hasGuarded: hasDefinedGuarded,
            fillable: fillableVal,
            guarded: guardedVal,
            hidden: hiddenVal,
            casts: castsVal,
            defaultWith: withVal,
            _schemaValidated: false,
            _relationFns: relationFns,
            _compiledRelations: {}
        };

        _modelsByName[cleanName] = meta;
        _modelsByTable[meta.table] = meta;
        validateModelSheetColumns(meta);
        return meta;
    }

    function resolveModel(target) {
        if (!target) return null;
        if (typeof target === "object" && target.__isModelMeta) {
            validateModelSheetColumns(target);
            return target;
        }
        if (isModelClass(target)) {
            return registerModelClass(target);
        }

        var key = String(target).trim();
        if (!key) return null;

        if (_modelsByName[key]) {
            validateModelSheetColumns(_modelsByName[key]);
            return _modelsByName[key];
        }
        if (_modelsByTable[key]) {
            validateModelSheetColumns(_modelsByTable[key]);
            return _modelsByTable[key];
        }

        var directClass = lookupGlobalClass(key);
        if (isModelClass(directClass)) {
            return registerModelClass(directClass);
        }

        var candidates = toPascalCandidates(key);
        for (var i = 0; i < candidates.length; i++) {
            var cls = lookupGlobalClass(candidates[i]);
            if (isModelClass(cls)) {
                var meta = registerModelClass(cls);
                if (meta && !_modelsByTable[key]) {
                    _modelsByTable[key] = meta;
                }
                return meta;
            }
        }

        if (typeof globalThis !== "undefined" && globalThis) {
            var globalKeys = Object.keys(globalThis);
            for (var g = 0; g < globalKeys.length; g++) {
                var gVal = null;
                try {
                    gVal = globalThis[globalKeys[g]];
                } catch (_) {
                    continue;
                }
                if (isModelClass(gVal) && gVal !== Model) {
                    var gName = String(gVal.name || "").trim();
                    var gTable = gVal.table || toPluralSnake(gName);
                    if (!gVal.table) {
                        try {
                            var tmpInst = new gVal();
                            if (tmpInst && tmpInst.table) gTable = tmpInst.table;
                        } catch (_) { }
                    }
                    if (gTable === key || gName === key) {
                        return registerModelClass(gVal);
                    }
                }
            }
        }

        return null;
    }

    function forTable(tableName) {
        return resolveModel(tableName);
    }

    function hasTimestamps(modelOrName) {
        var meta = resolveModel(modelOrName);
        return meta ? meta.timestamps !== false : true;
    }

    function usesSoftDeletes(modelOrName) {
        var meta = resolveModel(modelOrName);
        return meta ? meta.softDeletes !== false : true;
    }

    function collectTargetSource(target) {
        if (!target) return "";
        if (typeof target === "string") {
            var resolvedObj = lookupGlobalClass(target.trim());
            return resolvedObj ? collectTargetSource(resolvedObj) : target;
        }

        var chunks = [];
        if (typeof target === "function") {
            try {
                chunks.push(Function.prototype.toString.call(target));
            } catch (_) { }
            if (target.prototype) {
                Object.getOwnPropertyNames(target.prototype).forEach(function (methodName) {
                    if (methodName === "constructor") return;
                    try {
                        var desc = Object.getOwnPropertyDescriptor(target.prototype, methodName);
                        if (desc && typeof desc.value === "function") {
                            chunks.push(Function.prototype.toString.call(desc.value));
                        }
                    } catch (_) { }
                });
            }
        } else if (typeof target === "object") {
            if (target.constructor && target.constructor !== Object && typeof target.constructor === "function") {
                chunks.push(collectTargetSource(target.constructor));
            }
            Object.keys(target).forEach(function (key) {
                if (typeof target[key] === "function") {
                    try {
                        chunks.push(Function.prototype.toString.call(target[key]));
                    } catch (_) { }
                }
            });
        }

        return chunks.join("\n");
    }

    function extractModelsFromTarget(target) {
        var sourceText = collectTargetSource(target);
        if (!sourceText) return [];

        var matches = sourceText.match(/\b[A-Z][A-Za-z0-9_]*\b/g) || [];
        var seenTokens = {};
        var discovered = [];

        for (var i = 0; i < matches.length; i++) {
            var token = matches[i];
            if (seenTokens[token] || NON_MODEL_GLOBALS[token]) continue;
            seenTokens[token] = true;

            var candidateCls = lookupGlobalClass(token);
            if (!isModelClass(candidateCls) || candidateCls === Model) continue;

            try {
                var meta = registerModelClass(candidateCls);
                if (meta) {
                    discovered.push({
                        modelName: meta.modelName,
                        table: meta.table,
                        error: null
                    });
                }
            } catch (err) {
                var fallbackTable = toPluralSnake(token);
                try {
                    var tmp = new candidateCls();
                    if (candidateCls.table) fallbackTable = candidateCls.table;
                    else if (tmp && tmp.table) fallbackTable = tmp.table;
                } catch (_) { }

                discovered.push({
                    modelName: token,
                    table: fallbackTable,
                    error: err && err.message ? err.message : String(err)
                });
            }
        }

        return discovered;
    }

    function normalizeRelatedRef(related) {
        if (!related) return { name: "", table: "", meta: null };
        if (isModelClass(related)) {
            var meta = registerModelClass(related);
            return { name: meta.modelName, table: meta.table, meta: meta };
        }
        if (typeof related === "string") {
            var resolved = resolveModel(related);
            if (resolved) {
                return { name: resolved.modelName, table: resolved.table, meta: resolved };
            }
            return { name: related, table: toPluralSnake(related), meta: null };
        }
        return { name: "", table: "", meta: null };
    }

    function buildRelationDescriptor(type, ownerClass, related, opts) {
        var relInfo = normalizeRelatedRef(related);
        var defaultOwnerPk = (ownerClass && typeof ownerClass.getPrimaryKey === "function")
            ? ownerClass.getPrimaryKey()
            : "id";
        var defaultRelPk = (relInfo.meta && relInfo.meta.primaryKey)
            ? relInfo.meta.primaryKey
            : "id";

        var descriptor = Object.assign({
            __isRelation: true,
            type: type,
            ownerModel: ownerClass ? ownerClass.name : "",
            relatedModel: relInfo.name,
            targetTable: relInfo.table,
            foreignKey: "",
            localKey: defaultOwnerPk,
            ownerKey: defaultRelPk,
            pivotTable: "",
            foreignPivotKey: "",
            relatedPivotKey: "",
            parentKey: defaultOwnerPk,
            relatedKey: defaultRelPk,
            pivotColumns: [],
            constraints: [],
            orderByCol: null,
            orderByDir: "DESC",
            ofManyMode: null
        }, opts || {});

        return {
            __descriptor: descriptor,
            where: function (col, opOrVal, val) {
                if (arguments.length === 2) {
                    descriptor.constraints.push({ column: col, operator: "=", value: opOrVal });
                } else if (arguments.length >= 3) {
                    descriptor.constraints.push({ column: col, operator: opOrVal, value: val });
                }
                return this;
            },
            orderBy: function (col, dir) {
                descriptor.orderByCol = col;
                descriptor.orderByDir = String(dir || "ASC").toUpperCase() === "DESC" ? "DESC" : "ASC";
                return this;
            },
            latest: function (col) {
                descriptor.orderByCol = col || defaultRelPk;
                descriptor.orderByDir = "DESC";
                return this;
            },
            oldest: function (col) {
                descriptor.orderByCol = col || defaultRelPk;
                descriptor.orderByDir = "ASC";
                return this;
            },
            latestOfMany: function (col) {
                descriptor.ofManyMode = "latest";
                descriptor.orderByCol = col || defaultRelPk;
                descriptor.orderByDir = "DESC";
                return this;
            },
            oldestOfMany: function (col) {
                descriptor.ofManyMode = "oldest";
                descriptor.orderByCol = col || defaultRelPk;
                descriptor.orderByDir = "ASC";
                return this;
            },
            withPivot: function () {
                var cols = Array.prototype.slice.call(arguments);
                if (cols.length === 1 && Array.isArray(cols[0])) {
                    cols = cols[0];
                }
                descriptor.pivotColumns = descriptor.pivotColumns.concat(cols);
                return this;
            },
            toDescriptor: function () {
                return descriptor;
            }
        };
    }

    function getRelation(modelOrName, relationName) {
        var meta = resolveModel(modelOrName);
        if (!meta || !relationName) return null;

        if (meta._compiledRelations[relationName]) {
            return meta._compiledRelations[relationName];
        }

        var fn = meta._relationFns[relationName];
        if (typeof fn !== "function") return null;

        var ctxInstance = Object.create(meta.modelClass.prototype);
        var rawRel = fn.call(ctxInstance);
        if (!rawRel) return null;

        var desc = typeof rawRel.toDescriptor === "function" ? rawRel.toDescriptor() : rawRel;
        desc.name = relationName;

        if (!desc.targetTable && desc.relatedModel) {
            var targetMeta = resolveModel(desc.relatedModel);
            desc.targetTable = targetMeta ? targetMeta.table : toPluralSnake(desc.relatedModel);
        }

        meta._compiledRelations[relationName] = desc;
        return desc;
    }

    function getAllRelations(modelOrName) {
        var meta = resolveModel(modelOrName);
        if (!meta) return {};

        var map = {};
        Object.keys(meta._relationFns).forEach(function (relName) {
            var desc = getRelation(meta, relName);
            if (desc) map[relName] = desc;
        });
        return map;
    }

    function castSingleValue(val, castType) {
        if (val === null || val === undefined) return val;
        var rawType = String(castType || "").toLowerCase().trim();
        var baseType = rawType.split(":")[0].trim();

        if (baseType === "json" || baseType === "array" || baseType === "object" || baseType === "collection") {
            if (typeof val === "object" && !(val instanceof Date)) return val;
            var current = String(val).trim();
            if (current === "") return null;

            var maxUnwrap = 3;
            while (typeof current === "string" && maxUnwrap > 0) {
                var trimmed = current.trim();
                if (trimmed === "") return null;
                var firstChar = trimmed.charAt(0);
                if (firstChar !== "{" && firstChar !== "[" && firstChar !== '"') {
                    break;
                }
                try {
                    current = JSON.parse(trimmed);
                } catch (e) {
                    break;
                }
                maxUnwrap--;
            }
            return current;
        }

        if (baseType === "boolean" || baseType === "bool") {
            if (typeof val === "boolean") return val;
            var lower = String(val).toLowerCase().trim();
            if (lower === "" || lower === "false" || lower === "0") return false;
            if (lower === "true" || lower === "1") return true;
            return Boolean(val);
        }

        if (baseType === "integer" || baseType === "int") {
            if (val === "") return null;
            var parsedInt = parseInt(val, 10);
            return isNaN(parsedInt) ? val : parsedInt;
        }

        if (baseType === "float" || baseType === "double" || baseType === "decimal" || baseType === "number" || baseType === "real") {
            if (val === "") return null;
            var parsedFloat = parseFloat(val);
            if (isNaN(parsedFloat)) return val;
            if (baseType === "decimal" && rawType.indexOf(":") !== -1) {
                var decimals = parseInt(rawType.split(":")[1], 10);
                if (!isNaN(decimals) && decimals >= 0) {
                    return Number(parsedFloat.toFixed(decimals));
                }
            }
            return parsedFloat;
        }

        if (baseType === "string") {
            if (typeof val === "object" && !(val instanceof Date)) {
                return JSON.stringify(val);
            }
            return String(val);
        }

        if (baseType === "date" || baseType === "datetime" || baseType === "timestamp") {
            if (val === "") return null;
            if (baseType === "date" && typeof val === "string") {
                var isoDateOnly = val.trim().match(/^(\d{4}-\d{2}-\d{2})$/);
                if (isoDateOnly) return isoDateOnly[1];
            }
            var d = val instanceof Date ? val : new Date(val);
            if (isNaN(d.getTime())) return val;
            if (baseType === "timestamp") return d.getTime();
            if (baseType === "date") {
                if (typeof Utilities !== "undefined" && typeof Session !== "undefined" && Utilities.formatDate) {
                    try {
                        var tz = Session.getScriptTimeZone() || "Asia/Jakarta";
                        return Utilities.formatDate(d, tz, "yyyy-MM-dd");
                    } catch (_) { }
                }
                var pad = function (n) { return n < 10 ? "0" + n : String(n); };
                return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
            }
            return d.toISOString();
        }

        return val;
    }

    function applyOutputTransforms(modelOrName, record, options) {
        if (!record || typeof record !== "object") return record;
        var meta = resolveModel(modelOrName);
        if (!meta) return record;

        var opts = options || {};
        var withPassword = opts.withPassword === true;
        var visibleList = Array.isArray(opts.makeVisible)
            ? opts.makeVisible
            : (opts.makeVisible ? [opts.makeVisible] : []);
        var extraHiddenList = Array.isArray(opts.makeHidden)
            ? opts.makeHidden
            : (opts.makeHidden ? [opts.makeHidden] : []);

        var casts = meta.casts || {};
        var hidden = meta.hidden || [];

        var effectiveHidden = {};
        for (var h = 0; h < hidden.length; h++) {
            effectiveHidden[hidden[h]] = true;
        }
        for (var eh = 0; eh < extraHiddenList.length; eh++) {
            if (extraHiddenList[eh]) {
                effectiveHidden[String(extraHiddenList[eh])] = true;
            }
        }

        if (withPassword || visibleList.indexOf("*") !== -1) {
            delete effectiveHidden["password"];
        }
        if (visibleList.indexOf("*") !== -1) {
            effectiveHidden = {};
        } else {
            for (var v = 0; v < visibleList.length; v++) {
                if (visibleList[v]) {
                    delete effectiveHidden[String(visibleList[v])];
                }
            }
        }

        Object.keys(effectiveHidden).forEach(function (hiddenKey) {
            delete record[hiddenKey];
        });

        var schema = (typeof getSchemaMetadata === "function") ? getSchemaMetadata() : null;
        var sheetCols = (schema && schema.sheets && schema.sheets[meta.table])
            ? schema.sheets[meta.table].colMap
            : null;

        if (sheetCols) {
            Object.keys(sheetCols).forEach(function (col) {
                if (!Object.prototype.hasOwnProperty.call(casts, col) &&
                    Object.prototype.hasOwnProperty.call(record, col)) {
                    var rawVal = record[col];
                    if (rawVal !== null && typeof rawVal === "object" && !(rawVal instanceof Date)) {
                        record[col] = JSON.stringify(rawVal);
                    }
                }
            });
        }

        Object.keys(casts).forEach(function (col) {
            if (Object.prototype.hasOwnProperty.call(record, col)) {
                record[col] = castSingleValue(record[col], casts[col]);
            }
        });

        return record;
    }

    function prepareInputAttributes(modelOrName, rawData, options) {
        var meta = resolveModel(modelOrName);
        var input = Object.assign({}, rawData || {});
        var bypass = Boolean((options && options.force) || Model._bypassMassAssignment);

        if (!meta || bypass) {
            Object.keys(input).forEach(function (k) {
                if (input[k] !== null && typeof input[k] === "object" && !(input[k] instanceof Date)) {
                    input[k] = JSON.stringify(input[k]);
                }
            });
            return input;
        }

        var pk = meta.primaryKey || "id";
        var hasFillable = meta.hasFillable === true;
        var fillable = hasFillable ? meta.fillable : [];
        var guarded = Array.isArray(meta.guarded) ? meta.guarded : [];
        var isAllGuarded = guarded.indexOf("*") !== -1;

        var filtered = {};
        Object.keys(input).forEach(function (key) {
            if (input[key] === undefined) return;

            if (key === pk) {
                filtered[key] = input[key];
                return;
            }

            if (isAllGuarded) return;
            if (guarded.indexOf(key) !== -1) return;
            if (hasFillable && fillable.indexOf(key) === -1) return;

            var val = input[key];
            if (val !== null && typeof val === "object" && !(val instanceof Date)) {
                val = JSON.stringify(val);
            }
            filtered[key] = val;
        });

        return filtered;
    }

    function createQueryBuilder(meta) {
        var cls = (meta && meta.modelClass) ? meta.modelClass : meta;
        return new ModelQueryBuilder(cls);
    }

    function getPrimaryKeyFor(modelOrName) {
        var meta = resolveModel(modelOrName);
        return (meta && meta.primaryKey) ? String(meta.primaryKey) : "id";
    }

    function resetValidationCache() {
        Object.keys(_modelsByName).forEach(function (k) {
            _modelsByName[k]._schemaValidated = false;
        });
    }

    Model._toSnakeCase = toSnakeCase;
    Model._getMeta = resolveModel;
    Model._normalizeRelatedRef = normalizeRelatedRef;
    Model._buildRelationDescriptor = buildRelationDescriptor;
    Model._createQueryBuilder = createQueryBuilder;

    Model.resolve = resolveModel;
    Model.forTable = forTable;
    Model.getPrimaryKeyFor = getPrimaryKeyFor;
    Model.hasTimestamps = hasTimestamps;
    Model.usesSoftDeletes = usesSoftDeletes;
    Model.extractModelsFromTarget = extractModelsFromTarget;
    Model.getRelation = getRelation;
    Model.getAllRelations = getAllRelations;
    Model.applyOutputTransforms = applyOutputTransforms;
    Model.prepareInputAttributes = prepareInputAttributes;
    Model.resetValidationCache = resetValidationCache;
})();

var ModelBase = Model;
