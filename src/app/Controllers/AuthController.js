class AuthController extends Controller {
    _resolveAuthContext(request) {
        const auth = request.auth || null;
        const authUser = (auth && auth.data)
            ? (Array.isArray(auth.data) ? auth.data[0] : auth.data)
            : (typeof request.user === "function" ? request.user() : null);
        const userId = authUser && authUser.id !== undefined ? authUser.id : null;
        const accessToken = (auth && auth.access_token) ? String(auth.access_token).trim() : "";
        return { auth, authUser, userId, accessToken };
    }

    login(request) {
        const nested = request.input("data");
        const input = (nested && typeof nested === "object")
            ? nested
            : request.only(["username", "password", "device_name"]);

        const validation = Validator.make(input, {
            username: "required|string",
            password: "required"
        });

        if (validation.fails()) {
            return {
                status: false,
                code: 422,
                message: validation.firstError(),
                errors: validation.errors()
            };
        }

        const username = String(input.username).trim();
        const password = input.password;
        const deviceName = input.device_name ? String(input.device_name).trim() : "default";

        const user = User.where("username", username)
            .withHidden("password")
            .first();

        if (user && Hash.check(password, user.password)) {
            const extraUserUpdate = {};
            if (Hash.needsRehash(user.password)) {
                extraUserUpdate.password = Hash.make(password);
            }

            return TokenService.issue(user, {
                device_name: deviceName,
                extraUserUpdate: extraUserUpdate
            });
        }

        return failResponse("Unauthorized", 401);
    }

    refresh(request) {
        const nested = request.input("data");
        const input = (nested && typeof nested === "object")
            ? nested
            : request.only(["refresh_token", "refreshToken", "device_name"]);

        const plainRefreshToken = input.refresh_token !== undefined
            ? input.refresh_token
            : input.refreshToken;

        const validation = Validator.make(
            { refresh_token: plainRefreshToken },
            { refresh_token: "required|string" }
        );

        if (validation.fails()) {
            return {
                status: false,
                code: 422,
                message: validation.firstError(),
                errors: validation.errors()
            };
        }

        return TokenService.refresh(plainRefreshToken, {
            device_name: input.device_name ? String(input.device_name).trim() : ""
        });
    }

    logout(request) {
        const ctx = this._resolveAuthContext(request);
        if (!ctx.userId) {
            return failResponse("User ID not found in session.", 401);
        }

        const nested = request.input("data");
        const input = (nested && typeof nested === "object")
            ? nested
            : request.only(["refresh_token", "refreshToken", "all_devices"]);

        const plainRefreshToken = input.refresh_token !== undefined
            ? input.refresh_token
            : input.refreshToken;
        const revokeAllDevices = input.all_devices === true ||
            String(input.all_devices || "").toLowerCase() === "true" ||
            String(input.all_devices || "") === "1";

        if (revokeAllDevices) {
            TokenService.revokeAll(ctx.userId);
            User.forceUpdate(ctx.userId, {
                session: "",
                session_expires_at: ""
            });
            return { status: true, message: "Successfully logged out from all devices." };
        }

        let revokedCount = 0;
        if (plainRefreshToken) {
            revokedCount += (TokenService.revoke(plainRefreshToken).revoked || 0);
        }
        if (ctx.accessToken) {
            revokedCount += (TokenService.revokeByAccessToken(ctx.accessToken).revoked || 0);
        }

        // Only clear legacy users.session if the request authenticated via legacy session (not refresh_tokens)
        if (!ctx.auth || !ctx.auth.session_id) {
            User.forceUpdate(ctx.userId, {
                session: "",
                session_expires_at: ""
            });
        }

        return { status: true, message: "Successfully logged out.", revoked: revokedCount };
    }

    verifySession(request) {
        if (!request.auth) {
            return failResponse("Unauthorized", 401);
        }
        return request.auth;
    }

    sessions(request) {
        const ctx = this._resolveAuthContext(request);
        if (!ctx.userId) {
            return failResponse("Unauthorized", 401);
        }

        return {
            status: true,
            code: 200,
            data: TokenService.activeTokens(ctx.userId, ctx.accessToken)
        };
    }

    revokeSession(request, id) {
        const ctx = this._resolveAuthContext(request);
        if (!ctx.userId) {
            return failResponse("Unauthorized", 401);
        }

        const tokenId = (id !== undefined && id !== null && id !== "")
            ? id
            : request.input("id");
        return TokenService.revokeById(ctx.userId, tokenId);
    }

    revokeOtherSessions(request) {
        const ctx = this._resolveAuthContext(request);
        if (!ctx.userId) {
            return failResponse("Unauthorized", 401);
        }

        const result = TokenService.revokeOthers(ctx.userId, ctx.accessToken);
        return {
            status: true,
            code: 200,
            message: "All other sessions have been revoked.",
            revoked: result.revoked
        };
    }
}
