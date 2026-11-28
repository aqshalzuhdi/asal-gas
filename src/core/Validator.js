class ValidationResult {
    constructor(data, errors) {
        this._data = data || {};
        this._errors = errors || {};
    }

    fails() {
        return Object.keys(this._errors).length > 0;
    }

    passes() {
        return !this.fails();
    }

    errors() {
        return this._errors;
    }

    firstError() {
        var keys = Object.keys(this._errors);
        if (keys.length === 0) return null;
        var list = this._errors[keys[0]];
        return Array.isArray(list) && list.length > 0 ? list[0] : null;
    }

    validated() {
        if (this.fails()) {
            throw new Error(this.firstError() || "Validation failed.");
        }
        return Object.assign({}, this._data);
    }
}

var Validator = {
    make: function (data, rules, customMessages) {
        var input = (data && typeof data === "object") ? data : {};
        var ruleMap = (rules && typeof rules === "object") ? rules : {};
        var messages = (customMessages && typeof customMessages === "object") ? customMessages : {};
        var errors = {};
        var validatedData = {};

        var fields = Object.keys(ruleMap);
        for (var i = 0; i < fields.length; i++) {
            var field = fields[i];
            var rawRules = ruleMap[field];
            var ruleList = this._parseRules(rawRules);
            var hasValue = Object.prototype.hasOwnProperty.call(input, field);
            var value = hasValue ? input[field] : undefined;

            var isSometimes = ruleList.some(function (r) { return r.name === "sometimes"; });
            if (isSometimes && !hasValue) {
                continue;
            }

            var isRequired = ruleList.some(function (r) { return r.name === "required"; });
            var isNullable = ruleList.some(function (r) { return r.name === "nullable"; });
            var isEmpty = this._isEmptyValue(value);

            if (isNullable && !isRequired && isEmpty) {
                if (hasValue) {
                    validatedData[field] = value;
                }
                continue;
            }

            var isNumericField = this._isNumericField(ruleList);
            var fieldErrors = [];
            for (var r = 0; r < ruleList.length; r++) {
                var rule = ruleList[r];
                if (rule.name === "nullable" || rule.name === "sometimes") continue;

                if (rule.name !== "required" && isEmpty) {
                    continue;
                }

                var passed = this._evaluateRule(field, value, rule, input, isNumericField);
                if (!passed) {
                    fieldErrors.push(this._formatMessage(field, rule, messages));
                }
            }

            if (fieldErrors.length > 0) {
                errors[field] = fieldErrors;
            } else if (hasValue) {
                validatedData[field] = value;
            }
        }

        return new ValidationResult(validatedData, errors);
    },

    _splitRuleString: function (ruleStr) {
        var tokens = [];
        var current = "";
        var inRegex = false;
        var inCharClass = false;
        var escaped = false;

        for (var i = 0; i < ruleStr.length; i++) {
            var ch = ruleStr.charAt(i);

            if (escaped) {
                current += ch;
                escaped = false;
                continue;
            }

            if (ch === "\\") {
                current += ch;
                escaped = true;
                continue;
            }

            if (!inRegex && ch === "/" && /(?:^|\|)regex:\s*$/.test(current)) {
                inRegex = true;
                current += ch;
                continue;
            }

            if (inRegex) {
                if (ch === "[" && !inCharClass) {
                    inCharClass = true;
                } else if (ch === "]" && inCharClass) {
                    inCharClass = false;
                } else if (ch === "/" && !inCharClass) {
                    inRegex = false;
                }
                current += ch;
                continue;
            }

            if (ch === "|") {
                tokens.push(current);
                current = "";
            } else {
                current += ch;
            }
        }

        if (current !== "") {
            tokens.push(current);
        }
        return tokens;
    },

    _parseRules: function (rawRules) {
        var tokens = [];
        if (Array.isArray(rawRules)) {
            tokens = rawRules;
        } else if (typeof rawRules === "string") {
            tokens = this._splitRuleString(rawRules);
        }

        var parsed = [];
        for (var i = 0; i < tokens.length; i++) {
            var token = String(tokens[i] || "").trim();
            if (!token) continue;

            var colonIdx = token.indexOf(":");
            if (colonIdx === -1) {
                parsed.push({ name: token.toLowerCase(), params: [], rawParam: "" });
            } else {
                var name = token.slice(0, colonIdx).trim().toLowerCase();
                var rawParam = token.slice(colonIdx + 1).trim();
                var params = name === "regex" ? [rawParam] : rawParam.split(",").map(function (p) { return p.trim(); });
                parsed.push({ name: name, params: params, rawParam: rawParam });
            }
        }
        return parsed;
    },

    _isEmptyValue: function (val) {
        if (val === undefined || val === null) return true;
        if (typeof val === "string" && val.trim() === "") return true;
        if (Array.isArray(val) && val.length === 0) return true;
        return false;
    },

    _isNumericField: function (ruleList) {
        for (var i = 0; i < ruleList.length; i++) {
            var name = ruleList[i].name;
            if (name === "numeric" || name === "integer" || name === "int") {
                return true;
            }
        }
        return false;
    },

    _resolveComparableSize: function (value, isNumericField) {
        if (typeof value === "number") return value;
        if (isNumericField && typeof value === "string" && value.trim() !== "" && !isNaN(Number(value))) {
            return Number(value);
        }
        if (Array.isArray(value) || typeof value === "string") {
            return value.length;
        }
        return NaN;
    },

    _evaluateRule: function (field, value, rule, allData, isNumericField) {
        var numericMode = Boolean(isNumericField);

        switch (rule.name) {
            case "required":
                return !this._isEmptyValue(value);

            case "string":
                return typeof value === "string";

            case "numeric":
                return typeof value !== "boolean" && value !== "" && !isNaN(Number(value));

            case "integer":
            case "int":
                return typeof value !== "boolean" && /^-?\d+$/.test(String(value).trim());

            case "boolean":
            case "bool":
                return typeof value === "boolean" ||
                    ["true", "false", "1", "0", 1, 0].indexOf(
                        typeof value === "string" ? value.trim().toLowerCase() : value
                    ) !== -1;

            case "array":
                return Array.isArray(value);

            case "object":
                return value !== null && typeof value === "object" && !Array.isArray(value);

            case "json": {
                if (typeof value !== "string") return false;
                try {
                    var parsed = JSON.parse(value);
                    return typeof parsed === "object" && parsed !== null;
                } catch (_) {
                    return false;
                }
            }

            case "email":
                return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

            case "url":
                return typeof value === "string" && /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(value.trim());

            case "alpha":
                return typeof value === "string" && /^[a-zA-Z]+$/.test(value);

            case "alpha_num":
                return typeof value === "string" && /^[a-zA-Z0-9]+$/.test(value);

            case "alpha_dash":
                return typeof value === "string" && /^[a-zA-Z0-9_-]+$/.test(value);

            case "regex": {
                if ((typeof value !== "string" && typeof value !== "number") || !rule.rawParam) return false;
                try {
                    var match = rule.rawParam.match(/^\/(.+)\/([gimsuy]*)$/);
                    var pattern = match ? new RegExp(match[1], match[2]) : new RegExp(rule.rawParam);
                    return pattern.test(String(value));
                } catch (_) {
                    return false;
                }
            }

            case "min": {
                var minVal = Number(rule.params[0]);
                if (isNaN(minVal)) return true;
                var minTarget = this._resolveComparableSize(value, numericMode);
                return !isNaN(minTarget) && minTarget >= minVal;
            }

            case "max": {
                var maxVal = Number(rule.params[0]);
                if (isNaN(maxVal)) return true;
                var maxTarget = this._resolveComparableSize(value, numericMode);
                return !isNaN(maxTarget) && maxTarget <= maxVal;
            }

            case "between": {
                var low = Number(rule.params[0]);
                var high = Number(rule.params[1]);
                if (isNaN(low) || isNaN(high)) return true;
                var betweenTarget = this._resolveComparableSize(value, numericMode);
                return !isNaN(betweenTarget) && betweenTarget >= low && betweenTarget <= high;
            }

            case "size": {
                var exact = Number(rule.params[0]);
                if (isNaN(exact)) return true;
                var sizeTarget = this._resolveComparableSize(value, numericMode);
                return !isNaN(sizeTarget) && sizeTarget === exact;
            }

            case "in":
                return rule.params.indexOf(String(value)) !== -1;

            case "not_in":
                return rule.params.indexOf(String(value)) === -1;

            case "confirmed":
                return allData[field + "_confirmation"] !== undefined &&
                    String(value) === String(allData[field + "_confirmation"]);

            case "same": {
                var otherField = rule.params[0];
                return Boolean(otherField) &&
                    allData[otherField] !== undefined &&
                    allData[otherField] !== null &&
                    String(value) === String(allData[otherField]);
            }

            case "different": {
                var diffField = rule.params[0];
                return Boolean(diffField) && String(value) !== String(allData[diffField]);
            }

            case "date": {
                if (value instanceof Date) return !isNaN(value.getTime());
                if (typeof value !== "string") return false;
                var s = value.trim();
                if (!s || /^-?\d+(?:\.\d+)?$/.test(s)) return false;

                var isoMatch = s.match(/^(\d{4})[-\/](\d{2})[-\/](\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/);
                if (isoMatch) {
                    var y = parseInt(isoMatch[1], 10);
                    var m = parseInt(isoMatch[2], 10);
                    var d = parseInt(isoMatch[3], 10);
                    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
                    var checkDt = new Date(Date.UTC(y, m - 1, d));
                    return checkDt.getUTCFullYear() === y &&
                        checkDt.getUTCMonth() === (m - 1) &&
                        checkDt.getUTCDate() === d;
                }

                var dmyMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
                if (dmyMatch) {
                    var p1 = parseInt(dmyMatch[1], 10);
                    var p2 = parseInt(dmyMatch[2], 10);
                    var yr = parseInt(dmyMatch[3], 10);
                    var day = p1 > 12 ? p1 : p2;
                    var mon = p1 > 12 ? p2 : p1;
                    if (mon < 1 || mon > 12 || day < 1 || day > 31) return false;
                    var dt2 = new Date(Date.UTC(yr, mon - 1, day));
                    return dt2.getUTCFullYear() === yr &&
                        dt2.getUTCMonth() === (mon - 1) &&
                        dt2.getUTCDate() === day;
                }

                return /^(?:[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/.test(s) &&
                    !isNaN(Date.parse(s));
            }

            case "unique":
                return this._checkUnique(field, value, rule.params);

            case "exists":
                return this._checkExists(field, value, rule.params);

            default:
                return true;
        }
    },

    _resolveTableMeta: function (tableOrModel) {
        var raw = String(tableOrModel || "").trim();
        var tableName = raw;
        var primaryKey = "id";
        var softDeletes = null;

        if (raw && typeof Model !== "undefined" && typeof Model.resolve === "function") {
            var resolvedModel = Model.resolve(raw);
            if (resolvedModel) {
                if (resolvedModel.table) {
                    tableName = String(resolvedModel.table).trim();
                }
                if (resolvedModel.primaryKey) {
                    primaryKey = String(resolvedModel.primaryKey).trim();
                }
                if (typeof resolvedModel.softDeletes === "boolean") {
                    softDeletes = resolvedModel.softDeletes;
                }
            }
        }

        if (softDeletes === null) {
            softDeletes = (typeof isModelSoftDeletesEnabled === "function")
                ? isModelSoftDeletesEnabled(tableName)
                : true;
        }

        return {
            table: tableName,
            primaryKey: primaryKey,
            softDeletes: softDeletes
        };
    },

    _getTableRows: function (tableName) {
        if (typeof sheetRowsCached === "function") {
            return sheetRowsCached(tableName);
        }
        if (typeof sheetRows === "function") {
            return sheetRows(tableName);
        }
        return null;
    },

    _checkUnique: function (field, value, params) {
        if (!params[0]) return true;

        var meta = this._resolveTableMeta(params[0]);
        var table = meta.table;
        var column = params[1] || field;
        var ignoreId = params[2];
        var idColumn = params[3] || meta.primaryKey;

        var rows = this._getTableRows(table);
        if (!rows || rows.length < 2) return true;

        var headers = rows[0];
        var colIdx = headers.indexOf(column);
        if (colIdx === -1) return true;

        var idIdx = headers.indexOf(idColumn);
        var deletedIdx = meta.softDeletes ? headers.indexOf("deleted_at") : -1;

        var hasIgnore = ignoreId !== undefined &&
            ignoreId !== null &&
            String(ignoreId).trim() !== "" &&
            String(ignoreId).trim().toLowerCase() !== "null";
        var ignoreStr = hasIgnore ? String(ignoreId).trim() : "";
        var needle = String(value).trim().toLowerCase();

        for (var r = 1; r < rows.length; r++) {
            var row = rows[r];
            if (deletedIdx !== -1 && row[deletedIdx] !== "" && row[deletedIdx] !== null && row[deletedIdx] !== undefined) {
                continue;
            }
            if (hasIgnore && idIdx !== -1 && String(row[idIdx]).trim() === ignoreStr) {
                continue;
            }
            var cellVal = row[colIdx];
            if (cellVal !== null && cellVal !== undefined && String(cellVal).trim().toLowerCase() === needle) {
                return false;
            }
        }

        return true;
    },

    _checkExists: function (field, value, params) {
        if (!params[0]) return true;

        var meta = this._resolveTableMeta(params[0]);
        var table = meta.table;
        var column = params[1] || meta.primaryKey;

        var rows = this._getTableRows(table);
        if (!rows || rows.length < 2) return false;

        var headers = rows[0];
        var colIdx = headers.indexOf(column);
        if (colIdx === -1) return false;

        var deletedIdx = meta.softDeletes ? headers.indexOf("deleted_at") : -1;
        var needle = String(value).trim();

        for (var r = 1; r < rows.length; r++) {
            var row = rows[r];
            if (deletedIdx !== -1 && row[deletedIdx] !== "" && row[deletedIdx] !== null && row[deletedIdx] !== undefined) {
                continue;
            }
            var cellVal = row[colIdx];
            if (cellVal !== null && cellVal !== undefined && String(cellVal).trim() === needle) {
                return true;
            }
        }

        return false;
    },

    _formatMessage: function (field, rule, customMessages) {
        var specificKey = field + "." + rule.name;
        if (customMessages[specificKey]) {
            return customMessages[specificKey];
        }
        if (customMessages[rule.name]) {
            return customMessages[rule.name].replace(/:attribute/g, field);
        }

        var label = field.replace(/_/g, " ");
        switch (rule.name) {
            case "required":
                return "The " + label + " field is required.";
            case "string":
                return "The " + label + " must be a string.";
            case "numeric":
                return "The " + label + " must be a number.";
            case "integer":
            case "int":
                return "The " + label + " must be an integer.";
            case "boolean":
            case "bool":
                return "The " + label + " field must be true or false.";
            case "array":
                return "The " + label + " must be an array.";
            case "object":
                return "The " + label + " must be an object.";
            case "json":
                return "The " + label + " must be a valid JSON string.";
            case "email":
                return "The " + label + " must be a valid email address.";
            case "url":
                return "The " + label + " must be a valid URL.";
            case "alpha":
                return "The " + label + " may only contain letters.";
            case "alpha_num":
                return "The " + label + " may only contain letters and numbers.";
            case "alpha_dash":
                return "The " + label + " may only contain letters, numbers, dashes, and underscores.";
            case "regex":
                return "The " + label + " format is invalid.";
            case "min":
                return "The " + label + " must be at least " + rule.params[0] + ".";
            case "max":
                return "The " + label + " may not be greater than " + rule.params[0] + ".";
            case "between":
                return "The " + label + " must be between " + rule.params[0] + " and " + rule.params[1] + ".";
            case "size":
                return "The " + label + " must be " + rule.params[0] + ".";
            case "in":
                return "The selected " + label + " is invalid.";
            case "not_in":
                return "The selected " + label + " is invalid.";
            case "confirmed":
                return "The " + label + " confirmation does not match.";
            case "same":
                return "The " + label + " and " + String(rule.params[0] || "").replace(/_/g, " ") + " must match.";
            case "different":
                return "The " + label + " and " + String(rule.params[0] || "").replace(/_/g, " ") + " must be different.";
            case "date":
                return "The " + label + " is not a valid date.";
            case "unique":
                return "The " + label + " has already been taken.";
            case "exists":
                return "The selected " + label + " is invalid.";
            default:
                return "The " + label + " is invalid.";
        }
    }
};

if (typeof globalThis !== "undefined") {
    globalThis.ValidationResult = ValidationResult;
    globalThis.Validator = Validator;
}
