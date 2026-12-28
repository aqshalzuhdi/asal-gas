var TokenService = {
    DEFAULT_ACCESS_TTL_MINUTES: 1440,
    DEFAULT_REFRESH_TTL_DAYS: 30,

    getAccessTtlMinutes: function () {
        var raw = (typeof CONFIG !== "undefined" && typeof CONFIG.getOptional === "function")
            ? CONFIG.getOptional("SESSION_TTL_MINUTES", this.DEFAULT_ACCESS_TTL_MINUTES)
            : this.DEFAULT_ACCESS_TTL_MINUTES;
        var parsed = parseInt(raw, 10);
        if (isNaN(parsed) || parsed < 1) return this.DEFAULT_ACCESS_TTL_MINUTES;
        return parsed;
    },

    getRefreshTtlDays: function () {
        var raw = (typeof CONFIG !== "undefined" && typeof CONFIG.getOptional === "function")
            ? CONFIG.getOptional("REFRESH_TOKEN_TTL_DAYS", this.DEFAULT_REFRESH_TTL_DAYS)
            : this.DEFAULT_REFRESH_TTL_DAYS;
        var parsed = parseInt(raw, 10);
        if (isNaN(parsed) || parsed < 1) return this.DEFAULT_REFRESH_TTL_DAYS;
        return parsed;
    },

    _bytesToHex: function (bytes) {
        var hex = [];
        for (var i = 0; i < bytes.length; i++) {
            var b = bytes[i] & 0xff;
            hex.push((b < 16 ? "0" : "") + b.toString(16));
        }
        return hex.join("");
    },

    _constantTimeEquals: function (a, b) {
        var strA = String(a || "");
        var strB = String(b || "");
        if (strA.length === 0 || strA.length !== strB.length) {
            return false;
        }
        var diff = 0;
        for (var i = 0; i < strA.length; i++) {
            diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
        }
        return diff === 0;
    },

    hashToken: function (plainToken) {
        var normalized = String(plainToken || "").trim();
        if (!normalized) return "";
        var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, normalized);
        return this._bytesToHex(digest);
    },

    generatePlainToken: function () {
        var seed = [
            Utilities.getUuid(),
            String(Date.now()),
            Utilities.getUuid(),
            Utilities.getUuid()
        ].join(":");
        return this.hashToken(seed) + Utilities.getUuid().replace(/-/g, "");
    },

    _resolveUserRecord: function (userOrId) {
        if (!userOrId) return null;
        if (typeof userOrId === "object" && userOrId.id !== undefined) {
            return userOrId;
        }
        return User.find(userOrId);
    },

    issue: function (userOrId, options) {
        var opts = options || {};
        var user = this._resolveUserRecord(userOrId);
        if (!user || user.id === undefined || user.id === null || user.id === "") {
            return failResponse("Unauthorized", 401);
        }

        var nowMs = Date.now();
        var accessTtlMinutes = this.getAccessTtlMinutes();
        var refreshTtlDays = this.getRefreshTtlDays();

        var session = generateSessionKey();
        var sessionExpiresAt = new Date(nowMs + accessTtlMinutes * 60 * 1000).toISOString();

        var plainRefreshToken = this.generatePlainToken();
        var tokenHash = this.hashToken(plainRefreshToken);
        var refreshExpiresAt = new Date(nowMs + refreshTtlDays * 24 * 60 * 60 * 1000).toISOString();
        var deviceName = opts.device_name ? String(opts.device_name).trim().slice(0, 120) : "default";

        var createdToken = RefreshToken.create({
            user_id: user.id,
            token_hash: tokenHash,
            device_name: deviceName,
            expires_at: refreshExpiresAt,
            last_used_at: "",
            revoked_at: ""
        });

        if (!createdToken || createdToken.status === false) {
            return failResponse("Failed to issue refresh token.", 500);
        }

        var updatePayload = Object.assign({}, opts.extraUserUpdate || {}, {
            session: session,
            session_expires_at: sessionExpiresAt
        });

        var updated = User.forceUpdate(user.id, updatePayload);
        var safeUser = (updated && updated.data) ? updated.data : User.find(user.id);

        return {
            status: true,
            session: session,
            expires_at: sessionExpiresAt,
            refresh_token: plainRefreshToken,
            refresh_expires_at: refreshExpiresAt,
            data: safeUser
        };
    },

    refresh: function (plainRefreshToken, options) {
        var opts = options || {};
        var rawToken = String(plainRefreshToken || "").trim();
        if (!rawToken) {
            return failResponse("Refresh token is required.", 422);
        }

        var tokenHash = this.hashToken(rawToken);
        var record = RefreshToken.where("token_hash", tokenHash).first();

        if (!record || !this._constantTimeEquals(record.token_hash, tokenHash)) {
            return failResponse("Invalid refresh token.", 401);
        }

        var nowIso = new Date().toISOString();

        if (record.revoked_at !== undefined && record.revoked_at !== null && String(record.revoked_at).trim() !== "") {
            // Reuse detection: revoke all active tokens for this user
            this.revokeAll(record.user_id);
            return failResponse("Refresh token has been revoked.", 401);
        }

        var expiresTs = parseDateValue(record.expires_at);
        if (expiresTs !== null && Date.now() > expiresTs) {
            RefreshToken.update(record.id, {
                revoked_at: nowIso,
                last_used_at: nowIso
            });
            return failResponse("Refresh token has expired.", 401);
        }

        var user = User.find(record.user_id);
        if (!user) {
            this.revokeAll(record.user_id);
            return failResponse("Unauthorized", 401);
        }

        // Rotate: revoke current refresh token and issue a fresh pair
        RefreshToken.update(record.id, {
            revoked_at: nowIso,
            last_used_at: nowIso
        });

        return this.issue(user, {
            device_name: opts.device_name || record.device_name || "default"
        });
    },

    revoke: function (plainRefreshToken) {
        var rawToken = String(plainRefreshToken || "").trim();
        if (!rawToken) {
            return { status: true, revoked: 0 };
        }

        var tokenHash = this.hashToken(rawToken);
        var record = RefreshToken.where("token_hash", tokenHash).first();

        if (!record || !this._constantTimeEquals(record.token_hash, tokenHash)) {
            return { status: true, revoked: 0 };
        }

        if (record.revoked_at !== undefined && record.revoked_at !== null && String(record.revoked_at).trim() !== "") {
            return { status: true, revoked: 0 };
        }

        RefreshToken.update(record.id, {
            revoked_at: new Date().toISOString()
        });

        return { status: true, revoked: 1 };
    },

    revokeAll: function (userId) {
        if (userId === undefined || userId === null || String(userId).trim() === "") {
            return { status: true, revoked: 0 };
        }

        var tokens = RefreshToken.where("user_id", userId).get();
        var list = Array.isArray(tokens) ? tokens : [];
        var nowIso = new Date().toISOString();
        var revokedCount = 0;

        for (var i = 0; i < list.length; i++) {
            var item = list[i];
            if (!item) continue;
            var alreadyRevoked = item.revoked_at !== undefined && item.revoked_at !== null && String(item.revoked_at).trim() !== "";
            if (alreadyRevoked) continue;

            RefreshToken.update(item.id, {
                revoked_at: nowIso
            });
            revokedCount++;
        }

        return { status: true, revoked: revokedCount };
    },

    activeTokens: function (userId) {
        if (userId === undefined || userId === null || String(userId).trim() === "") {
            return [];
        }

        var tokens = RefreshToken.where("user_id", userId).get();
        var list = Array.isArray(tokens) ? tokens : [];
        var nowMs = Date.now();
        var active = [];

        for (var i = 0; i < list.length; i++) {
            var item = list[i];
            if (!item) continue;
            var isRevoked = item.revoked_at !== undefined && item.revoked_at !== null && String(item.revoked_at).trim() !== "";
            if (isRevoked) continue;

            var expiresTs = parseDateValue(item.expires_at);
            if (expiresTs !== null && nowMs > expiresTs) continue;

            active.push({
                id: item.id,
                user_id: item.user_id,
                device_name: item.device_name || "default",
                expires_at: item.expires_at || "",
                last_used_at: item.last_used_at || "",
                created_at: item.created_at || ""
            });
        }

        return active;
    }
};
