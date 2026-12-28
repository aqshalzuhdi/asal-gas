function registerWebRoutes() {
    Route.get("/", "HomeController@index").name("home");
    Route.get("index", "HomeController@index").name("index");

    Route.get("sessions", "SessionWebController@index").name("sessions.index");
    Route.post("sessions/revoke-all", "SessionWebController@revokeAll").name("sessions.revoke_all");
    Route.post("sessions/{id}/revoke", "SessionWebController@revoke").name("sessions.revoke");

    Route.resource("users", "HomeController", {
        except: ["index", "show"]
    });
}
