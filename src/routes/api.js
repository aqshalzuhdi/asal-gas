function registerRoutes() {
    Route.get("", function () {
        return {
            status: true,
            message: "Asal-GAS API is running",
            version: "1.0.0"
        };
    });

    Route.middleware("throttle:5,10", function () {
        Route.post("login", "AuthController@login");
        Route.post("refresh", "AuthController@refresh");
    });

    Route.middleware("auth", function () {
        Route.post("logout", "AuthController@logout");
        Route.get("verify", "AuthController@verifySession");

        Route.get("sessions", "AuthController@sessions");
        Route.post("sessions/revoke-others", "AuthController@revokeOtherSessions");
        Route.match(["POST", "DELETE"], "sessions/{id}", "AuthController@revokeSession");

        Route.match(["POST", "PUT", "PATCH"], "users/{id}/restore", "UserController@restore");
        Route.match(["POST", "DELETE"], "users/{id}/force-delete", "UserController@forceDelete");
        Route.get("users/{id}/tokens", "UserController@tokens");
        Route.post("users/{id}/revoke-tokens", "UserController@revokeTokens");
        Route.match(["POST", "DELETE"], "users/{id}/tokens/{tokenId}", "UserController@revokeToken");

        Route.apiResource("users", "UserController");
    });
}
