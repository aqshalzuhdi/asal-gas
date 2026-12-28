Migration.register({
    name: "2026_12_28_000001_create_refresh_tokens_table",

    up: function () {
        Schema.create("refresh_tokens", function (table) {
            table.id();
            table.foreignId("user_id");
            table.string("token_hash");
            table.string("device_name");
            table.datetime("expires_at");
            table.datetime("last_used_at");
            table.datetime("revoked_at");
            table.timestamps();
        });
    },

    down: function () {
        Schema.dropIfExists("refresh_tokens");
    }
});
