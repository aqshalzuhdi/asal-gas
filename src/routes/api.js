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
    });

    Route.middleware("auth", function () {
        Route.post("logout", "AuthController@logout");
        Route.get("verify", "AuthController@verifySession");

        Route.match(["POST", "PUT", "PATCH"], "users/{id}/restore", "UserController@restore");
        Route.match(["POST", "DELETE"], "users/{id}/force-delete", "UserController@forceDelete");

        Route.apiResource("users", "UserController");
    });
}
