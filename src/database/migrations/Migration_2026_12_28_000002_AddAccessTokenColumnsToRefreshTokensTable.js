Migration.register({
    name: "2026_12_28_000002_add_access_token_columns_to_refresh_tokens_table",

    up: function () {
        Schema.table("refresh_tokens", function (table) {
            table.string("access_token_hash").after("token_hash");
            table.datetime("access_expires_at").after("expires_at");
        });
    },

    down: function () {
        Schema.table("refresh_tokens", function (table) {
            table.dropColumn(["access_token_hash", "access_expires_at"]);
        });
    }
});
