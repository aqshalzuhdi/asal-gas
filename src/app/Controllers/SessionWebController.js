class SessionWebController extends Controller {
    _resolveUserId(request) {
        const session = String(request.input("session") || "").trim();
        if (session && typeof TokenService !== "undefined") {
            const record = TokenService.findByAccessToken(session);
            if (record && (!record.revoked_at || String(record.revoked_at).trim() === "")) {
                return { userId: record.user_id, session: session };
            }
        }

        const paramUserId = request.input("user_id");
        if (paramUserId !== undefined && paramUserId !== null && String(paramUserId).trim() !== "") {
            return { userId: paramUserId, session: session };
        }

        return { userId: null, session: session };
    }

    index(request) {
        const ctx = this._resolveUserId(request);
        const sessions = ctx.userId ? TokenService.activeTokens(ctx.userId, ctx.session) : [];

        if (request.wantsJson()) {
            return {
                status: true,
                code: 200,
                data: sessions
            };
        }

        return view("sessions", {
            title: "Active Sessions",
            userId: ctx.userId,
            currentSession: ctx.session,
            sessions: sessions,
            success: request.input("success") || "",
            errorMessage: ctx.userId ? "" : "Pass ?session=<access_token> or ?user_id=<id> to inspect active sessions."
        });
    }

    revoke(request, id) {
        const ctx = this._resolveUserId(request);
        if (!ctx.userId) {
            return request.wantsJson()
                ? failResponse("Unauthorized", 401)
                : view("sessions", {
                    title: "Active Sessions",
                    userId: null,
                    currentSession: "",
                    sessions: [],
                    errorMessage: "Unable to resolve user for session revocation."
                }, 401);
        }

        const res = TokenService.revokeById(ctx.userId, id);
        if (request.wantsJson()) return res;

        return view("sessions", {
            title: "Active Sessions",
            userId: ctx.userId,
            currentSession: ctx.session,
            sessions: TokenService.activeTokens(ctx.userId, ctx.session),
            success: res.status ? "Session revoked." : "",
            errorMessage: res.status ? "" : (res.message || "Failed to revoke session.")
        }, res.status ? 200 : (res.code || 400));
    }

    revokeAll(request) {
        const ctx = this._resolveUserId(request);
        if (!ctx.userId) {
            return request.wantsJson()
                ? failResponse("Unauthorized", 401)
                : view("sessions", {
                    title: "Active Sessions",
                    userId: null,
                    currentSession: "",
                    sessions: [],
                    errorMessage: "Unable to resolve user for revoking sessions."
                }, 401);
        }

        const res = ctx.session
            ? TokenService.revokeOthers(ctx.userId, ctx.session)
            : TokenService.revokeAll(ctx.userId);
        if (request.wantsJson()) return res;

        return view("sessions", {
            title: "Active Sessions",
            userId: ctx.userId,
            currentSession: ctx.session,
            sessions: TokenService.activeTokens(ctx.userId, ctx.session),
            success: "Revoked " + (res.revoked || 0) + " session(s).",
            errorMessage: ""
        });
    }
}
